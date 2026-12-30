import type {FastifyInstance,FastifyRequest} from 'fastify';
import {mkdir,readFile,unlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {z} from 'zod';
import {pool,transaction,audit,type DB} from '../../../packages/database/index.js';
import {requireUser,fail,token} from './security.js';
import {uploadDir} from './fleet-routes.js';
import {documentMime} from './private-documents.js';

const idOf=(r:FastifyRequest)=>z.coerce.number().int().positive().parse((r.params as {id:string}).id);

async function internAccess(db:DB,userId:number,roles:string[]=[]){
  const isAdmin=roles.includes('admin');
  const gs=(await db.query("SELECT role,department_id FROM process_grants WHERE user_id=$1 AND role IN ('hr','hr_director') AND (expires_at IS NULL OR expires_at>now())",[userId])).rows;
  const isHr=gs.length>0;
  const canFinancial=isAdmin||gs.some(g=>g.role==='hr_director');
  const global=isAdmin||gs.some(g=>g.department_id===null);
  return {ok:isAdmin||isHr,isAdmin,canFinancial,global};
}

const internshipV2Schema=z.object({
  full_name:z.string().trim().min(2).max(160),
  id_number:z.string().trim().max(40).default(''),
  phone:z.string().trim().max(40).default(''),
  email:z.string().trim().max(160).default(''),
  address:z.string().trim().max(250).default(''),
  training_area:z.string().trim().max(160).default(''),
  institution:z.string().trim().max(200).default(''),
  course:z.string().trim().max(160).default(''),
  academic_level:z.string().trim().max(100).default(''),
  study_year:z.string().trim().max(40).default(''),
  internship_type:z.enum(['curricular','professional','other']).default('curricular'),
  is_iefp:z.boolean().default(false),
  modality:z.enum(['presencial','hibrido','remoto']).default('presencial'),
  department_id:z.number().int().positive().nullable().default(null),
  internal_supervisor:z.string().trim().max(160).default(''),
  external_supervisor:z.string().trim().max(160).default(''),
  start_date:z.string().date(),
  end_date:z.string().date(),
  weekly_hours:z.number().min(0).max(80).nullable().default(null),
  schedule:z.string().trim().max(120).default(''),
  duties:z.string().trim().max(1000).default(''),
  internship_plan:z.string().trim().max(2000).default(''),
  status:z.enum(['planned','active','suspended','completed','cancelled']).default('active'),
  notes:z.string().trim().max(2000).default(''),
  stipend_amount:z.number().min(0).max(9999999).nullable().default(null),
  funding_entity:z.string().trim().max(160).default(''),
  funding_start_date:z.string().date().nullable().default(null),
  funding_end_date:z.string().date().nullable().default(null),
  financial_notes:z.string().trim().max(1000).default(''),
}).refine(v=>v.end_date>=v.start_date,{message:'A data de término deve ser igual ou posterior à data de início.',path:['end_date']});

const docTypeEnum=z.enum([
  'cv','id_doc','hab_cert','school_decl','protocol','contract',
  'plan','responsibility_term','final_eval','completion_cert','other',
]);

export async function hrInternshipsRoutes(app:FastifyInstance){
  // Listagem enriquecida (oculta campos financeiros se não autorizado)
  app.get('/api/hr/internships-v2',async r=>{
    const actor=requireUser(r),acc=await internAccess(pool,actor.id,actor.roles);
    if(!acc.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
    const q=z.object({
      year:z.coerce.number().int().min(1900).max(2200).optional(),
      month:z.coerce.number().int().min(1).max(12).optional(),
      status:z.string().optional(),
      internship_type:z.string().optional(),
      department_id:z.coerce.number().int().positive().optional(),
      q:z.string().trim().max(120).optional(),
    }).parse(r.query);
    const rows=(await pool.query(
      `SELECT i.*,d.name department,
              (SELECT count(*)::int FROM hr_internship_documents doc WHERE doc.internship_id=i.id) doc_count
       FROM hr_internships i
       LEFT JOIN departments d ON d.id=i.department_id
       WHERE ($1::text IS NULL OR i.status=$1)
         AND ($2::text IS NULL OR i.internship_type=$2)
         AND ($3::int IS NULL OR i.department_id=$3)
       ORDER BY i.start_date DESC,i.id DESC`,
      [q.status||null,q.internship_type||null,q.department_id??null],
    )).rows;
    const needle=(q.q||'').toLowerCase();
    const filtered=rows.filter(row=>{
      if(q.year&&q.month){
        const start=`${q.year}-${String(q.month).padStart(2,'0')}-01`;
        const last=new Date(Date.UTC(q.year,q.month,0,12)).getUTCDate();
        const end=`${q.year}-${String(q.month).padStart(2,'0')}-${String(last).padStart(2,'0')}`;
        if(String(row.end_date).slice(0,10)<start||String(row.start_date).slice(0,10)>end)return false;
      }
      if(needle&&!`${row.full_name} ${row.training_area} ${row.institution} ${row.course||''} ${row.department||''} ${row.internal_supervisor||''}`.toLowerCase().includes(needle))return false;
      return true;
    }).map(row=>acc.canFinancial?row:{
      ...row,
      stipend_amount:null,
      funding_entity:'',
      funding_start_date:null,
      funding_end_date:null,
      financial_notes:'',
    });
    return {items:filtered,can_financial:acc.canFinancial};
  });

  app.post('/api/hr/internships-v2',async r=>{
    const actor=requireUser(r),b=internshipV2Schema.parse(r.body);
    const id=await transaction(async db=>{
      const acc=await internAccess(db,actor.id,actor.roles);if(!acc.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
      const fin=acc.canFinancial?{
        stipend_amount:b.stipend_amount,funding_entity:b.funding_entity,
        funding_start_date:b.funding_start_date,funding_end_date:b.funding_end_date,financial_notes:b.financial_notes,
      }:{stipend_amount:null,funding_entity:'',funding_start_date:null,funding_end_date:null,financial_notes:''};
      const row=(await db.query(
        `INSERT INTO hr_internships(
           full_name,id_number,phone,email,address,training_area,institution,course,academic_level,study_year,
           internship_type,is_iefp,modality,department_id,internal_supervisor,external_supervisor,
           start_date,end_date,weekly_hours,schedule,duties,internship_plan,status,notes,
           stipend_amount,funding_entity,funding_start_date,funding_end_date,financial_notes,
           created_by,updated_by
         ) VALUES(
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
           $11,$12,$13,$14,$15,$16,
           $17,$18,$19,$20,$21,$22,$23,$24,
           $25,$26,$27,$28,$29,
           $30,$30
         ) RETURNING id`,
        [
          b.full_name,b.id_number,b.phone,b.email,b.address,b.training_area,b.institution,b.course,b.academic_level,b.study_year,
          b.internship_type,b.is_iefp,b.modality,b.department_id,b.internal_supervisor,b.external_supervisor,
          b.start_date,b.end_date,b.weekly_hours,b.schedule,b.duties,b.internship_plan,b.status,b.notes,
          fin.stipend_amount,fin.funding_entity,fin.funding_start_date,fin.funding_end_date,fin.financial_notes,
          actor.id,
        ],
      )).rows[0];
      await audit(db,actor.id,'create','hr_internships',row.id,{full_name:b.full_name,status:b.status});
      return row.id;
    });
    return {id,message:'Estágio registado com sucesso.'};
  });

  app.patch('/api/hr/internships-v2/:id',async r=>{
    const actor=requireUser(r),id=idOf(r),b=internshipV2Schema.parse(r.body);
    await transaction(async db=>{
      const acc=await internAccess(db,actor.id,actor.roles);if(!acc.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
      const old=(await db.query('SELECT * FROM hr_internships WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!old)fail(404,'Estágio inexistente.');
      const fin=acc.canFinancial?{
        stipend_amount:b.stipend_amount,funding_entity:b.funding_entity,
        funding_start_date:b.funding_start_date,funding_end_date:b.funding_end_date,financial_notes:b.financial_notes,
      }:{stipend_amount:old.stipend_amount,funding_entity:old.funding_entity,funding_start_date:old.funding_start_date,funding_end_date:old.funding_end_date,financial_notes:old.financial_notes};
      await db.query(
        `UPDATE hr_internships SET
           full_name=$1,id_number=$2,phone=$3,email=$4,address=$5,training_area=$6,institution=$7,course=$8,academic_level=$9,study_year=$10,
           internship_type=$11,is_iefp=$12,modality=$13,department_id=$14,internal_supervisor=$15,external_supervisor=$16,
           start_date=$17,end_date=$18,weekly_hours=$19,schedule=$20,duties=$21,internship_plan=$22,status=$23,notes=$24,
           stipend_amount=$25,funding_entity=$26,funding_start_date=$27,funding_end_date=$28,financial_notes=$29,
           updated_by=$30,updated_at=now()
         WHERE id=$31`,
        [
          b.full_name,b.id_number,b.phone,b.email,b.address,b.training_area,b.institution,b.course,b.academic_level,b.study_year,
          b.internship_type,b.is_iefp,b.modality,b.department_id,b.internal_supervisor,b.external_supervisor,
          b.start_date,b.end_date,b.weekly_hours,b.schedule,b.duties,b.internship_plan,b.status,b.notes,
          fin.stipend_amount,fin.funding_entity,fin.funding_start_date,fin.funding_end_date,fin.financial_notes,
          actor.id,id,
        ],
      );
      await audit(db,actor.id,'update','hr_internships',id,{full_name:b.full_name,status:b.status});
    });
    return {message:'Estágio atualizado com sucesso.'};
  });

  // Documentos do estágio
  app.get('/api/hr/internships/:id/documents',async r=>{
    const actor=requireUser(r),id=idOf(r);
    const acc=await internAccess(pool,actor.id,actor.roles);if(!acc.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
    const rows=(await pool.query(
      'SELECT d.*,u.name uploaded_by_name FROM hr_internship_documents d LEFT JOIN users u ON u.id=d.uploaded_by WHERE d.internship_id=$1 ORDER BY d.created_at DESC,d.id DESC',
      [id],
    )).rows;
    return {items:rows};
  });

  app.post('/api/hr/internships/:id/documents',async r=>{
    const actor=requireUser(r),id=idOf(r);
    const acc=await internAccess(pool,actor.id,actor.roles);if(!acc.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
    const q=z.object({doc_type:docTypeEnum.default('other'),title:z.string().trim().max(160).default('')}).parse(r.query);
    const part=await r.file();if(!part)fail(400,'Selecione um ficheiro PDF, JPG ou PNG.');
    const bytes=await part.toBuffer();if(bytes.length>8*1024*1024)fail(400,'O ficheiro não pode exceder 8 MB.');
    const mime=await documentMime(bytes);
    if(!['application/pdf','image/png','image/jpeg'].includes(mime))fail(400,'Apenas PDF, JPG ou PNG são permitidos.');
    const name=path.basename(part.filename).slice(0,180),stored=token();
    const dir=path.join(uploadDir(),'hr-internships');
    await mkdir(dir,{recursive:true,mode:0o700});
    await writeFile(path.join(dir,stored),bytes,{flag:'wx',mode:0o600});
    try{
      await transaction(async db=>{
        if(!(await db.query('SELECT 1 FROM hr_internships WHERE id=$1',[id])).rowCount)fail(404,'Estágio inexistente.');
        const row=(await db.query(
          'INSERT INTO hr_internship_documents(internship_id,doc_type,title,file_stored_name,file_original_name,file_mime,file_size,uploaded_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
          [id,q.doc_type,q.title,stored,name,mime,bytes.length,actor.id],
        )).rows[0];
        await audit(db,actor.id,'upload_doc','hr_internship_documents',row.id,{internship_id:id,doc_type:q.doc_type,name});
      });
    }catch(e){await unlink(path.join(dir,stored)).catch(()=>{});throw e;}
    return {message:'Documento anexado em armazenamento privado.'};
  });

  app.get('/api/hr/internships/:id/documents/:docId/file',async(r,reply)=>{
    const actor=requireUser(r),id=idOf(r),docId=z.coerce.number().int().positive().parse((r.params as {docId:string}).docId);
    const acc=await internAccess(pool,actor.id,actor.roles);if(!acc.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
    const row=(await pool.query('SELECT * FROM hr_internship_documents WHERE id=$1 AND internship_id=$2',[docId,id])).rows[0];
    if(!row)fail(404,'Documento inexistente.');
    const inline=(r.query as {inline?:string})?.inline==='1';
    const previewable=inline&&(row.file_mime==='application/pdf'||row.file_mime.startsWith('image/'));
    const csp=previewable?"default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors 'self'":"default-src 'none'; sandbox";
    return reply.type(row.file_mime).header('Content-Security-Policy',csp).header('Content-Disposition',`${previewable?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(row.file_original_name)}`).send(await readFile(path.join(uploadDir(),'hr-internships',row.file_stored_name)));
  });

  app.delete('/api/hr/internships/:id/documents/:docId',async r=>{
    const actor=requireUser(r),id=idOf(r),docId=z.coerce.number().int().positive().parse((r.params as {docId:string}).docId);
    let stored:string|null=null;
    await transaction(async db=>{
      const acc=await internAccess(db,actor.id,actor.roles);if(!acc.ok)fail(403,'Acesso reservado aos Recursos Humanos.');
      const old=(await db.query('SELECT * FROM hr_internship_documents WHERE id=$1 AND internship_id=$2 FOR UPDATE',[docId,id])).rows[0];
      if(!old)fail(404,'Documento inexistente.');
      stored=old.file_stored_name;
      await db.query('DELETE FROM hr_internship_documents WHERE id=$1',[docId]);
      await audit(db,actor.id,'delete_doc','hr_internship_documents',docId,{internship_id:id});
    });
    if(stored)await unlink(path.join(uploadDir(),'hr-internships',stored)).catch(()=>{});
    return {message:'Documento removido.'};
  });
}
