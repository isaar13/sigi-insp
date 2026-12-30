import type {FastifyInstance,FastifyRequest} from 'fastify';
import {mkdir,readFile,unlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {z} from 'zod';
import {pool,transaction,audit,type DB} from '../../../packages/database/index.js';
import {leaveHolidays} from '../../../packages/shared/holidays.js';
import {requireUser,requireRoles,fail,token} from './security.js';
import {uploadDir} from './fleet-routes.js';
import {documentMime} from './private-documents.js';

const idOf=(r:FastifyRequest)=>z.coerce.number().int().positive().parse((r.params as {id:string}).id);

async function hrAccess(db:DB,userId:number,roles:string[]=[]){
  const isAdmin=roles.includes('admin');
  const gs=(await db.query("SELECT role,department_id FROM process_grants WHERE user_id=$1 AND role IN ('hr','hr_director','medical') AND (expires_at IS NULL OR expires_at>now())",[userId])).rows;
  const isHr=gs.some(g=>g.role==='hr'||g.role==='hr_director');
  const isDirector=gs.some(g=>g.role==='hr_director');
  const canSensitive=isAdmin||isDirector||gs.some(g=>g.role==='medical');
  const global=isAdmin||gs.some(g=>(g.role==='hr'||g.role==='hr_director')&&g.department_id===null);
  return {ok:isAdmin||isHr,isAdmin,isDirector,canSensitive,global};
}

function monthBounds(year:number,month:number){
  const start=`${year}-${String(month).padStart(2,'0')}-01`;
  const lastDay=new Date(Date.UTC(year,month,0,12)).getUTCDate();
  const end=`${year}-${String(month).padStart(2,'0')}-${String(lastDay).padStart(2,'0')}`;
  return {start,end,lastDay};
}

function workingDaysBetween(start:string,end:string,holidaySet:Set<string>){
  if(start>end)return 0;
  const cursor=new Date(`${start}T12:00:00Z`),limit=new Date(`${end}T12:00:00Z`);
  let count=0;
  while(cursor<=limit){
    const key=cursor.toISOString().slice(0,10),wd=cursor.getUTCDay();
    if(wd>=1&&wd<=5&&!holidaySet.has(key))count++;
    cursor.setUTCDate(cursor.getUTCDate()+1);
  }
  return count;
}

export async function hrEffectivenessRoutes(app:FastifyInstance){
  // ── 1) Categorias e tipos de ocorrência ─────────────────────────────────
  app.get('/api/hr/effectiveness/occurrence-types',async r=>{
    const actor=requireUser(r),acc=await hrAccess(pool,actor.id,actor.roles);
    if(!acc.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
    const includeInactive=(r.query as {all?:string})?.all==='1'&&acc.isAdmin;
    const rows=(await pool.query(
      `SELECT * FROM hr_occurrence_types ${includeInactive?'':'WHERE active=true'} ORDER BY sort_order,name`,
    )).rows;
    return {items:rows,is_admin:acc.isAdmin,can_approve:acc.isAdmin||acc.isDirector};
  });

  app.post('/api/hr/effectiveness/occurrence-types',async r=>{
    const actor=requireRoles(r,'admin');
    const b=z.object({
      category_group:z.enum(['faltas','licencas','saude','ferias','dispensas','servico','horario']),
      code:z.string().trim().min(2).max(60).regex(/^[a-z0-9_]+$/),
      name:z.string().trim().min(2).max(140),
      maps_to_legacy:z.enum(['vacation','maternity','bereavement','sick_leave','authorized','unjustified']).default('authorized'),
      deducts_effective_days:z.boolean().default(true),
      payroll_impact:z.boolean().default(false),
      requires_document:z.boolean().default(false),
      is_sensitive:z.boolean().default(false),
    }).parse(r.body);
    const row=(await pool.query(
      `INSERT INTO hr_occurrence_types(category_group,code,name,maps_to_legacy,deducts_effective_days,payroll_impact,requires_document,is_sensitive)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [b.category_group,b.code,b.name,b.maps_to_legacy,b.deducts_effective_days,b.payroll_impact,b.requires_document,b.is_sensitive],
    )).rows[0];
    await audit(pool,actor.id,'create','hr_occurrence_types',row.id,b);
    return {item:row,message:'Tipo de ocorrência criado.'};
  });

  app.patch('/api/hr/effectiveness/occurrence-types/:id',async r=>{
    const actor=requireRoles(r,'admin'),id=idOf(r);
    const b=z.object({
      name:z.string().trim().min(2).max(140).optional(),
      deducts_effective_days:z.boolean().optional(),
      payroll_impact:z.boolean().optional(),
      requires_document:z.boolean().optional(),
      is_sensitive:z.boolean().optional(),
      active:z.boolean().optional(),
    }).parse(r.body);
    const old=(await pool.query('SELECT * FROM hr_occurrence_types WHERE id=$1',[id])).rows[0];
    if(!old)fail(404,'Tipo de ocorrência inexistente.');
    const row=(await pool.query(
      `UPDATE hr_occurrence_types SET name=$1,deducts_effective_days=$2,payroll_impact=$3,requires_document=$4,is_sensitive=$5,active=$6 WHERE id=$7 RETURNING *`,
      [b.name??old.name,b.deducts_effective_days??old.deducts_effective_days,b.payroll_impact??old.payroll_impact,b.requires_document??old.requires_document,b.is_sensitive??old.is_sensitive,b.active??old.active,id],
    )).rows[0];
    await audit(pool,actor.id,'update','hr_occurrence_types',id,b);
    return {item:row,message:'Tipo de ocorrência atualizado.'};
  });

  // ── 2) Lançamento estruturado (com datas, período, horas, estado inicial) ──
  app.post('/api/hr/effectiveness/occurrences',async r=>{
    const actor=requireUser(r);
    const b=z.object({
      user_id:z.number().int().positive(),
      occurrence_type_code:z.string().trim().min(1).max(60),
      start_date:z.string().date(),
      end_date:z.string().date(),
      period:z.enum(['full_day','half_day_am','half_day_pm','hours']).default('full_day'),
      start_time:z.string().trim().max(10).nullable().default(null),
      end_time:z.string().trim().max(10).nullable().default(null),
      hours:z.number().min(0).max(240).nullable().default(null),
      days:z.number().min(0).max(31).optional(),
      note:z.string().trim().max(1000).default(''),
      status:z.enum(['pending','approved']).default('pending'),
    }).refine(v=>v.end_date>=v.start_date,{message:'A data de fim deve ser igual ou posterior à data de início.',path:['end_date']}).parse(r.body);

    const id=await transaction(async db=>{
      const acc=await hrAccess(db,actor.id,actor.roles);
      if(!acc.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
      const year=Number(b.start_date.slice(0,4)),month=Number(b.start_date.slice(5,7));
      if((await db.query('SELECT 1 FROM hr_effectiveness_closes WHERE year=$1 AND month=$2',[year,month])).rowCount){
        fail(409,'Este mês já está fechado. Reabra o mês para registar novas ocorrências.');
      }
      const user=(await db.query('SELECT id,department_id FROM users WHERE id=$1 AND active AND deleted_at IS NULL',[b.user_id])).rows[0];
      if(!user)fail(404,'Colaborador inexistente ou inativo.');
      const ot=(await db.query('SELECT * FROM hr_occurrence_types WHERE code=$1 AND active=true',[b.occurrence_type_code])).rows[0];
      if(!ot)fail(400,'Tipo de ocorrência inválido ou inativo.');
      const {start,end}=monthBounds(year,month);
      const manualHolidays=(await db.query('SELECT date,name FROM leave_holidays')).rows;
      const holidaySet=new Set(leaveHolidays(start,end,manualHolidays).map(h=>h.date));
      let computedDays=b.days;
      if(computedDays===undefined||computedDays===null){
        const wd=workingDaysBetween(b.start_date,b.end_date,holidaySet);
        computedDays=b.period==='half_day_am'||b.period==='half_day_pm'?Math.max(0.5,wd*0.5):b.period==='hours'?Number(((b.hours||0)/8).toFixed(2)):wd;
      }
      if(computedDays<=0)computedDays=0.5;
      const finalStatus=(b.status==='approved'&&(acc.isAdmin||acc.isDirector))?'approved':'pending';
      const row=(await db.query(
        `INSERT INTO hr_effectiveness_entries(
           user_id,department_id,year,month,category,days,note,created_by,
           occurrence_group,occurrence_type,start_date,end_date,period,start_time,end_time,hours,
           status,approved_by,approved_at,is_sensitive
         ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING id`,
        [
          b.user_id,user.department_id,year,month,ot.maps_to_legacy,computedDays,b.note,actor.id,
          ot.category_group,ot.code,b.start_date,b.end_date,b.period,b.start_time,b.end_time,b.hours,
          finalStatus,finalStatus==='approved'?actor.id:null,finalStatus==='approved'?new Date():null,Boolean(ot.is_sensitive),
        ],
      )).rows[0];
      await db.query(
        'INSERT INTO hr_occurrence_history(entry_id,action,note,actor_id) VALUES($1,$2,$3,$4)',
        [row.id,finalStatus==='approved'?'created_approved':'created_pending',b.note||'Ocorrência registada',actor.id],
      );
      await audit(db,actor.id,'create','hr_effectiveness_entries',row.id,{user_id:b.user_id,type:ot.code,days:computedDays,status:finalStatus});
      return row.id;
    });
    return {id,message:'Ocorrência registada com sucesso.'};
  });

  // ── 3) Aprovar / Rejeitar / Anular ocorrência ───────────────────────────
  app.post('/api/hr/effectiveness/entries/:id/decision',async r=>{
    const actor=requireUser(r),id=idOf(r);
    const b=z.object({decision:z.enum(['approve','reject','cancel']),note:z.string().trim().max(500).default('')}).parse(r.body);
    await transaction(async db=>{
      const acc=await hrAccess(db,actor.id,actor.roles);
      if(!acc.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
      if((b.decision==='approve'||b.decision==='reject')&&!(acc.isAdmin||acc.isDirector)){
        fail(403,'A aprovação ou rejeição exige perfil de Direção de RH ou Administrador.');
      }
      const old=(await db.query('SELECT * FROM hr_effectiveness_entries WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!old)fail(404,'Ocorrência inexistente.');
      if((await db.query('SELECT 1 FROM hr_effectiveness_closes WHERE year=$1 AND month=$2',[old.year,old.month])).rowCount){
        fail(409,'Este mês está fechado. Reabra o mês antes de alterar ocorrências.');
      }
      if(b.decision==='approve'){
        await db.query("UPDATE hr_effectiveness_entries SET status='approved',approved_by=$1,approved_at=now(),approval_note=$2,updated_at=now() WHERE id=$3",[actor.id,b.note,id]);
      }else if(b.decision==='reject'){
        await db.query("UPDATE hr_effectiveness_entries SET status='rejected',approved_by=$1,approved_at=now(),approval_note=$2,updated_at=now() WHERE id=$3",[actor.id,b.note,id]);
      }else{
        await db.query("UPDATE hr_effectiveness_entries SET status='cancelled',cancelled_by=$1,cancelled_at=now(),cancel_reason=$2,updated_at=now() WHERE id=$3",[actor.id,b.note,id]);
      }
      await db.query('INSERT INTO hr_occurrence_history(entry_id,action,note,actor_id) VALUES($1,$2,$3,$4)',[id,b.decision,b.note||b.decision,actor.id]);
      await audit(db,actor.id,b.decision,'hr_effectiveness_entries',id,{note:b.note});
    });
    return {message:b.decision==='approve'?'Ocorrência aprovada e refletida no mapa.':b.decision==='reject'?'Ocorrência rejeitada.':'Ocorrência anulada (histórico preservado).'};
  });

  // ── 4) Upload / visualização / descarga de comprovativo da ocorrência ───
  app.post('/api/hr/effectiveness/entries/:id/file',async r=>{
    const actor=requireUser(r),id=idOf(r);
    const acc=await hrAccess(pool,actor.id,actor.roles);if(!acc.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
    const part=await r.file();if(!part)fail(400,'Selecione um ficheiro PDF, JPG ou PNG.');
    const bytes=await part.toBuffer();if(bytes.length>8*1024*1024)fail(400,'O ficheiro não pode exceder 8 MB.');
    const mime=await documentMime(bytes);
    if(!['application/pdf','image/png','image/jpeg'].includes(mime))fail(400,'Apenas PDF, JPG ou PNG são permitidos.');
    const name=path.basename(part.filename).slice(0,180),stored=token();
    const dir=path.join(uploadDir(),'hr-occurrences');
    await mkdir(dir,{recursive:true,mode:0o700});
    await writeFile(path.join(dir,stored),bytes,{flag:'wx',mode:0o600});
    let prev:string|null=null;
    try{
      await transaction(async db=>{
        const old=(await db.query('SELECT * FROM hr_effectiveness_entries WHERE id=$1 FOR UPDATE',[id])).rows[0];
        if(!old)fail(404,'Ocorrência inexistente.');
        prev=old.file_stored_name;
        await db.query('UPDATE hr_effectiveness_entries SET file_stored_name=$1,file_original_name=$2,file_mime=$3,file_size=$4,updated_at=now() WHERE id=$5',[stored,name,mime,bytes.length,id]);
        await db.query('INSERT INTO hr_occurrence_history(entry_id,action,note,actor_id) VALUES($1,$2,$3,$4)',[id,prev?'file_replaced':'file_uploaded',name,actor.id]);
        await audit(db,actor.id,'upload_file','hr_effectiveness_entries',id,{name});
      });
    }catch(e){await unlink(path.join(dir,stored)).catch(()=>{});throw e;}
    if(prev)await unlink(path.join(dir,prev)).catch(()=>{});
    return {message:'Comprovativo anexado em armazenamento privado.'};
  });

  app.get('/api/hr/effectiveness/entries/:id/file',async(r,reply)=>{
    const actor=requireUser(r),id=idOf(r);
    const acc=await hrAccess(pool,actor.id,actor.roles);if(!acc.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
    const row=(await pool.query('SELECT * FROM hr_effectiveness_entries WHERE id=$1',[id])).rows[0];
    if(!row||!row.file_stored_name)fail(404,'Sem comprovativo anexado.');
    if(row.is_sensitive&&!acc.canSensitive)fail(403,'Comprovativo sensível restrito à Direção de RH / Saúde Ocupacional.');
    const inline=(r.query as {inline?:string})?.inline==='1';
    const mime=row.file_mime||'application/octet-stream';
    const previewable=inline&&(mime==='application/pdf'||mime.startsWith('image/'));
    await audit(pool,actor.id,previewable?'preview_file':'download_file','hr_effectiveness_entries',id,{});
    const csp=previewable?"default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors 'self'":"default-src 'none'; sandbox";
    return reply.type(mime).header('Content-Security-Policy',csp).header('Content-Disposition',`${previewable?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(row.file_original_name||'comprovativo')}`).send(await readFile(path.join(uploadDir(),'hr-occurrences',row.file_stored_name)));
  });

  // ── 5) Histórico de ocorrências (com filtros) ───────────────────────────
  app.get('/api/hr/effectiveness/history',async r=>{
    const actor=requireUser(r),acc=await hrAccess(pool,actor.id,actor.roles);
    if(!acc.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
    const q=z.object({
      year:z.coerce.number().int().min(1900).max(2200).optional(),
      month:z.coerce.number().int().min(1).max(12).optional(),
      user_id:z.coerce.number().int().positive().optional(),
      status:z.string().optional(),
      category_group:z.string().optional(),
    }).parse(r.query);
    const rows=(await pool.query(
      `SELECT e.*,u.name user_name,p.employee_number,d.name department_name,
              c.name created_by_name,ap.name approved_by_name,ot.name type_name,ot.payroll_impact
       FROM hr_effectiveness_entries e
       JOIN users u ON u.id=e.user_id
       LEFT JOIN hr_employee_profiles p ON p.user_id=u.id
       LEFT JOIN departments d ON d.id=coalesce(e.department_id,u.department_id)
       LEFT JOIN users c ON c.id=e.created_by
       LEFT JOIN users ap ON ap.id=e.approved_by
       LEFT JOIN hr_occurrence_types ot ON ot.code=e.occurrence_type
       WHERE ($1::int IS NULL OR e.year=$1)
         AND ($2::int IS NULL OR e.month=$2)
         AND ($3::int IS NULL OR e.user_id=$3)
         AND ($4::text IS NULL OR e.status=$4)
         AND ($5::text IS NULL OR e.occurrence_group=$5)
       ORDER BY e.created_at DESC,e.id DESC
       LIMIT 300`,
      [q.year??null,q.month??null,q.user_id??null,q.status||null,q.category_group||null],
    )).rows;
    return {items:rows,can_approve:acc.isAdmin||acc.isDirector,can_sensitive:acc.canSensitive};
  });

  // ── 6) Verificação prévia ao encerramento mensal ────────────────────────
  app.get('/api/hr/effectiveness/close-preview',async r=>{
    const actor=requireUser(r),acc=await hrAccess(pool,actor.id,actor.roles);
    if(!acc.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
    const q=z.object({year:z.coerce.number().int().min(1900).max(2200),month:z.coerce.number().int().min(1).max(12)}).parse(r.query);
    const pending=(await pool.query("SELECT count(*)::int n FROM hr_effectiveness_entries WHERE year=$1 AND month=$2 AND status='pending'",[q.year,q.month])).rows[0].n;
    const missingDocs=(await pool.query(
      `SELECT count(*)::int n FROM hr_effectiveness_entries e
       JOIN hr_occurrence_types ot ON ot.code=e.occurrence_type
       WHERE e.year=$1 AND e.month=$2 AND e.status IN ('pending','approved') AND ot.requires_document AND e.file_stored_name IS NULL`,
      [q.year,q.month],
    )).rows[0].n;
    return {pending_count:pending,missing_docs_count:missingDocs};
  });
}
