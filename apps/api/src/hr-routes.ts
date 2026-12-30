import type {FastifyInstance,FastifyRequest} from 'fastify';
import {z} from 'zod';
import {createLetterheadPdf, formatLongDatePt, INSP_NIF} from './pdf-letterhead.js';
import {mkdir,readFile,writeFile,unlink} from 'node:fs/promises';
import path from 'node:path';
import {pool,transaction,audit,type DB} from '../../../packages/database/index.js';
import {
  effectivenessEntrySchema,
  internshipSchema,
  voluntaryApplicationSchema,
  employeeProfileSchema,
  employeeDocumentSchema,
  employeeContractSchema,
  employeeCareerSchema,
  employeeQualificationSchema,
  effectivenessCategories,
  employmentStatuses,
  type EffectivenessCategory,
  type EffectivenessReport,
  type EffectivenessRow,
} from '../../../packages/shared/hr.js';
import {leaveHolidays} from '../../../packages/shared/holidays.js';
import {requireUser,fail,token} from './security.js';
import {uploadDir} from './fleet-routes.js';
import {documentMime} from './private-documents.js';
import {hrDossierRoutes} from './hr-dossier-routes.js';
import {hrEffectivenessRoutes} from './hr-effectiveness-routes.js';
import {hrMissionRoutes,AUTHORIZED_MISSION_STATUSES} from './hr-mission-routes.js';
import {hrInternshipsRoutes} from './hr-internships-routes.js';
import {hrApplicationsRoutes} from './hr-applications-routes.js';

const idOf=(r:FastifyRequest)=>z.coerce.number().int().positive().parse((r.params as {id:string}).id);
const userIdOf=(r:FastifyRequest)=>z.coerce.number().int().positive().parse((r.params as {userId:string}).userId);
const csvCell=(s:unknown)=>'"'+String(s??'').replace(/^[=+@-]/,"'").replaceAll('"','""')+'"';
const fmtDate=(v:string|Date|null|undefined)=>v?String(v).slice(0,10).split('-').reverse().join('/'):'—';

interface HrScope{isHr:boolean;isDirector:boolean;global:boolean;departmentIds:Set<number>}
async function hrScope(db:DB,userId:number):Promise<HrScope>{
  const rows=(await db.query(
    `SELECT role,department_id FROM process_grants
     WHERE user_id=$1 AND role IN ('hr','hr_director')
       AND (expires_at IS NULL OR expires_at>now())`,
    [userId],
  )).rows;
  const global=rows.some(r=>r.department_id===null);
  const departmentIds=new Set<number>(rows.filter(r=>r.department_id!==null).map(r=>Number(r.department_id)));
  return {isHr:rows.length>0,isDirector:rows.some(r=>r.role==='hr_director'),global,departmentIds};
}
function requireHr(scope:HrScope){
  if(!scope.isHr)fail(403,'Esta funcionalidade é reservada aos Recursos Humanos (DGRH).');
}
function canAccessDept(scope:HrScope,departmentId:number|null){
  return scope.global||(departmentId!==null&&scope.departmentIds.has(departmentId));
}

function monthBounds(year:number,month:number){
  const start=`${year}-${String(month).padStart(2,'0')}-01`;
  const lastDay=new Date(Date.UTC(year,month,0,12)).getUTCDate();
  const end=`${year}-${String(month).padStart(2,'0')}-${String(lastDay).padStart(2,'0')}`;
  return {start,end,lastDay};
}

function countWorkingDaysBetween(start:string,end:string,holidaySet:Set<string>){
  if(start>end)return 0;
  const cursor=new Date(`${start}T12:00:00Z`);
  const limit=new Date(`${end}T12:00:00Z`);
  let count=0;
  while(cursor<=limit){
    const key=cursor.toISOString().slice(0,10);
    const weekday=cursor.getUTCDay();
    if(weekday>=1&&weekday<=5&&!holidaySet.has(key))count++;
    cursor.setUTCDate(cursor.getUTCDate()+1);
  }
  return count;
}

function categoryForProcessKey(key:string):EffectivenessCategory|null{
  if(key==='leave'||key==='leave_change')return 'vacation';
  if(key==='parental')return 'maternity';
  if(key==='bereavement')return 'bereavement';
  if(key==='sick_notice'||key==='medical_certificate')return 'sick_leave';
  if(key==='authorized_absence'||key==='absence'||key==='license')return 'authorized';
  return null;
}

async function buildEffectivenessReport(scope:HrScope,year:number,month:number,deductAuthorized:boolean):Promise<EffectivenessReport>{
  const {start,end}=monthBounds(year,month);
  const manualHolidays=(await pool.query('SELECT date,name FROM leave_holidays')).rows;
  const monthHolidays=leaveHolidays(start,end,manualHolidays).map(h=>({date:h.date,name:h.name}));
  const holidaySet=new Set(monthHolidays.map(h=>h.date));
  const closeRow=(await pool.query(
    `SELECT c.*,u.name closed_by_name FROM hr_effectiveness_closes c
     JOIN users u ON u.id=c.closed_by WHERE c.year=$1 AND c.month=$2`,
    [year,month],
  )).rows[0]??null;
  const workingDays=closeRow?closeRow.working_days:countWorkingDaysBetween(start,end,holidaySet);
  const effectiveDeduct=closeRow?Boolean(closeRow.deduct_authorized):deductAuthorized;

  const people=(await pool.query(
    `SELECT u.id,u.name,u.department_id,d.name department
     FROM users u LEFT JOIN departments d ON d.id=u.department_id
     WHERE u.active AND u.deleted_at IS NULL
     ORDER BY u.name`,
  )).rows.filter(u=>canAccessDept(scope,u.department_id));

  const map=new Map<number,EffectivenessRow>();
  for(const u of people){
    map.set(u.id,{
      user_id:u.id,name:u.name,department_id:u.department_id,department:u.department,
      vacation:0,maternity:0,bereavement:0,sick_leave:0,authorized:0,unjustified:0,
      mission_days:0,active_missions:[],
      effective_days:workingDays,manual_entries:[],
    });
  }

  // Ausências e férias aprovadas que intercetam o mês
  const procs=(await pool.query(
    `SELECT p.owner_id,p.start_date,p.end_date,t.key type_key
     FROM administrative_processes p
     JOIN process_types t ON t.id=p.type_id
     WHERE p.status='approved'
       AND t."group" IN ('leave','absence')
       AND p.start_date IS NOT NULL AND p.end_date IS NOT NULL
       AND p.start_date<=$2::date AND p.end_date>=$1::date`,
    [start,end],
  )).rows;
  for(const p of procs){
    const row=map.get(p.owner_id);
    if(!row)continue;
    const cat=categoryForProcessKey(p.type_key);
    if(!cat)continue;
    const pStart=String(p.start_date).slice(0,10);
    const pEnd=String(p.end_date).slice(0,10);
    const clampedStart=pStart>start?pStart:start;
    const clampedEnd=pEnd<end?pEnd:end;
    row[cat]+=countWorkingDaysBetween(clampedStart,clampedEnd,holidaySet);
  }

  // Missões de serviço autorizadas («Em missão» — conta como serviço efetivo, NÃO desconta dias!)
  const missionRows=(await pool.query(
    `WITH mission_people AS (
       SELECT sm.process_id, p.owner_id AS user_id
       FROM service_missions sm
       JOIN administrative_processes p ON p.id = sm.process_id
       UNION
       SELECT smp.process_id, smp.user_id
       FROM service_mission_participants smp
     )
     SELECT DISTINCT sm.process_id, mp.user_id, sm.location, sm.mission_status, p.start_date, p.end_date, p.created_at
     FROM service_missions sm
     JOIN administrative_processes p ON p.id = sm.process_id
     JOIN mission_people mp ON mp.process_id = sm.process_id
     WHERE sm.mission_status = ANY($3::text[])
       AND p.start_date IS NOT NULL AND p.end_date IS NOT NULL
       AND p.start_date<=$2::date AND p.end_date>=$1::date`,
    [start,end,AUTHORIZED_MISSION_STATUSES],
  )).rows;
  for(const m of missionRows){
    const row=map.get(Number(m.user_id));
    if(!row)continue;
    const mStart=String(m.start_date).slice(0,10);
    const mEnd=String(m.end_date).slice(0,10);
    const clampedStart=mStart>start?mStart:start;
    const clampedEnd=mEnd<end?mEnd:end;
    row.mission_days=(row.mission_days??0)+countWorkingDaysBetween(clampedStart,clampedEnd,holidaySet);
    const y=new Date(m.created_at).getUTCFullYear()||year;
    row.active_missions=row.active_missions??[];
    row.active_missions.push({
      process_id:Number(m.process_id),
      reference:`MIS-${y}-${String(m.process_id).padStart(6,'0')}`,
      destination:m.location||'',
      start_date:mStart,
      end_date:mEnd,
      status:m.mission_status,
    });
  }

  // Lançamentos manuais aprovados do RH (pendentes/rejeitados/anulados não afetam o total oficial)
  const entries=(await pool.query(
    `SELECT id,user_id,category,days,note,created_at
     FROM hr_effectiveness_entries WHERE year=$1 AND month=$2 AND coalesce(status,'approved')='approved' ORDER BY id`,
    [year,month],
  )).rows;
  for(const e of entries){
    const row=map.get(e.user_id);
    if(!row)continue;
    const days=Number(e.days);
    row[e.category as EffectivenessCategory]+=days;
    row.manual_entries.push({id:e.id,category:e.category,days,note:e.note,created_at:e.created_at});
  }

  const rows=[...map.values()].map(row=>{
    const deducted=row.vacation+row.maternity+row.bereavement+row.sick_leave+row.unjustified+(effectiveDeduct?row.authorized:0);
    return {...row,effective_days:Math.max(0,Number((workingDays-deducted).toFixed(2)))};
  });

  return {
    year,month,working_days:workingDays,deduct_authorized:effectiveDeduct,
    closed:closeRow?{working_days:closeRow.working_days,deduct_authorized:Boolean(closeRow.deduct_authorized),note:closeRow.note,closed_by_name:closeRow.closed_by_name,closed_at:closeRow.closed_at}:null,
    holidays:monthHolidays,
    rows,
  };
}

export async function hrRoutes(app:FastifyInstance){
  await hrDossierRoutes(app);
  await hrEffectivenessRoutes(app);
  await hrInternshipsRoutes(app);
  await hrApplicationsRoutes(app);
  await hrMissionRoutes(app);
  // Contexto rápido de acesso RH
  app.get('/api/hr/access',async r=>{
    const actor=requireUser(r);
    const scope=await hrScope(pool,actor.id);
    return {is_hr:scope.isHr,is_director:scope.isDirector,global:scope.global,department_ids:[...scope.departmentIds]};
  });

  // ── 1) Efetividade Mensal ───────────────────────────────────────────────
  app.get('/api/hr/effectiveness',async r=>{
    const actor=requireUser(r),scope=await hrScope(pool,actor.id);requireHr(scope);
    const q=z.object({
      year:z.coerce.number().int().min(1900).max(2200),
      month:z.coerce.number().int().min(1).max(12),
      deduct_authorized:z.enum(['true','false']).optional(),
    }).parse(r.query);
    return buildEffectivenessReport(scope,q.year,q.month,q.deduct_authorized==='true');
  });

  app.post('/api/hr/effectiveness/entries',async r=>{
    const actor=requireUser(r),b=effectivenessEntrySchema.parse(r.body);
    const id=await transaction(async db=>{
      const scope=await hrScope(db,actor.id);requireHr(scope);
      const closed=(await db.query('SELECT 1 FROM hr_effectiveness_closes WHERE year=$1 AND month=$2',[b.year,b.month])).rowCount;
      if(closed)fail(409,'Este mês já está fechado. Reabra o mês para fazer ajustes.');
      const user=(await db.query('SELECT id,department_id FROM users WHERE id=$1 AND active AND deleted_at IS NULL',[b.user_id])).rows[0];
      if(!user)fail(404,'Colaborador inexistente.');
      if(!canAccessDept(scope,user.department_id))fail(403,'Sem âmbito de RH para este departamento.');
      const row=(await db.query(
        `INSERT INTO hr_effectiveness_entries(user_id,department_id,year,month,category,days,note,created_by)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [b.user_id,user.department_id,b.year,b.month,b.category,b.days,b.note,actor.id],
      )).rows[0];
      await audit(db,actor.id,'create','hr_effectiveness_entries',row.id,{year:b.year,month:b.month,user_id:b.user_id,category:b.category,days:b.days});
      return row.id;
    });
    return {id,message:'Lançamento de efetividade registado.'};
  });

  app.delete('/api/hr/effectiveness/entries/:id',async r=>{
    const actor=requireUser(r),id=idOf(r);
    await transaction(async db=>{
      const scope=await hrScope(db,actor.id);requireHr(scope);
      const old=(await db.query('SELECT * FROM hr_effectiveness_entries WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!old)fail(404,'Lançamento inexistente.');
      if(!canAccessDept(scope,old.department_id))fail(403,'Sem âmbito de RH para este departamento.');
      if((await db.query('SELECT 1 FROM hr_effectiveness_closes WHERE year=$1 AND month=$2',[old.year,old.month])).rowCount)fail(409,'Este mês está fechado.');
      await db.query('DELETE FROM hr_effectiveness_entries WHERE id=$1',[id]);
      await audit(db,actor.id,'delete','hr_effectiveness_entries',id,{year:old.year,month:old.month,user_id:old.user_id});
    });
    return {message:'Lançamento removido.'};
  });

  app.post('/api/hr/effectiveness/close',async r=>{
    const actor=requireUser(r);
    const b=z.object({year:z.number().int().min(1900).max(2200),month:z.number().int().min(1).max(12),deduct_authorized:z.boolean().default(false),note:z.string().trim().max(500).default('')}).parse(r.body);
    await transaction(async db=>{
      const scope=await hrScope(db,actor.id);
      if(!scope.global)fail(403,'O fecho mensal exige âmbito institucional global de Recursos Humanos.');
      const {start,end}=monthBounds(b.year,b.month);
      const manualHolidays=(await db.query('SELECT date,name FROM leave_holidays')).rows;
      const workingDays=countWorkingDaysBetween(start,end,new Set(leaveHolidays(start,end,manualHolidays).map(h=>h.date)));
      await db.query(
        `INSERT INTO hr_effectiveness_closes(year,month,working_days,deduct_authorized,note,closed_by)
         VALUES($1,$2,$3,$4,$5,$6)
         ON CONFLICT(year,month) DO UPDATE SET working_days=excluded.working_days,deduct_authorized=excluded.deduct_authorized,note=excluded.note,closed_by=excluded.closed_by,closed_at=now()`,
        [b.year,b.month,workingDays,b.deduct_authorized,b.note,actor.id],
      );
      await audit(db,actor.id,'close','hr_effectiveness_closes',null,{year:b.year,month:b.month,working_days:workingDays,deduct_authorized:b.deduct_authorized});
    });
    return {message:'Mapa de efetividade mensal fechado.'};
  });

  app.post('/api/hr/effectiveness/reopen',async r=>{
    const actor=requireUser(r);
    const b=z.object({year:z.number().int().min(1900).max(2200),month:z.number().int().min(1).max(12)}).parse(r.body);
    await transaction(async db=>{
      const scope=await hrScope(db,actor.id);
      if(!scope.global||!scope.isDirector)fail(403,'A reabertura exige Direção de Recursos Humanos com âmbito global.');
      await db.query('DELETE FROM hr_effectiveness_closes WHERE year=$1 AND month=$2',[b.year,b.month]);
      await audit(db,actor.id,'reopen','hr_effectiveness_closes',null,{year:b.year,month:b.month});
    });
    return {message:'Mês reaberto para ajustes.'};
  });

  app.get('/api/hr/effectiveness/export',async(r,reply)=>{
    const actor=requireUser(r),scope=await hrScope(pool,actor.id);requireHr(scope);
    const q=z.object({year:z.coerce.number().int().min(1900).max(2200),month:z.coerce.number().int().min(1).max(12),deduct_authorized:z.enum(['true','false']).optional()}).parse(r.query);
    const report=await buildEffectivenessReport(scope,q.year,q.month,q.deduct_authorized==='true');
    const header=['Nº','Nome do Colaborador','Departamento',effectivenessCategories.vacation,effectivenessCategories.maternity,effectivenessCategories.bereavement,effectivenessCategories.sick_leave,effectivenessCategories.authorized,effectivenessCategories.unjustified,'Dias Efectivos'];
    const lines=report.rows.map((row,i)=>[i+1,row.name,row.department||'',row.vacation,row.maternity,row.bereavement,row.sick_leave,row.authorized,row.unjustified,row.effective_days]);
    const filename=`efetividade-${q.year}-${String(q.month).padStart(2,'0')}.csv`;
    return reply.type('text/csv; charset=utf-8').header('Content-Disposition',`attachment; filename="${filename}"`).send('\uFEFF'+[header,...lines].map(row=>row.map(csvCell).join(';')).join('\r\n'));
  });

  // ── 2) Controlo de Estagiários ──────────────────────────────────────────
  app.get('/api/hr/internships',async r=>{
    const actor=requireUser(r),scope=await hrScope(pool,actor.id);requireHr(scope);
    const q=z.object({year:z.coerce.number().int().min(1900).max(2200).optional(),month:z.coerce.number().int().min(1).max(12).optional(),status:z.string().optional(),department_id:z.coerce.number().int().positive().optional()}).parse(r.query);
    const bounds=q.year&&q.month?monthBounds(q.year,q.month):null;
    const rows=(await pool.query(
      `SELECT i.*,d.name department FROM hr_internships i
       LEFT JOIN departments d ON d.id=i.department_id
       WHERE ($1::date IS NULL OR (i.start_date<=$2::date AND i.end_date>=$1::date))
         AND ($3::text IS NULL OR i.status=$3)
         AND ($4::int IS NULL OR i.department_id=$4)
       ORDER BY i.start_date DESC,i.id DESC`,
      [bounds?.start??null,bounds?.end??null,q.status||null,q.department_id??null],
    )).rows.filter(row=>canAccessDept(scope,row.department_id));
    return {items:rows};
  });

  app.post('/api/hr/internships',async r=>{
    const actor=requireUser(r),b=internshipSchema.parse(r.body);
    const id=await transaction(async db=>{
      const scope=await hrScope(db,actor.id);requireHr(scope);
      if(!canAccessDept(scope,b.department_id))fail(403,'Sem âmbito de RH para este serviço.');
      const row=(await db.query(
        `INSERT INTO hr_internships(full_name,training_area,department_id,start_date,end_date,duties,internship_type,is_iefp,institution,status,notes,sicif_record_id,created_by,updated_by)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13) RETURNING id`,
        [b.full_name,b.training_area,b.department_id,b.start_date,b.end_date,b.duties,b.internship_type,b.is_iefp,b.institution,b.status,b.notes,b.sicif_record_id,actor.id],
      )).rows[0];
      await audit(db,actor.id,'create','hr_internships',row.id,{full_name:b.full_name,department_id:b.department_id,status:b.status});
      return row.id;
    });
    return {id,message:'Estagiário registado.'};
  });

  app.patch('/api/hr/internships/:id',async r=>{
    const actor=requireUser(r),id=idOf(r),b=internshipSchema.parse(r.body);
    await transaction(async db=>{
      const scope=await hrScope(db,actor.id);requireHr(scope);
      const old=(await db.query('SELECT * FROM hr_internships WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!old)fail(404,'Registo de estágio inexistente.');
      if(!canAccessDept(scope,old.department_id)||!canAccessDept(scope,b.department_id))fail(403,'Sem âmbito de RH para este serviço.');
      await db.query(
        `UPDATE hr_internships SET full_name=$1,training_area=$2,department_id=$3,start_date=$4,end_date=$5,duties=$6,internship_type=$7,is_iefp=$8,institution=$9,status=$10,notes=$11,sicif_record_id=$12,updated_by=$13,updated_at=now() WHERE id=$14`,
        [b.full_name,b.training_area,b.department_id,b.start_date,b.end_date,b.duties,b.internship_type,b.is_iefp,b.institution,b.status,b.notes,b.sicif_record_id,actor.id,id],
      );
      await audit(db,actor.id,'update','hr_internships',id,{full_name:b.full_name,status:b.status});
    });
    return {message:'Registo de estágio atualizado.'};
  });

  app.delete('/api/hr/internships/:id',async r=>{
    const actor=requireUser(r),id=idOf(r);
    await transaction(async db=>{
      const scope=await hrScope(db,actor.id);requireHr(scope);
      const old=(await db.query('SELECT * FROM hr_internships WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!old)fail(404,'Registo de estágio inexistente.');
      if(!canAccessDept(scope,old.department_id))fail(403,'Sem âmbito de RH para este serviço.');
      await db.query('DELETE FROM hr_internships WHERE id=$1',[id]);
      await audit(db,actor.id,'delete','hr_internships',id,{full_name:old.full_name});
    });
    return {message:'Registo de estágio removido.'};
  });

  // ── 3) Candidaturas Voluntárias ─────────────────────────────────────────
  app.get('/api/hr/applications',async r=>{
    const actor=requireUser(r),scope=await hrScope(pool,actor.id);requireHr(scope);
    if(!scope.global)fail(403,'As candidaturas voluntárias exigem âmbito institucional global de Recursos Humanos.');
    const q=z.object({year:z.coerce.number().int().min(2000).max(2200).optional(),status:z.string().optional()}).parse(r.query);
    const rows=(await pool.query(
      `SELECT id,year,full_name,email,nationality,phone,application_date,education_level,desired_position,status,notes,cv_original_name,cv_size,created_at,updated_at
       FROM hr_voluntary_applications
       WHERE ($1::int IS NULL OR year=$1) AND ($2::text IS NULL OR status=$2)
       ORDER BY application_date DESC,id DESC`,
      [q.year??null,q.status||null],
    )).rows;
    return {items:rows};
  });

  app.post('/api/hr/applications',async r=>{
    const actor=requireUser(r),b=voluntaryApplicationSchema.parse(r.body);
    const id=await transaction(async db=>{
      const scope=await hrScope(db,actor.id);requireHr(scope);
      if(!scope.global)fail(403,'As candidaturas voluntárias exigem âmbito global de Recursos Humanos.');
      const row=(await db.query(
        `INSERT INTO hr_voluntary_applications(year,full_name,email,nationality,phone,application_date,education_level,desired_position,status,notes,created_by,updated_by)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11) RETURNING id`,
        [b.year,b.full_name,b.email,b.nationality,b.phone,b.application_date,b.education_level,b.desired_position,b.status,b.notes,actor.id],
      )).rows[0];
      await audit(db,actor.id,'create','hr_voluntary_applications',row.id,{full_name:b.full_name,year:b.year,status:b.status});
      return row.id;
    });
    return {id,message:'Candidatura voluntária registada.'};
  });

  app.patch('/api/hr/applications/:id',async r=>{
    const actor=requireUser(r),id=idOf(r),b=voluntaryApplicationSchema.parse(r.body);
    await transaction(async db=>{
      const scope=await hrScope(db,actor.id);requireHr(scope);
      if(!scope.global)fail(403,'As candidaturas voluntárias exigem âmbito global de Recursos Humanos.');
      const res=await db.query(
        `UPDATE hr_voluntary_applications SET year=$1,full_name=$2,email=$3,nationality=$4,phone=$5,application_date=$6,education_level=$7,desired_position=$8,status=$9,notes=$10,updated_by=$11,updated_at=now() WHERE id=$12`,
        [b.year,b.full_name,b.email,b.nationality,b.phone,b.application_date,b.education_level,b.desired_position,b.status,b.notes,actor.id,id],
      );
      if(!res.rowCount)fail(404,'Candidatura inexistente.');
      await audit(db,actor.id,'update','hr_voluntary_applications',id,{full_name:b.full_name,status:b.status});
    });
    return {message:'Candidatura atualizada.'};
  });

  app.delete('/api/hr/applications/:id',async r=>{
    const actor=requireUser(r),id=idOf(r);
    let stored:string|null=null;
    await transaction(async db=>{
      const scope=await hrScope(db,actor.id);requireHr(scope);
      if(!scope.global)fail(403,'As candidaturas voluntárias exigem âmbito global de Recursos Humanos.');
      const old=(await db.query('SELECT * FROM hr_voluntary_applications WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!old)fail(404,'Candidatura inexistente.');
      stored=old.cv_stored_name;
      await db.query('DELETE FROM hr_voluntary_applications WHERE id=$1',[id]);
      await audit(db,actor.id,'delete','hr_voluntary_applications',id,{full_name:old.full_name});
    });
    if(stored)await unlink(path.join(uploadDir(),'hr-cvs',stored)).catch(()=>{});
    return {message:'Candidatura eliminada.'};
  });

  app.post('/api/hr/applications/:id/cv',async r=>{
    const actor=requireUser(r),id=idOf(r),scope=await hrScope(pool,actor.id);requireHr(scope);
    if(!scope.global)fail(403,'Sem permissão global de RH.');
    const part=await r.file();if(!part)fail(400,'Selecione o ficheiro do CV.');
    const bytes=await part.toBuffer(),mime=await documentMime(bytes),name=path.basename(part.filename).slice(0,180),stored=token();
    const dir=path.join(uploadDir(),'hr-cvs');
    await mkdir(dir,{recursive:true,mode:0o700});
    await writeFile(path.join(dir,stored),bytes,{flag:'wx',mode:0o600});
    let previous:string|null=null;
    try{
      await transaction(async db=>{
        const old=(await db.query('SELECT cv_stored_name FROM hr_voluntary_applications WHERE id=$1 FOR UPDATE',[id])).rows[0];
        if(!old)fail(404,'Candidatura inexistente.');
        previous=old.cv_stored_name;
        await db.query('UPDATE hr_voluntary_applications SET cv_stored_name=$1,cv_original_name=$2,cv_mime=$3,cv_size=$4,updated_by=$5,updated_at=now() WHERE id=$6',[stored,name,mime,bytes.length,actor.id,id]);
        await audit(db,actor.id,'upload_cv','hr_voluntary_applications',id,{name});
      });
    }catch(e){await unlink(path.join(dir,stored)).catch(()=>{});throw e;}
    if(previous)await unlink(path.join(dir,previous)).catch(()=>{});
    return {message:'CV anexado em armazenamento privado.'};
  });

  app.get('/api/hr/applications/:id/cv',async(r,reply)=>{
    const actor=requireUser(r),id=idOf(r),scope=await hrScope(pool,actor.id);requireHr(scope);
    if(!scope.global)fail(403,'Sem permissão global de RH.');
    const row=(await pool.query('SELECT cv_stored_name,cv_original_name,cv_mime FROM hr_voluntary_applications WHERE id=$1',[id])).rows[0];
    if(!row||!row.cv_stored_name)fail(404,'Esta candidatura não tem CV anexado.');
    const inline=(r.query as {inline?:string})?.inline==='1';
    const mime=row.cv_mime||'application/octet-stream';
    const previewable=inline&&(mime==='application/pdf'||mime.startsWith('image/'));
    await audit(pool,actor.id,previewable?'preview_cv':'download_cv','hr_voluntary_applications',id,{});
    const csp=previewable?"default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors 'self'":"default-src 'none'; sandbox";
    return reply.type(mime).header('Content-Security-Policy',csp).header('Content-Disposition',`${previewable?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(row.cv_original_name||'cv')}`).send(await readFile(path.join(uploadDir(),'hr-cvs',row.cv_stored_name)));
  });

  // ── 4) Ficha Administrativa do Colaborador ──────────────────────────────
  app.get('/api/hr/employees',async r=>{
    const actor=requireUser(r),scope=await hrScope(pool,actor.id);requireHr(scope);
    const rows=(await pool.query(
      `SELECT u.id user_id,u.name,u.email,u.active,u.department_id,d.name department,
              coalesce(p.employee_number,'') employee_number,
              coalesce(p.job_title,'') job_title,
              coalesce(p.employment_status,CASE WHEN u.active THEN 'active' ELSE 'inactive' END) employment_status,
              coalesce(p.establishment,'Sede — Praia') establishment,
              (SELECT c.admission_date FROM hr_employee_contracts c WHERE c.user_id=u.id ORDER BY c.is_current DESC,c.admission_date DESC LIMIT 1) admission_date,
              (SELECT c.contract_type FROM hr_employee_contracts c WHERE c.user_id=u.id ORDER BY c.is_current DESC,c.admission_date DESC LIMIT 1) contract_type,
              (SELECT ce.category FROM hr_employee_career_events ce WHERE ce.user_id=u.id ORDER BY ce.start_date DESC,ce.id DESC LIMIT 1) category,
              (SELECT q.education_level FROM hr_employee_qualifications q WHERE q.user_id=u.id ORDER BY q.obtained_date DESC NULLS LAST,q.id DESC LIMIT 1) education_level,
              (SELECT count(*)::int FROM hr_employee_documents doc WHERE doc.user_id=u.id AND doc.expiry_date IS NOT NULL AND doc.expiry_date<=CURRENT_DATE+30) expiring_docs
       FROM users u
       LEFT JOIN departments d ON d.id=u.department_id
       LEFT JOIN hr_employee_profiles p ON p.user_id=u.id
       WHERE u.deleted_at IS NULL
       ORDER BY u.name`,
    )).rows.filter(row=>canAccessDept(scope,row.department_id));
    return {items:rows};
  });

  app.get('/api/hr/employees/:userId',async r=>{
    const actor=requireUser(r),targetId=userIdOf(r),scope=await hrScope(pool,actor.id);requireHr(scope);
    const user=(await pool.query('SELECT u.id,u.name,u.email,u.active,u.department_id,d.name department FROM users u LEFT JOIN departments d ON d.id=u.department_id WHERE u.id=$1 AND u.deleted_at IS NULL',[targetId])).rows[0];
    if(!user)fail(404,'Colaborador inexistente.');
    if(!canAccessDept(scope,user.department_id))fail(403,'Sem âmbito de RH para este colaborador.');
    const isAdmin=Boolean(actor.roles?.includes('admin'));
    const canSensitive=isAdmin||scope.isDirector||Boolean((await pool.query("SELECT 1 FROM process_grants WHERE user_id=$1 AND role='medical' AND (expires_at IS NULL OR expires_at>now()) LIMIT 1",[actor.id])).rowCount);
    const [profile,documents,contracts,career,qualifications]=await Promise.all([
      pool.query('SELECT * FROM hr_employee_profiles WHERE user_id=$1',[targetId]),
      pool.query(canSensitive
        ?'SELECT * FROM hr_employee_documents WHERE user_id=$1 ORDER BY expiry_date ASC NULLS LAST,id DESC'
        :'SELECT * FROM hr_employee_documents WHERE user_id=$1 AND NOT coalesce(is_sensitive,false) ORDER BY expiry_date ASC NULLS LAST,id DESC',[targetId]),
      pool.query('SELECT c.*,d.name department_name FROM hr_employee_contracts c LEFT JOIN departments d ON d.id=c.department_id WHERE c.user_id=$1 ORDER BY c.is_current DESC,c.admission_date DESC,c.id DESC',[targetId]),
      pool.query('SELECT ce.*,d.name department_name FROM hr_employee_career_events ce LEFT JOIN departments d ON d.id=ce.department_id WHERE ce.user_id=$1 ORDER BY ce.start_date DESC,ce.id DESC',[targetId]),
      pool.query('SELECT * FROM hr_employee_qualifications WHERE user_id=$1 ORDER BY completion_year DESC NULLS LAST,obtained_date DESC NULLS LAST,id DESC',[targetId]),
    ]);
    await audit(pool,actor.id,'read','hr_employee_profiles',targetId,{});
    return {user,profile:profile.rows[0]??null,documents:documents.rows,contracts:contracts.rows,career:career.rows,qualifications:qualifications.rows,can_sensitive:canSensitive};
  });

  app.put('/api/hr/employees/:userId/profile',async r=>{
    const actor=requireUser(r),targetId=userIdOf(r),b=employeeProfileSchema.parse(r.body);
    await transaction(async db=>{
      const scope=await hrScope(db,actor.id);requireHr(scope);
      const user=(await db.query('SELECT id,department_id FROM users WHERE id=$1 AND deleted_at IS NULL',[targetId])).rows[0];
      if(!user)fail(404,'Colaborador inexistente.');
      if(!canAccessDept(scope,user.department_id))fail(403,'Sem âmbito de RH para este colaborador.');
      let employeeNumber=b.employee_number.trim();
      if(!employeeNumber){
        const cur=(await db.query('SELECT employee_number FROM hr_employee_profiles WHERE user_id=$1',[targetId])).rows[0];
        if(cur?.employee_number)employeeNumber=cur.employee_number;
        else employeeNumber=`INSP-${String(targetId).padStart(4,'0')}`;
      }
      const dup=(await db.query('SELECT user_id FROM hr_employee_profiles WHERE lower(employee_number)=lower($1) AND user_id<>$2',[employeeNumber,targetId])).rows[0];
      if(dup)fail(409,`O número de funcionário «${employeeNumber}» já está atribuído a outro colaborador.`);
      const payload={...b,employee_number:employeeNumber};
      const cols=Object.keys(payload);
      const vals=Object.values(payload);
      await db.query(
        `INSERT INTO hr_employee_profiles(user_id,${cols.join(',')},updated_by)
         VALUES($1,${cols.map((_,i)=>`$${i+2}`).join(',')},$${cols.length+2})
         ON CONFLICT(user_id) DO UPDATE SET ${cols.map(c=>`${c}=excluded.${c}`).join(',')},updated_by=excluded.updated_by,updated_at=now()`,
        [targetId,...vals,actor.id],
      );
      await audit(db,actor.id,'update','hr_employee_profiles',targetId,{employee_number:employeeNumber,job_title:b.job_title});
    });
    return {message:'Ficha administrativa do colaborador guardada.'};
  });

  const childTables=[
    {path:'documents',table:'hr_employee_documents',schema:employeeDocumentSchema,label:'Documento'},
    {path:'contracts',table:'hr_employee_contracts',schema:employeeContractSchema,label:'Contrato'},
    {path:'career',table:'hr_employee_career_events',schema:employeeCareerSchema,label:'Registo de carreira'},
    {path:'qualifications',table:'hr_employee_qualifications',schema:employeeQualificationSchema,label:'Habilitação'},
  ] as const;

  for(const child of childTables){
    app.post(`/api/hr/employees/:userId/${child.path}`,async r=>{
      const actor=requireUser(r),targetId=userIdOf(r),b=child.schema.parse(r.body) as Record<string,unknown>;
      const id=await transaction(async db=>{
        const scope=await hrScope(db,actor.id);requireHr(scope);
        const user=(await db.query('SELECT id,department_id FROM users WHERE id=$1 AND deleted_at IS NULL',[targetId])).rows[0];
        if(!user)fail(404,'Colaborador inexistente.');
        if(!canAccessDept(scope,user.department_id))fail(403,'Sem âmbito de RH para este colaborador.');
        if(child.path==='contracts'&&b.is_current)await db.query('UPDATE hr_employee_contracts SET is_current=false WHERE user_id=$1',[targetId]);
        if(child.path==='documents'){
          if(b.doc_type_id){
            const dt=(await db.query('SELECT category,code,is_sensitive FROM hr_document_types WHERE id=$1',[b.doc_type_id])).rows[0];
            if(dt){b.category=dt.category;b.doc_type=dt.code;if(dt.is_sensitive)b.is_sensitive=true;}
          }
          if(b.category==='occupational_health')b.is_sensitive=true;
          if(b.is_sensitive){
            const canS=Boolean(actor.roles?.includes('admin'))||scope.isDirector||Boolean((await db.query("SELECT 1 FROM process_grants WHERE user_id=$1 AND role='medical' AND (expires_at IS NULL OR expires_at>now()) LIMIT 1",[actor.id])).rowCount);
            if(!canS)fail(403,'Documentos sensíveis / saúde ocupacional exigem permissão de Direção de RH ou Saúde Ocupacional.');
          }
          const dupDoc=(await db.query('SELECT id FROM hr_employee_documents WHERE user_id=$1 AND doc_type=$2 AND lower(doc_number)=lower($3)',[targetId,b.doc_type,b.doc_number])).rows[0];
          if(dupDoc)fail(409,`Já existe um documento «${b.doc_number}» deste tipo nesta ficha.`);
        }
        const keys=Object.keys(b),vals=Object.values(b);
        const row=(await db.query(
          `INSERT INTO ${child.table}(user_id,${keys.join(',')},created_by)
           VALUES($1,${keys.map((_,i)=>`$${i+2}`).join(',')},$${keys.length+2}) RETURNING id`,
          [targetId,...vals,actor.id],
        )).rows[0];
        if(child.path==='documents'){
          await db.query(
            'INSERT INTO hr_employee_document_history(document_id,action,version,doc_number,note,actor_id) VALUES($1,$2,1,$3,$4,$5)',
            [row.id,'created',String(b.doc_number||''),'Registo documental criado',actor.id],
          );
        }
        await audit(db,actor.id,'create',child.table,row.id,{user_id:targetId});
        return row.id;
      });
      return {id,message:`${child.label} adicionado à ficha.`};
    });

    app.delete(`/api/hr/employees/:userId/${child.path}/:id`,async r=>{
      const actor=requireUser(r),targetId=userIdOf(r),id=idOf(r);
      await transaction(async db=>{
        const scope=await hrScope(db,actor.id);requireHr(scope);
        const user=(await db.query('SELECT id,department_id FROM users WHERE id=$1 AND deleted_at IS NULL',[targetId])).rows[0];
        if(!user)fail(404,'Colaborador inexistente.');
        if(!canAccessDept(scope,user.department_id))fail(403,'Sem âmbito de RH para este colaborador.');
        const res=await db.query(`DELETE FROM ${child.table} WHERE id=$1 AND user_id=$2`,[id,targetId]);
        if(!res.rowCount)fail(404,`${child.label} inexistente.`);
        await audit(db,actor.id,'delete',child.table,id,{user_id:targetId});
      });
      return {message:`${child.label} removido.`};
    });
  }

  // Declaração de Serviço / Vínculo em PDF
  app.get('/api/hr/employees/:userId/declaration.pdf',async(r,reply)=>{
    const actor=requireUser(r),targetId=userIdOf(r),scope=await hrScope(pool,actor.id);requireHr(scope);
    const user=(await pool.query('SELECT u.id,u.name,u.email,u.department_id,d.name department FROM users u LEFT JOIN departments d ON d.id=u.department_id WHERE u.id=$1 AND u.deleted_at IS NULL',[targetId])).rows[0];
    if(!user)fail(404,'Colaborador inexistente.');
    if(!canAccessDept(scope,user.department_id))fail(403,'Sem âmbito de RH para este colaborador.');
    const profile=(await pool.query('SELECT * FROM hr_employee_profiles WHERE user_id=$1',[targetId])).rows[0];
    const contract=(await pool.query('SELECT * FROM hr_employee_contracts WHERE user_id=$1 ORDER BY is_current DESC,admission_date DESC LIMIT 1',[targetId])).rows[0];
    const career=(await pool.query('SELECT * FROM hr_employee_career_events WHERE user_id=$1 ORDER BY start_date DESC,id DESC LIMIT 1',[targetId])).rows[0];

    const {doc,margin,drawSignature,finish}=createLetterheadPdf({
      serviceSubtitle:'Serviço de Gestão de Recursos Humanos (DGRH)',
      margin:54,
    });
    const today=formatLongDatePt(new Date());
    const contentWidth=doc.page.width-margin*2;

    doc.moveDown(1.2).font('Helvetica-Bold').fontSize(12.5).text('DECLARAÇÃO DE SERVIÇO',margin,doc.y,{width:contentWidth,align:'center',underline:true});
    doc.moveDown(2).font('Helvetica-Bold').fontSize(10.5).text(`O Instituto Nacional de Saúde Pública, NIF ${INSP_NIF}, `,{width:contentWidth,align:'justify',lineGap:5,continued:true})
      .font('Helvetica').text('sediado na Praia, Cabo Verde, declara para os devidos efeitos que ',{continued:true})
      .font('Helvetica-Bold').text(user.name,{continued:true})
      .font('Helvetica').text(`${profile?.employee_number?`, funcionário(a) n.º ${profile.employee_number}`:''}, presta serviço nesta instituição${user.department?`, afeto(a) ao serviço/departamento de ${user.department}`:''}.`);

    doc.moveDown(1.5).font('Helvetica').fontSize(10.5);
    const details:[string,string][]=[
      ['Situação atual',employmentStatuses[(profile?.employment_status||'active') as keyof typeof employmentStatuses]||'Ativo'],
      ['Cargo / Função',profile?.job_title||'Por preencher na ficha'],
      ['Categoria profissional',career?.category||'Por preencher na ficha'],
      ['Vínculo contratual',contract?.contract_type||'Por preencher na ficha'],
      ['Data de admissão',contract?.admission_date?fmtDate(contract.admission_date):profile?.professional_start_date?fmtDate(profile.professional_start_date):'—'],
      ['Estabelecimento',profile?.establishment||'Sede — Praia'],
    ];
    for(const [label,val] of details){
      doc.font('Helvetica-Bold').text(`${label}: `,{continued:true}).font('Helvetica').text(val).moveDown(0.35);
    }

    doc.moveDown(2.2).font('Helvetica').fontSize(10.5).text(`Instituto Nacional de Saúde Pública na Praia, ${today}.`,{width:contentWidth,align:'left'});
    drawSignature('O(A) Responsável pelo DGRH','','C/C: Gabinete do Presidente do INSP');
    const inline=(r.query as {inline?:string})?.inline==='1';
    await audit(pool,actor.id,'declaration_pdf','hr_employee_profiles',targetId,{});
    return reply.type('application/pdf').header('Content-Disposition',`${inline?'inline':'attachment'}; filename="declaracao-${targetId}.pdf"`).send(await finish());
  });
}
