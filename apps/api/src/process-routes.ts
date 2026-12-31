import type {FastifyInstance,FastifyRequest} from 'fastify';
import {z} from 'zod';
import {createLetterheadPdf, formatLongDatePt, INSP_NIF} from './pdf-letterhead.js';
import {mkdir,readFile,writeFile,unlink} from 'node:fs/promises';
import path from 'node:path';
import {pool,transaction,audit,notify,type DB} from '../../../packages/database/index.js';
import {processDraftSchema,processTypeSchema,processStates,processRoles,countLeaveDays,defaultLeaveAccount,type ProcessRole} from '../../../packages/shared/processes.js';
import {requireUser,requireRoles,fail,token} from './security.js';
import {uploadDir} from './fleet-routes.js';
import {documentMime} from './private-documents.js';
import {leaveHolidays} from '../../../packages/shared/holidays.js';

const idOf=(r:FastifyRequest)=>z.coerce.number().int().positive().parse((r.params as {id:string}).id);
const version=z.object({version:z.number().int().positive()});
const grantFields=z.object({user_id:z.number().int().positive(),role:z.enum(Object.keys(processRoles) as [ProcessRole,...ProcessRole[]]),type_id:z.number().int().positive().nullable().default(null),department_id:z.number().int().positive().nullable().default(null),justification:z.string().trim().min(10).max(1000),expires_at:z.string().datetime().nullable().default(null)});
const grantSnapshot=(g:any)=>({user_id:g.user_id,role:g.role,type_id:g.type_id,department_id:g.department_id,justification:g.justification,expires_at:g.expires_at?new Date(g.expires_at).toISOString():null});
function validateGrantExpiry(b:z.infer<typeof grantFields>){if(b.role==='auditor'&&(!b.expires_at||new Date(b.expires_at)<=new Date()))fail(400,'A auditoria exige justificação e prazo de acesso futuro.');}
const closed=new Set(['approved','rejected','cancelled','archived']);
const select=`SELECT p.*,t.name type,t.key type_key,t."group",t.retention_days,u.name owner,d.name department,rd.name responsible_department,'PRO-'||to_char(p.created_at AT TIME ZONE 'Atlantic/Cape_Verde','YYYY')||'-'||lpad(p.id::text,greatest(6,length(p.id::text)),'0') code FROM administrative_processes p JOIN process_types t ON t.id=p.type_id JOIN users u ON u.id=p.owner_id LEFT JOIN departments d ON d.id=p.department_id LEFT JOIN departments rd ON rd.id=p.responsible_department_id`;
async function actorLock(db:DB,r:FastifyRequest){const u=requireUser(r),adminAction=/\/api\/processes\/(types|grants)/.test(r.url);if(!(await db.query("SELECT id FROM users u WHERE id=$1 AND active AND deleted_at IS NULL AND NOT must_change_password AND 'processes'=ANY(modules) AND (NOT $2::boolean OR EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id=u.id AND ur.role='admin')) FOR SHARE",[u.id,adminAction])).rowCount)fail(403,'As suas permissões foram alteradas. Entre novamente.');return u;}
async function grants(db:DB,user:number){return(await db.query('SELECT * FROM process_grants WHERE user_id=$1 AND (expires_at IS NULL OR expires_at>now())',[user])).rows;}
const scoped=(gs:any[],role:ProcessRole,p:any,department?:number|null)=>gs.some(g=>g.role===role&&(g.type_id===null||g.type_id===p.type_id)&&(g.department_id===null||g.department_id===(department??p.responsible_department_id??p.department_id)));
function permissions(p:any,user:number,gs:any[]){
 const own=p.owner_id===user,clinical=scoped(gs,'medical',p),medical=p.confidentiality==='medical';
 const has=(role:ProcessRole)=>scoped(gs,role,p)||scoped(gs,role,p,p.department_id);
 const operationalRoles:ProcessRole[]=['protocol','manager','service_director','process_staff','hr','hr_director','medical','authority','auditor'];
 const reader=own||p.registered_by===user||p.status!=='draft'&&operationalRoles.some(has);
 const step=p.workflow_snapshot[p.step],act=!own&&!closed.has(p.status)&&!['draft','returned','clarification'].includes(p.status)&&step&&scoped(gs,step.role,p,step.department_id??p.responsible_department_id??p.department_id);
 const edit=reader&&(own||p.registered_by===user)&&['draft','returned','clarification'].includes(p.status);
 const clinicalFlow=p.workflow_snapshot.some((s:any)=>['protocol','manager','process_staff','hr_director','authority'].includes(s.role)&&scoped(gs,s.role,p,s.department_id??p.responsible_department_id??p.department_id));
 const clinicalHandler=own||clinical||clinicalFlow||p.registered_by===user&&has('protocol');
 const content=reader&&(!medical||own||clinical),documents=reader&&(own||clinical||medical&&clinicalHandler||!medical&&(p.confidentiality==='institutional'||has('hr')||has('protocol')||has('authority')||Boolean(act)));
 const upload=reader&&!closed.has(p.status)&&(edit||Boolean(act))&&(!medical||clinicalHandler);
 return {can_read:reader,can_edit:edit,can_act:Boolean(act),can_private_content:content,can_documents:documents,can_upload_documents:upload,can_clinical_documents:reader&&clinicalHandler,can_archive:reader&&['approved','rejected','cancelled'].includes(p.status)&&(has('hr')||has('protocol')),can_purge:reader&&p.status==='archived'&&(has('hr')||has('protocol'))&&(!medical||clinical)};
}
async function visible(db:DB,user:number,id:number,lock=false){const p=(await db.query(`${select} WHERE p.id=$1${lock?' FOR UPDATE OF p':''}`,[id])).rows[0];if(!p)fail(404,'Processo inexistente ou sem acesso.');const gs=await grants(db,user),rights=permissions(p,user,gs);if(!rights.can_read)fail(404,'Processo inexistente ou sem acesso.');return {...p,...rights};}
function publicProcess(p:any){const result={...p};delete result.can_read;if(!p.can_private_content){result.subject='Processo pessoal / comunicação de ausência';result.description='';result.applicant_name=p.owner;result.applicant_identification='';result.recipient='';}return result;}
async function event(db:DB,actor:number,p:any,action:string,note=''){await db.query('INSERT INTO process_events(process_id,actor_id,action,note) VALUES($1,$2,$3,$4)',[p.id,actor,action,note]);await audit(db,actor,action,'process_events',p.id,{status:p.status});}
async function announce(db:DB,p:any){const people=(await db.query("SELECT u.id FROM users u WHERE u.active AND u.deleted_at IS NULL AND 'processes'=ANY(u.modules) AND (u.id=$1 OR EXISTS(SELECT 1 FROM process_grants g WHERE g.user_id=u.id AND (g.expires_at IS NULL OR g.expires_at>now())))",[p.owner_id])).rows;for(const u of people){const rights=permissions(p,u.id,await grants(db,u.id));if(u.id===p.owner_id||rights.can_act)await notify(db,u.id,'Processos · Atualização administrativa',`O processo ${p.code} tem uma atualização. Consulte a sua área reservada.`,'processes');}}
async function resolveProcessAssignee(db:DB,p:any,step:any){
 const department=step.department_id??p.responsible_department_id??p.department_id;
 const explicit=(await db.query(`SELECT g.user_id FROM process_grants g JOIN users u ON u.id=g.user_id
  WHERE g.role=$1 AND (g.type_id IS NULL OR g.type_id=$2) AND (g.department_id IS NULL OR g.department_id=$3)
  AND (g.expires_at IS NULL OR g.expires_at>now()) AND u.active AND u.deleted_at IS NULL AND 'tasks'=ANY(u.modules)
  ORDER BY CASE WHEN g.department_id=$3 THEN 0 ELSE 1 END,g.id LIMIT 1`,[step.role,p.type_id,department])).rows[0];
 if(explicit)return explicit.user_id;
 const taskRole=step.role==='manager'||step.role==='service_director'||step.role==='authority'?step.role==='manager'?'unit_manager':step.role==='service_director'?'service_manager':'board':null;
 if(taskRole==='board'){
  const board=(await db.query("SELECT g.user_id FROM task_grants g JOIN users u ON u.id=g.user_id WHERE g.role='board' AND u.active AND u.deleted_at IS NULL AND 'tasks'=ANY(u.modules) ORDER BY g.id LIMIT 1")).rows[0];
  return board?.user_id??null;
 }
 if(taskRole){
  const manager=(await db.query(`SELECT g.user_id FROM task_grants g JOIN users u ON u.id=g.user_id JOIN task_units n ON n.id=g.unit_id
   WHERE g.role=$1 AND n.active AND (n.department_id=$2 OR n.id=(SELECT id FROM task_units WHERE department_id=$2))
   AND u.active AND u.deleted_at IS NULL AND 'tasks'=ANY(u.modules) ORDER BY g.id LIMIT 1`,[taskRole,department])).rows[0];
  return manager?.user_id??null;
 }
 const fallback=(await db.query(`SELECT g.user_id FROM process_grants g JOIN users u ON u.id=g.user_id
  WHERE g.role=$1 AND (g.type_id IS NULL OR g.type_id=$2) AND (g.department_id IS NULL OR g.department_id=$3)
  AND (g.expires_at IS NULL OR g.expires_at>now()) AND u.active AND u.deleted_at IS NULL AND 'tasks'=ANY(u.modules)
  ORDER BY g.id LIMIT 1`,[step.role,p.type_id,department])).rows[0];
 return fallback?.user_id??null;
}
async function syncProcessTask(db:DB,p:any,actor:number,nextStep:number,complete=false,closed=false,currentStep=nextStep){
 if(complete||closed)await db.query(`UPDATE tasks t SET status='done',completed_at=coalesce(completed_at,now()),completion_note=$1,updated_at=now(),version=version+1
  FROM process_task_links l WHERE l.process_id=$2 AND l.step=$3 AND l.active AND t.id=l.task_id AND t.status<>'done'`,['Concluído automaticamente pela tramitação do processo.',p.id,currentStep]);
 await db.query('UPDATE process_task_links SET active=false WHERE process_id=$1 AND active',[p.id]);
 if(closed)return;
 const step=p.workflow_snapshot[nextStep];if(!step)return;
 const assignee=await resolveProcessAssignee(db,p,step);if(!assignee)return;
 const unit=(await db.query(`SELECT id FROM task_units WHERE department_id=$1 AND active ORDER BY CASE WHEN parent_id IS NULL THEN 0 ELSE 1 END,id LIMIT 1`,[p.department_id])).rows[0];
 if(!unit)return;
 const existing=(await db.query('SELECT task_id FROM process_task_links WHERE process_id=$1 AND step=$2',[p.id,nextStep])).rows[0];
 if(existing){
  await db.query('UPDATE process_task_links SET active=true WHERE process_id=$1 AND step=$2',[p.id,nextStep]);
  return;
 }
 const title=`${p.code} · ${step.label}`.slice(0,180),description=`Tratar automaticamente o processo de ${p.type}. A decisão e o parecer ficam registados nesta tramitação.`;
 const due=(await db.query(`SELECT coalesce($1::date,(CURRENT_DATE+interval '7 days')::date) due`,[p.due_date])).rows[0].due;
 const task=(await db.query(`INSERT INTO tasks(title,description,expected_result,unit_id,created_by,assignee_id,supervisor_id,board_id,priority,due_date)
  VALUES($1,$2,$3,$4,$5,$6,NULL,NULL,'high',$7) RETURNING id`,[title,description,'Decidir, emitir parecer ou encaminhar o processo.',unit.id,actor,assignee,due])).rows[0];
 await db.query('INSERT INTO task_events(task_id,actor_id,action,detail) VALUES($1,$2,$3,$4)',[task.id,actor,'process_link',{process_id:p.id,step:nextStep}]);
 await db.query('INSERT INTO process_task_links(process_id,task_id,step,active) VALUES($1,$2,$3,true)',[p.id,task.id,nextStep]);
 await notify(db,assignee,'Processos · Nova tarefa de tramitação',`A etapa «${step.label}» foi atribuída ao processo ${p.code}.`, 'processes');
}
async function accounts(db:DB,user?:number){return(await db.query(`SELECT a.*,u.name "user",u.department_id,coalesce(sum(r.days) FILTER(WHERE r.active),0) used,a.entitlement-coalesce(sum(r.days) FILTER(WHERE r.active),0) remaining FROM leave_accounts a JOIN users u ON u.id=a.user_id LEFT JOIN leave_records r ON r.user_id=a.user_id AND r.year=a.year ${user?'WHERE a.user_id=$1':''} GROUP BY a.user_id,a.year,u.name,u.department_id ORDER BY u.name,a.year DESC`,user?[user]:[])).rows;}
async function calculatedLeave(db:DB,owner:number,start:string,end:string){const a=await accounts(db,owner),manual=(await db.query('SELECT date,name FROM leave_holidays')).rows;try{return countLeaveDays(start,end,a,leaveHolidays(start,end,manual).map(holiday=>holiday.date));}catch(e){fail(400,(e as Error).message);}}
async function approveLeave(db:DB,p:any,actor:number){
 await db.query('SELECT pg_advisory_xact_lock(8102040,$1)',[p.owner_id]);
 const days=await calculatedLeave(db,p.owner_id,p.start_date,p.end_date);if(JSON.stringify(days)!==JSON.stringify(p.leave_days))fail(409,'A contagem de dias mudou. Devolva o pedido para atualização e conferência.');
 if(!Object.values(days).some(n=>n>0))fail(400,'O período não contém dias a debitar segundo a configuração validada.');
 const original=p.amendment_of?(await db.query("SELECT * FROM administrative_processes WHERE id=$1 FOR UPDATE",[p.amendment_of])).rows[0]:null;
 if(original&&(original.owner_id!==p.owner_id||original.status!=='approved'))fail(409,'O período original já não está disponível para alteração.');
 if((await db.query("SELECT 1 FROM administrative_processes q JOIN leave_records r ON r.process_id=q.id AND r.active WHERE q.owner_id=$1 AND q.id<>coalesce($4,0) AND q.start_date<=$3 AND q.end_date>=$2 LIMIT 1",[p.owner_id,p.start_date,p.end_date,p.amendment_of])).rowCount)fail(409,'O período sobrepõe-se a férias já aprovadas.');
 for(const [year,quantity] of Object.entries(days)){
  const base=defaultLeaveAccount(p.owner_id,Number(year));
  const initialized=await db.query("INSERT INTO leave_accounts(user_id,year,entitlement,counting,workdays,reference,validated_by) VALUES($1,$2,$3,$4,$5,'',$6) ON CONFLICT(user_id,year) DO NOTHING RETURNING user_id",[p.owner_id,year,base.entitlement,base.counting,base.workdays,actor]);
  if(initialized.rowCount)await audit(db,actor,'initialize_balance','process_leave_accounts',p.owner_id,{year:Number(year),entitlement:base.entitlement,source:'automatic_base'});
  const a=(await db.query('SELECT * FROM leave_accounts WHERE user_id=$1 AND year=$2 FOR UPDATE',[p.owner_id,year])).rows[0];
  const used=(await db.query('SELECT coalesce(sum(days),0) n FROM leave_records WHERE user_id=$1 AND year=$2 AND active AND process_id<>coalesce($3,0)',[p.owner_id,year,p.amendment_of])).rows[0].n;
  if(!a||a.entitlement-used<quantity)fail(409,`Saldo de férias insuficiente em ${year}.`);
 }
 if(original){await event(db,actor,original,'replaced',`Período substituído pelo processo ${p.code}.`);await db.query('UPDATE leave_records SET active=false WHERE process_id=$1',[original.id]);await db.query("UPDATE administrative_processes SET status='cancelled',closed_at=now(),version=version+1 WHERE id=$1",[original.id]);}
 for(const [year,quantity] of Object.entries(days))if(quantity>0)await db.query('INSERT INTO leave_records(process_id,user_id,year,days) VALUES($1,$2,$3,$4)',[p.id,p.owner_id,year,quantity]);
}

async function submitProcess(db:DB,actor:number,processId:number,expectedVersion:number){
 const p=await visible(db,actor,processId,true);if(!p.can_edit||p.version!==expectedVersion)fail(409,'Atualize o processo antes de submeter.');const type=(await db.query('SELECT * FROM process_types WHERE id=$1 FOR SHARE',[p.type_id])).rows[0];if(!type.active||type.validation_reference.trim().length<3||!type.workflow.length)fail(409,'O INSP ainda não validou o fluxo deste tipo de processo.');const snapshot=p.status==='draft'?type.workflow:p.workflow_snapshot;if(p.group==='leave'&&!snapshot.some((s:any)=>s.role==='hr'))fail(409,'É necessária conferência de férias pelos Recursos Humanos.');await db.query("UPDATE administrative_processes SET status='submitted',workflow_snapshot=$1,submitted_at=coalesce(submitted_at,now()),version=version+1 WHERE id=$2",[JSON.stringify(snapshot),p.id]);await event(db,actor,p,'submitted');const submitted={...p,status:'submitted',workflow_snapshot:snapshot,step:0};await syncProcessTask(db,submitted,actor,0,false,false);await announce(db,submitted);
}

export async function processRoutes(app:FastifyInstance){
 app.get('/api/processes/search',async r=>{
  const actor=requireUser(r),gs=await grants(pool,actor.id);
  const q=z.object({
   q:z.string().trim().max(120).optional(),
   status:z.string().optional(),
   group:z.string().optional(),
   type_id:z.coerce.number().int().positive().optional(),
   department_id:z.coerce.number().int().positive().optional(),
   owner_id:z.coerce.number().int().positive().optional(),
   from:z.string().date().optional(),
   until:z.string().date().optional(),
   start_date:z.string().date().optional(),
   end_date:z.string().date().optional(),
   sort:z.enum(['created_at','code','owner','status']).default('created_at'),
   dir:z.enum(['asc','desc']).default('desc'),
   page:z.coerce.number().int().min(1).default(1),
   page_size:z.coerce.number().int().min(1).max(100).default(10),
  }).parse(r.query);
  const rows=(await pool.query(`${select} WHERE p.owner_id=$1 OR p.registered_by=$1 OR EXISTS(SELECT 1 FROM process_grants g WHERE g.user_id=$1 AND (g.expires_at IS NULL OR g.expires_at>now()) AND (g.type_id IS NULL OR g.type_id=p.type_id) AND (g.department_id IS NULL OR g.department_id=p.department_id OR g.department_id=p.responsible_department_id)) ORDER BY p.created_at DESC,p.id DESC`,[actor.id])).rows.map(p=>({...p,...permissions(p,actor.id,gs)})).filter(p=>p.can_read).map(publicProcess);
  const needle=(q.q||'').toLocaleLowerCase('pt');
  const filtered=rows.filter(p=>{
   if(q.group&&q.group!=='all'&&p.group!==q.group)return false;
   if(q.status&&p.status!==q.status)return false;
   if(q.type_id&&p.type_id!==q.type_id)return false;
   if(q.department_id&&p.department_id!==q.department_id&&p.responsible_department_id!==q.department_id)return false;
   if(q.owner_id&&p.owner_id!==q.owner_id)return false;
   if(q.from&&String(p.created_at).slice(0,10)<q.from)return false;
   if(q.until&&String(p.created_at).slice(0,10)>q.until)return false;
   if(q.start_date&&(!p.start_date||String(p.start_date).slice(0,10)<q.start_date))return false;
   if(q.end_date&&(!p.end_date||String(p.end_date).slice(0,10)>q.end_date))return false;
   if(needle&&!`${p.code} ${p.subject} ${p.owner} ${p.type}`.toLocaleLowerCase('pt').includes(needle))return false;
   return true;
  });
  const mult=q.dir==='asc'?1:-1;
  filtered.sort((a,b)=>{
   const va=q.sort==='created_at'?String(a.created_at):q.sort==='code'?a.code:q.sort==='owner'?a.owner:a.status;
   const vb=q.sort==='created_at'?String(b.created_at):q.sort==='code'?b.code:q.sort==='owner'?b.owner:b.status;
   return va.localeCompare(vb,'pt')*mult;
  });
  const total=filtered.length,pageCount=Math.max(1,Math.ceil(total/q.page_size)),page=Math.min(q.page,pageCount);
  const offset=(page-1)*q.page_size,items=filtered.slice(offset,offset+q.page_size);
  return {items,total,page,page_size:q.page_size,page_count:pageCount,start:total?offset+1:0,end:total?offset+items.length:0};
 });
 app.get('/api/processes/leave-map',async r=>{
  const actor=requireUser(r),query=z.object({year:z.coerce.number().int().min(1900).max(2200),department_id:z.coerce.number().int().positive().optional()}).parse(r.query),gs=await grants(pool,actor.id);
  const profile=(await pool.query('SELECT department_id FROM users WHERE id=$1 AND active AND deleted_at IS NULL',[actor.id])).rows[0];if(!profile)fail(403,'A conta já não está ativa.');
  const leaveTypes=(await pool.query("SELECT id FROM process_types WHERE key IN ('leave','leave_change')")).rows.map(row=>row.id);
  const globalScope=gs.some(g=>['manager','service_director','hr','authority'].includes(g.role)&&(g.type_id===null||leaveTypes.includes(g.type_id))&&g.department_id===null);
  const visibleDepartments=new Set<number>(profile.department_id?[profile.department_id]:[]);
  for(const g of gs)if(['manager','service_director','hr','authority'].includes(g.role)&&(g.type_id===null||leaveTypes.includes(g.type_id))){
   if(g.department_id!==null)visibleDepartments.add(g.department_id);
   else if(globalScope)for(const d of (await pool.query('SELECT id FROM departments ORDER BY name')).rows)visibleDepartments.add(d.id);
  }
  const departments=(await pool.query('SELECT id,name FROM departments WHERE id=ANY($1::int[]) ORDER BY name',[[...visibleDepartments]])).rows;
  const requestedDepartment=query.department_id;
  if(requestedDepartment&&!visibleDepartments.has(requestedDepartment))fail(403,'Não tem acesso ao mapa de férias desse serviço.');
  const departmentIds=requestedDepartment?[requestedDepartment]:[...visibleDepartments];
  const people=requestedDepartment
   ?(await pool.query("SELECT id,name,department_id FROM users WHERE active AND deleted_at IS NULL AND 'processes'=ANY(modules) AND department_id=$1 ORDER BY name",[requestedDepartment])).rows
   :(await pool.query("SELECT id,name,department_id FROM users WHERE active AND deleted_at IS NULL AND 'processes'=ANY(modules) AND (id=$1 OR department_id=ANY($2::int[])) ORDER BY name",[actor.id,departmentIds])).rows;
  const periods=(await pool.query(`SELECT p.id,p.owner_id,u.name employee,u.department_id,d.name department,p.start_date,p.end_date,p.status,p.subject,coalesce((p.leave_days->>$1::text)::numeric,0) days
   FROM administrative_processes p JOIN process_types t ON t.id=p.type_id JOIN users u ON u.id=p.owner_id LEFT JOIN departments d ON d.id=u.department_id
   WHERE t."group"='leave' AND p.start_date IS NOT NULL AND p.end_date IS NOT NULL
   AND p.start_date<=make_date(($1::text)::int,12,31) AND p.end_date>=make_date(($1::text)::int,1,1)
   AND u.active AND u.deleted_at IS NULL AND (u.id=$2 OR u.department_id=ANY($3::int[]) AND p.status='approved' AND EXISTS(SELECT 1 FROM leave_records lr WHERE lr.process_id=p.id AND lr.active))
   ORDER BY p.start_date,u.name`,[query.year,actor.id,departmentIds])).rows;
  return {year:query.year,departments,people,periods:periods.map(p=>({id:p.id,owner_id:p.owner_id,employee:p.employee,department_id:p.department_id,department:p.department,start_date:p.start_date,end_date:p.end_date,status:p.status,days:Number(p.days),subject:p.owner_id===actor.id?p.subject:'Férias'}))};
 });
 app.get('/api/processes/workspace',async r=>{
  const actor=requireUser(r),gs=await grants(pool,actor.id),admin=actor.roles.includes('admin'),leaveTypes=(await pool.query("SELECT id FROM process_types WHERE key IN ('leave','leave_change')")).rows.map(row=>row.id),hr=gs.some(g=>g.role==='hr'&&(g.type_id===null||leaveTypes.includes(g.type_id)));
  const rows=(await pool.query(`${select} WHERE p.owner_id=$1 OR p.registered_by=$1 OR EXISTS(SELECT 1 FROM process_grants g WHERE g.user_id=$1 AND (g.expires_at IS NULL OR g.expires_at>now()) AND (g.type_id IS NULL OR g.type_id=p.type_id) AND (g.department_id IS NULL OR g.department_id=p.department_id OR g.department_id=p.responsible_department_id)) ORDER BY p.id DESC LIMIT 2000`,[actor.id])).rows;
  const processes=rows.map(p=>({...p,...permissions(p,actor.id,gs)})).filter(p=>p.can_read).map(publicProcess);
  const balances=(await accounts(pool)).filter(a=>a.user_id===actor.id||gs.some(g=>g.role==='hr'&&(g.type_id===null||leaveTypes.includes(g.type_id))&&(g.department_id===null||a.department_id===g.department_id)));
  return {types:(await pool.query('SELECT * FROM process_types ORDER BY name')).rows,processes,my_grants:gs,grants:admin?(await pool.query('SELECT g.*,u.name "user" FROM process_grants g JOIN users u ON u.id=g.user_id ORDER BY u.name')).rows:[],people:admin||hr||gs.some(g=>g.role==='protocol')?(await pool.query("SELECT id,name,department_id FROM users WHERE active AND deleted_at IS NULL AND 'processes'=ANY(modules) ORDER BY name")).rows:[],departments:(await pool.query('SELECT id,name FROM departments ORDER BY name')).rows,accounts:balances,holidays:(await pool.query('SELECT date,name FROM leave_holidays ORDER BY date')).rows,technical_admin:admin,can_hr:hr,today:(await pool.query('SELECT CURRENT_DATE today')).rows[0].today};
 });
 app.post('/api/processes/grants',async r=>{
  const actor=requireRoles(r,'admin'),b=grantFields.parse(r.body);
  validateGrantExpiry(b);
  await transaction(async db=>{
   await actorLock(db,r);
   if(!(await db.query("SELECT id FROM users WHERE id=$1 AND active AND deleted_at IS NULL AND 'processes'=ANY(modules) FOR UPDATE",[b.user_id])).rowCount)fail(400,'Autorize o módulo para a conta ativa antes de atribuir funções.');
   await db.query('INSERT INTO process_grants(user_id,role,type_id,department_id,justification,expires_at) VALUES($1,$2,$3,$4,$5,$6)',[b.user_id,b.role,b.type_id,b.department_id,b.justification,b.expires_at]);
   if(b.role==='authority'){
    await db.query("UPDATE users SET modules=ARRAY['transport','tasks','stocks','procurement','processes','patrimonio','suporte']::text[] WHERE id=$1",[b.user_id]);
   }
   await audit(db,actor.id,'grant','process_grants',b.user_id,{role:b.role,type_id:b.type_id,department_id:b.department_id,justification:b.justification,expires_at:b.expires_at,council_all_modules:b.role==='authority'});
  });
  return {message:b.role==='authority'?'Função de Conselho Diretivo atribuída com acesso a todos os módulos.':'Função atribuída no âmbito indicado.'};
 });
 app.patch('/api/processes/grants/:id',async r=>{
  const actor=requireRoles(r,'admin'),b=grantFields.extend({expected:grantFields}).parse(r.body);validateGrantExpiry(b);
  await transaction(async db=>{
   await actorLock(db,r);
   if(!(await db.query("SELECT id FROM users WHERE id=$1 AND active AND deleted_at IS NULL AND 'processes'=ANY(modules) FOR UPDATE",[b.user_id])).rowCount)fail(400,'A conta precisa de estar ativa e ter acesso ao módulo.');
   const old=(await db.query('SELECT * FROM process_grants WHERE id=$1 FOR UPDATE',[idOf(r)])).rows[0];
   if(!old)fail(404,'Esta atribuição já foi removida. Atualize a lista.');
   if(old.user_id!==b.user_id)fail(400,'Para atribuir uma função a outra pessoa, crie uma nova atribuição.');
   if(JSON.stringify(grantSnapshot(old))!==JSON.stringify(grantSnapshot(b.expected)))fail(409,'Esta função foi alterada por outro administrador. Atualize a lista e reveja os dados.');
   if((await db.query('SELECT 1 FROM process_grants WHERE id<>$1 AND user_id=$2 AND role=$3 AND type_id IS NOT DISTINCT FROM $4::integer AND department_id IS NOT DISTINCT FROM $5::integer',[old.id,b.user_id,b.role,b.type_id,b.department_id])).rowCount)fail(409,'Esta pessoa já tem essa função no mesmo âmbito. Edite a atribuição existente.');
   await db.query('UPDATE process_grants SET role=$1,type_id=$2,department_id=$3,justification=$4,expires_at=$5 WHERE id=$6',[b.role,b.type_id,b.department_id,b.justification,b.expires_at,old.id]);
   await audit(db,actor.id,'update','process_grants',old.user_id,{grant_id:old.id,before:grantSnapshot(old),after:grantSnapshot(b)});
  });return {message:'Função e âmbito atualizados.'};
 });
 app.delete('/api/processes/grants/:id',async r=>{const actor=requireRoles(r,'admin');await transaction(async db=>{await actorLock(db,r);const g=(await db.query('SELECT * FROM process_grants WHERE id=$1',[idOf(r)])).rows[0];if(!g)fail(404,'Função inexistente.');await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[g.user_id]);await db.query('DELETE FROM process_grants WHERE id=$1',[g.id]);await audit(db,actor.id,'revoke','process_grants',g.user_id,{role:g.role});});return {message:'Função removida.'};});
 for(const method of ['POST','PUT'] as const)app.route({method,url:`/api/processes/types${method==='PUT'?'/:id':''}`,handler:async r=>{const actor=requireRoles(r,'admin'),b=processTypeSchema.parse(r.body);const result=await transaction(async db=>{await actorLock(db,r);for(const step of b.workflow)if(step.department_id&&!(await db.query('SELECT 1 FROM departments WHERE id=$1',[step.department_id])).rowCount)fail(400,'Serviço de encaminhamento inexistente.');if(b.group==='leave'&&!b.workflow.some(s=>s.role==='hr'))fail(400,'O fluxo de férias deve incluir conferência pelos Recursos Humanos.');let id=method==='PUT'?idOf(r):null;if(id){const old=(await db.query('SELECT * FROM process_types WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!old)fail(404,'Tipo inexistente.');if((old.group!==b.group||old.confidentiality!==b.confidentiality)&&(await db.query('SELECT 1 FROM administrative_processes WHERE type_id=$1',[id])).rowCount)fail(409,'Crie outro tipo para alterar a classificação de processos existentes.');if(['sick_notice','medical_certificate'].includes(old.key)&&(b.confidentiality!=='medical'||b.group!=='absence'))fail(400,'A documentação médica mantém a proteção clínica.');await db.query('UPDATE process_types SET name=$1,"group"=$2,confidentiality=$3,workflow=$4,validation_reference=$5,active=$6,retention_days=$7,version=version+1 WHERE id=$8',[b.name,b.group,b.confidentiality,JSON.stringify(b.workflow),b.validation_reference,b.active,b.retention_days,id]);}else id=(await db.query('INSERT INTO process_types(key,name,"group",confidentiality,workflow,validation_reference,active,retention_days) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',[token(),b.name,b.group,b.confidentiality,JSON.stringify(b.workflow),b.validation_reference,b.active,b.retention_days])).rows[0].id;await audit(db,actor.id,'configure','process_types',id,{name:b.name,validation_reference:b.validation_reference});return id;});return {id:result,message:'Tipo e fluxo guardados. A referência de validação institucional é necessária para submeter.'};}});
 app.put('/api/processes/leave-accounts',async r=>{
  const b=z.object({user_id:z.number().int().positive(),year:z.number().int().min(1900).max(2200),entitlement:z.number().finite().min(0).max(9999),counting:z.enum(['calendar','working']),workdays:z.array(z.number().int().min(1).max(7)).min(1).max(7),reference:z.string().trim().max(500).default(''),version:z.number().int().nonnegative()}).parse(r.body);
  await transaction(async db=>{await db.query('SELECT pg_advisory_xact_lock(8102040,$1)',[b.user_id]);const a=await actorLock(db,r),u=(await db.query("SELECT * FROM users WHERE id=$1 AND active AND deleted_at IS NULL AND 'processes'=ANY(modules) FOR UPDATE",[b.user_id])).rows[0];if(!u)fail(400,'Conta ativa com acesso ao módulo necessária.');const gs=await grants(db,a.id),leaveTypes=(await db.query("SELECT id FROM process_types WHERE key IN ('leave','leave_change')")).rows.map(row=>row.id);if(!leaveTypes.length||!gs.some(g=>g.role==='hr'&&(g.type_id===null||leaveTypes.includes(g.type_id))&&(g.department_id===null||g.department_id===u.department_id)))fail(403,'A validação de saldos exige Recursos Humanos no serviço indicado.');const old=(await db.query('SELECT * FROM leave_accounts WHERE user_id=$1 AND year=$2 FOR UPDATE',[b.user_id,b.year])).rows[0];if((old?.version??0)!==b.version)fail(409,'O saldo foi atualizado entretanto.');const used=(await db.query('SELECT coalesce(sum(days),0) n FROM leave_records WHERE user_id=$1 AND year=$2 AND active',[b.user_id,b.year])).rows[0].n;if(b.entitlement<used)fail(409,'O direito validado não pode ficar abaixo dos dias já aprovados.');await db.query('INSERT INTO leave_accounts(user_id,year,entitlement,counting,workdays,reference,validated_by) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(user_id,year) DO UPDATE SET entitlement=excluded.entitlement,counting=excluded.counting,workdays=excluded.workdays,reference=excluded.reference,validated_by=excluded.validated_by,version=leave_accounts.version+1',[b.user_id,b.year,b.entitlement,b.counting,[...new Set(b.workdays)],b.reference,a.id]);await audit(db,a.id,'validate_balance','process_leave_accounts',b.user_id,{year:b.year});});return {message:'Direito e saldo validados pelos Recursos Humanos.'};
 });
 app.put('/api/processes/holidays',async r=>{const b=z.object({date:z.string().date(),name:z.string().trim().min(3).max(100)}).parse(r.body);await transaction(async db=>{const a=await actorLock(db,r);if(!(await grants(db,a.id)).some(g=>g.role==='hr'&&g.department_id===null&&g.type_id===null))fail(403,'O calendário exige Recursos Humanos com âmbito institucional.');await db.query('INSERT INTO leave_holidays(date,name,recorded_by) VALUES($1,$2,$3) ON CONFLICT(date) DO UPDATE SET name=excluded.name,recorded_by=excluded.recorded_by',[b.date,b.name,a.id]);await audit(db,a.id,'calendar','process_holidays',null,{date:b.date});});return {message:'Data do calendário guardada.'};});
 for(const method of ['POST','PATCH'] as const)app.route({method,url:`/api/processes${method==='PATCH'?'/:id':''}`,handler:async r=>{
  const b=processDraftSchema.parse(r.body),v=method==='PATCH'?version.parse(r.body).version:null;
  const id=await transaction(async db=>{const a=await actorLock(db,r),old=method==='PATCH'?await visible(db,a.id,idOf(r),true):null;if(old&&(!old.can_edit||old.version!==v))fail(409,'Atualize o processo e confirme que continua editável.');const type=(await db.query('SELECT * FROM process_types WHERE id=$1 AND active FOR SHARE',[b.type_id])).rows[0];if(!type)fail(400,'Escolha um tipo ativo.');if(old&&old.type_id!==b.type_id)fail(400,'Crie outro processo para alterar o tipo.');if(b.applicant_id&&b.applicant_id!==a.id)fail(403,'Cada utilizador só pode criar ou editar processos em seu próprio nome.');const ownerId=old?.owner_id??a.id,u=(await db.query('SELECT id,name,department_id FROM users WHERE id=$1 AND active AND deleted_at IS NULL',[ownerId])).rows[0];if(!u)fail(400,'Requerente inexistente.');const gs=await grants(db,a.id),scope={type_id:type.id,department_id:u.department_id};if(ownerId!==a.id)fail(403,'Cada utilizador só pode criar ou editar processos em seu próprio nome.');if(type.confidentiality==='medical'&&ownerId!==a.id&&!scoped(gs,'medical',scope)&&!scoped(gs,'protocol',scope))fail(403,'O registo de documentação médica de terceiros exige Secretaria / Protocolo ou autorização médica.');if(b.channel!=='platform'&&!scoped(gs,'protocol',scope)&&!scoped(gs,'hr',scope))fail(403,'O registo presencial, por e-mail ou expedido exige função de registo.');if(type.group!=='general'&&(!b.start_date||!b.end_date))fail(400,'Indique o período de férias ou ausência.');if(type.key==='leave_change'&&!b.amendment_of)fail(400,'Indique o processo de férias original.');if(b.amendment_of){const original=await visible(db,a.id,b.amendment_of);if(type.group!=='leave'||original.group!=='leave'||original.owner_id!==ownerId||original.status!=='approved')fail(400,'Escolha um período de férias aprovado do mesmo requerente.');}
   const leave=type.group==='leave'?await calculatedLeave(db,ownerId,b.start_date!,b.end_date!):{};
   const fields={type_id:type.id,owner_id:ownerId,registered_by:old?.registered_by??a.id,department_id:old?.department_id??u.department_id,responsible_department_id:b.responsible_department_id,applicant_name:b.applicant_name||u.name,applicant_identification:b.applicant_identification,recipient:b.recipient,subject:b.subject,description:b.description,confidentiality:type.confidentiality,priority:b.priority,channel:b.channel,due_date:b.due_date,start_date:b.start_date,end_date:b.end_date,amendment_of:b.amendment_of,leave_days:JSON.stringify(leave)};const keys=Object.keys(fields);let id=old?.id;if(id)await db.query(`UPDATE administrative_processes SET ${keys.map((k,i)=>`${k}=$${i+1}`).join(',')},version=version+1 WHERE id=$${keys.length+1}`,[...Object.values(fields),id]);else id=(await db.query(`INSERT INTO administrative_processes(${keys.join(',')}) VALUES(${keys.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING id`,Object.values(fields))).rows[0].id;await event(db,a.id,{id,status:old?.status??'draft'},old?'updated':'created');if(b.submit){if(type.group!=='leave')fail(400,'A submissão direta está disponível para pedidos de férias.');await submitProcess(db,a.id,id,old?old.version+1:1);}return id;
  });return {id,message:b.submit?'Pedido de férias submetido para aprovação. Acompanhe as etapas na plataforma.':'Rascunho de processo guardado.'};
 }});
 app.post('/api/processes/:id/submit',async r=>{const v=version.parse(r.body).version;await transaction(async db=>{const actor=await actorLock(db,r);await submitProcess(db,actor.id,idOf(r),v);});return {message:'Processo submetido para aprovação. Acompanhe as etapas na plataforma.'};});
 app.post('/api/processes/:id/action',async r=>{
  const b=version.extend({action:z.enum(['advance','return','reject','cancel','clarify','opinion','dispatch','forward','document_status','archive','purge']),note:z.string().trim().min(3).max(3000),department_id:z.number().int().positive().optional(),document_status:z.enum(['received','checked','incomplete','registered']).optional()}).parse(r.body);
  const deletedFiles:string[]=[];await transaction(async db=>{const a=await actorLock(db,r),p=await visible(db,a.id,idOf(r),true),gs=await grants(db,a.id);let status=p.status,step=p.step;if(p.version!==b.version)fail(409,'O processo foi atualizado entretanto.');if(b.action==='archive'){if(!p.can_archive)fail(403,'O arquivo exige uma decisão concluída e função competente.');await db.query("UPDATE administrative_processes SET status='archived',retain_until=CASE WHEN $1::int IS NULL THEN NULL ELSE CURRENT_DATE+$1::int END,version=version+1 WHERE id=$2",[p.retention_days,p.id]);}else if(b.action==='purge'){if(!p.can_purge||!p.retain_until||p.retain_until>(await db.query('SELECT CURRENT_DATE d')).rows[0].d)fail(403,'A eliminação documental exige arquivo, prazo de retenção cumprido e função expressa.');if((await db.query('SELECT 1 FROM process_documents WHERE process_id=$1 AND medical AND deleted_at IS NULL LIMIT 1',[p.id])).rowCount&&!scoped(gs,'medical',p))fail(403,'A eliminação de documentos clínicos exige autorização médica expressa.');deletedFiles.push(...(await db.query('SELECT stored_name FROM process_documents WHERE process_id=$1',[p.id])).rows.map(d=>d.stored_name));await db.query("UPDATE process_documents SET deleted_at=coalesce(deleted_at,now()),original_name='Documento eliminado' WHERE process_id=$1",[p.id]);await db.query("UPDATE process_events SET note='' WHERE process_id=$1",[p.id]);await db.query("UPDATE administrative_processes SET description='',applicant_identification='',subject='Processo arquivado — conteúdo eliminado',version=version+1 WHERE id=$1",[p.id]);}else if(b.action==='cancel'){status='cancelled';if(p.owner_id!==a.id||closed.has(p.status))fail(403,'Só o requerente pode cancelar pedidos por decidir.');await db.query("UPDATE administrative_processes SET status='cancelled',closed_at=now(),version=version+1 WHERE id=$1",[p.id]);}else{
    if(!p.can_act||closed.has(p.status))fail(403,'Não tem competência para esta etapa ou o processo está concluído.');
    if(b.action==='advance'){step++;if(p.group==='leave'){const ownerGrants=await grants(db,p.owner_id);const ownerIsDirector=ownerGrants.some(g=>g.role==='service_director'&&(g.type_id===null||g.type_id===p.type_id));if(ownerIsDirector){while(step<p.workflow_snapshot.length&&p.workflow_snapshot[step]?.role==='service_director')step++;if(step<p.workflow_snapshot.length&&p.workflow_snapshot[step]?.role==='hr'&&p.workflow_snapshot[step-1]?.role==='service_director')step++;}}status=step>=p.workflow_snapshot.length?'approved':'analysis';if(status==='approved'&&p.group==='leave')await approveLeave(db,p,a.id);}
    if(b.action==='return')status='returned';if(b.action==='clarify')status='clarification';if(b.action==='reject')status='rejected';
    if(b.action==='forward'&&!b.department_id)fail(400,'Indique o serviço de destino.');if(b.action==='forward'&&p.workflow_snapshot[p.step]?.department_id&&p.workflow_snapshot[p.step].department_id!==b.department_id)fail(400,'Esta etapa tem um serviço competente fixo. Siga o fluxo validado ou peça a revisão institucional da configuração.');
    if(b.action==='document_status'&&(!b.document_status||!scoped(gs,'hr',p)&&!scoped(gs,'protocol',p)&&!scoped(gs,'medical',p)))fail(403,'A situação documental exige função de conferência.');
    if(b.action==='document_status'&&b.document_status==='checked'&&(p.confidentiality==='medical'||(await db.query('SELECT 1 FROM process_documents WHERE process_id=$1 AND medical AND deleted_at IS NULL LIMIT 1',[p.id])).rowCount)&&!scoped(gs,'medical',p))fail(403,'A conferência de documentação clínica exige autorização médica expressa.');
    await db.query('UPDATE administrative_processes SET status=$1,step=$2,responsible_department_id=coalesce($3,responsible_department_id),document_status=coalesce($4,document_status),closed_at=CASE WHEN $5 THEN now() ELSE closed_at END,version=version+1 WHERE id=$6',[status,step,b.action==='forward'?b.department_id:null,b.action==='document_status'?b.document_status:null,closed.has(status),p.id]);
    }await event(db,a.id,p,b.action,b.note);const next=(await db.query(`${select} WHERE p.id=$1`,[p.id])).rows[0];
     if(['advance','return','clarify','reject','cancel','forward'].includes(b.action))await syncProcessTask(db,next,a.id,b.action==='advance'?step:p.step,b.action==='advance',closed.has(status),p.step);
     await announce(db,next);
  });for(const file of deletedFiles)await unlink(path.join(uploadDir(),'processes',file)).catch(e=>{if(e.code!=='ENOENT')r.log.error({file},'Ficheiro marcado como eliminado aguarda limpeza física.');});return {message:'Operação registada no histórico.'};
 });
 app.get('/api/processes/:id',async r=>{const a=requireUser(r),p=await visible(pool,a.id,idOf(r));const events=(await pool.query('SELECT e.id,e.action,e.note,e.created_at,u.name actor FROM process_events e JOIN users u ON u.id=e.actor_id WHERE e.process_id=$1 ORDER BY e.id DESC',[p.id])).rows;const docs=(await pool.query('SELECT id,original_name,mime,size,version,replaces_id,created_at,deleted_at,medical FROM process_documents WHERE process_id=$1 ORDER BY id DESC',[p.id])).rows;await audit(pool,a.id,'read','process_access',p.id,{reserved:p.confidentiality!=='institutional'});return {process:publicProcess(p),events:events.map(e=>({...e,note:p.can_private_content?e.note:''})),documents:docs.map(d=>({...d,original_name:!d.deleted_at&&p.can_documents&&(!d.medical||p.can_clinical_documents)?d.original_name:d.deleted_at?'Documento eliminado':'Documento reservado',can_download:!d.deleted_at&&p.can_documents&&(!d.medical||p.can_clinical_documents)}))};});
 app.post('/api/processes/:id/documents',async r=>{
  const a=requireUser(r),p=await visible(pool,a.id,idOf(r));if(!p.can_upload_documents)fail(403,'Não pode anexar documentos neste estado ou âmbito autorizado.');const q=z.object({replaces_id:z.coerce.number().int().positive().optional(),medical:z.enum(['true','false']).optional()}).parse(r.query),medical=p.confidentiality==='medical'||q.medical==='true';if(medical&&!p.can_clinical_documents)fail(403,'A documentação clínica exige autorização expressa da Secretaria, do responsável do fluxo ou da função médica.');
  const part=await r.file();if(!part)fail(400,'Selecione um documento.');const bytes=await part.toBuffer(),mime=await documentMime(bytes),name=path.basename(part.filename).slice(0,180),stored=token(),dir=path.join(uploadDir(),'processes');await mkdir(dir,{recursive:true,mode:0o700});await writeFile(path.join(dir,stored),bytes,{flag:'wx',mode:0o600});
  try{await transaction(async db=>{await actorLock(db,r);const current=await visible(db,a.id,p.id,true);if(closed.has(current.status)||!current.can_upload_documents||medical&&!current.can_clinical_documents)fail(409,'O estado ou acesso mudou.');let revision=1;if(q.replaces_id){const old=(await db.query('SELECT * FROM process_documents WHERE id=$1 AND process_id=$2 AND deleted_at IS NULL',[q.replaces_id,p.id])).rows[0];if(!old||old.medical&&!medical)fail(400,'A nova versão deve conservar a proteção do documento anterior.');revision=old.version+1;}await db.query('INSERT INTO process_documents(process_id,actor_id,stored_name,original_name,mime,size,medical,replaces_id,version) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[p.id,a.id,stored,name,mime,bytes.length,medical,q.replaces_id??null,revision]);await event(db,a.id,p,'document_uploaded');});}catch(e){await unlink(path.join(dir,stored));throw e;}return {message:'Documento privado anexado.'};
 });
 app.get('/api/processes/documents/:id',async(r,reply)=>{const a=requireUser(r),inline=(r.query as {inline?:string})?.inline==='1',file=(await pool.query('SELECT * FROM process_documents WHERE id=$1 AND deleted_at IS NULL',[idOf(r)])).rows[0];if(!file)fail(404,'Documento inexistente.');const p=await visible(pool,a.id,file.process_id);if(!p.can_documents||file.medical&&!p.can_clinical_documents)fail(404,'Documento inexistente ou sem acesso.');const canInline=inline&&(file.mime==='application/pdf'||file.mime.startsWith('image/'));await audit(pool,a.id,canInline?'view':'download','process_document_access',p.id,{document_id:file.id});return reply.type(file.mime).header('Content-Security-Policy',canInline?"default-src 'self' 'unsafe-inline'; frame-ancestors 'self'":"default-src 'none'; sandbox").header('Content-Disposition',`${canInline?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(file.original_name)}`).send(await readFile(path.join(uploadDir(),'processes',file.stored_name)));});
 app.get('/api/processes/:id/pdf',async(r,reply)=>{
  const a=requireUser(r),p=publicProcess(await visible(pool,a.id,idOf(r)));
  const isInternal=p.group==='leave'||p.group==='absence';
  const {doc,margin,drawSignature,finish}=createLetterheadPdf({
   serviceSubtitle:p.group==='leave'||p.group==='absence'?'Departamento de Gestão dos Recursos Humanos (DGRH)':(p.responsible_department||p.department||'Secretariado e Assessoria'),
   margin:54,
  });
  const year=new Date(p.created_at).toLocaleString('en-CA',{timeZone:'Atlantic/Cape_Verde',year:'numeric'});
  const date=formatLongDatePt(p.created_at);
  const contentWidth=doc.page.width-margin*2;
  const fmtPt=(v?:string|null)=>{
   if(!v)return '—';
   const s=String(v).slice(0,10);
   const m=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
   return m?`${m[3]}/${m[2]}/${m[1]}`:s;
  };
  if(isInternal){
   const docTitle=p.group==='leave'?'REGISTO DE FÉRIAS':'COMUNICAÇÃO DE AUSÊNCIA';
   doc.font('Helvetica-Bold').fontSize(13).fillColor('#123E55').text(docTitle,margin,doc.y,{width:contentWidth,align:'center'});
   doc.moveDown(0.25).font('Helvetica').fontSize(10).fillColor('#475569').text(`Protocolo: ${p.code}`,margin,doc.y,{width:contentWidth,align:'center'});
   doc.moveDown(1.2);

   // Bloco de identificação institucional
   const boxX=margin,boxY=doc.y,boxW=contentWidth;
   const periodText=p.start_date&&p.end_date?`${fmtPt(p.start_date)} a ${fmtPt(p.end_date)}`:'Não indicado';
   const typeLabel=p.can_private_content?(p.type_name||p.subject):'Comunicação de ausência (conteúdo reservado)';
   const fields:[string,string][]=[
    ['Colaborador(a)',p.applicant_name||p.owner||'—'],
    ['Departamento / Serviço',p.department||'—'],
    ['Tipo de pedido',typeLabel],
    ['Período',periodText],
    ['Data de registo',fmtPt(p.created_at)],
    ['Estado atual',processStates[p.status as keyof typeof processStates]||p.status],
   ];
   const rowH=20;
   const boxH=fields.length*rowH+16;
   doc.save().roundedRect(boxX,boxY,boxW,boxH,4).fillAndStroke('#F1F6FA','#D5DFE8').restore();
   let fy=boxY+10;
   for(const [label,val] of fields){
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#123E55').text(`${label}:`,boxX+12,fy,{width:155,continued:false});
    doc.font('Helvetica').fontSize(9.5).fillColor('#0F172A').text(String(val),boxX+172,fy,{width:boxW-184});
    fy+=rowH;
   }
   doc.y=boxY+boxH+16;

   // Descrição / Observações (respeitando proteção de dados clínicos)
   doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#123E55').text('Observações / Fundamentação',margin,doc.y);
   doc.moveDown(0.35);
   if(p.can_private_content){
    doc.font('Helvetica').fontSize(9.5).fillColor('#1E293B').text(p.description||'Sem observações adicionais.',margin,doc.y,{width:contentWidth,align:'justify',lineGap:3});
   }else{
    doc.font('Helvetica-Oblique').fontSize(9.5).fillColor('#64748B').text('O conteúdo detalhado e os documentos clínicos deste processo são de acesso reservado para proteção de dados pessoais e de saúde.',margin,doc.y,{width:contentWidth,lineGap:3});
   }
   doc.moveDown(1.1);

   // Resumo da tramitação
   const events=(await pool.query(
    `SELECT e.action,e.created_at,u.name actor_name
     FROM process_events e
     LEFT JOIN users u ON u.id=e.actor_id
     WHERE e.process_id=$1
     ORDER BY e.id ASC`,
    [p.id],
   )).rows;
   const actionLabels:Record<string,string>={
    created:'Rascunho criado',
    updated:'Processo atualizado',
    submitted:'Submetido',
    advance:'Etapa concluída / avançada',
    approved:'Aprovado',
    rejected:'Rejeitado',
    returned:'Devolvido para correção',
    clarification:'Pedido de esclarecimentos',
    cancelled:'Cancelado',
    archived:'Arquivado',
    document_status:'Situação documental atualizada',
   };
   if(events.length>0){
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#123E55').text('Histórico de tramitação',margin,doc.y);
    doc.moveDown(0.35);
    for(const ev of events){
     const dt=new Date(ev.created_at).toLocaleString('pt-PT',{timeZone:'Atlantic/Cape_Verde',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
     const actLabel=actionLabels[ev.action]||ev.action;
     doc.font('Helvetica-Bold').fontSize(9).fillColor('#0F172A').text(`• ${actLabel}`,margin+4,doc.y,{continued:true});
     doc.font('Helvetica').fontSize(9).fillColor('#475569').text(` — ${ev.actor_name||'Sistema'} (${dt})`);
     doc.moveDown(0.2);
    }
   }

   doc.moveDown(1.4).font('Helvetica').fontSize(9.5).fillColor('#334155').text(`Instituto Nacional de Saúde Pública na Praia, ${date}.`,margin,doc.y,{width:contentWidth,align:'left'});
   drawSignature('O(A) Requerente / Colaborador(a)',p.applicant_name||p.owner||'','C/C: Departamento de Gestão dos Recursos Humanos (DGRH)');
  }else{
   doc.font('Helvetica').fontSize(10.5).text('À',margin,doc.y).moveDown(0.4).font('Helvetica-Bold').text(p.recipient||'Instituição destinatária').moveDown(0.3).font('Helvetica').text('Praia');
   doc.moveDown(2).font('Helvetica-Bold').fontSize(12).text(`PROCESSO Nº ${String(p.id).padStart(3,'0')}/INSP/${year}`,margin,doc.y,{width:contentWidth,align:'center',underline:true});
   doc.moveDown(1.8).font('Helvetica-Bold').fontSize(10.5).text(`O Instituto Nacional de Saúde Pública, NIF ${INSP_NIF}, `,{width:contentWidth,align:'justify',lineGap:4,continued:true}).font('Helvetica').text(`solicita o tratamento do assunto «${p.subject}».`);
   doc.moveDown(1.2).font('Helvetica').fontSize(10).text(p.can_private_content?(p.description||`Requer-se a tramitação do seguinte processo administrativo: ${p.subject}.`):`Requer-se a tramitação do processo administrativo: ${p.subject}.`,{width:contentWidth,align:'justify',lineGap:4});
   doc.moveDown(1.2).font('Helvetica').fontSize(10).text(`Situação atual: ${processStates[p.status as keyof typeof processStates]}.`);
   doc.moveDown(2).text(`Instituto Nacional de Saúde Pública na Praia, ${date}.`,{width:contentWidth,align:'left'});
   drawSignature('O(A) Requerente / Responsável',p.applicant_name||'','C/C: Gabinete do Presidente do INSP');
  }
  await audit(pool,a.id,'pdf','process_access',p.id,{});
  const inline=(r.query as {inline?:string})?.inline==='1';
  return reply.type('application/pdf').header('Content-Security-Policy',inline?"default-src 'self' 'unsafe-inline'; frame-ancestors 'self'":"default-src 'none'; sandbox").header('Content-Disposition',`${inline?'inline':'attachment'}; filename="${p.code}.pdf"`).send(await finish());
 });
 app.get('/api/processes/export/leave',async(r,reply)=>{const a=requireUser(r),gs=await grants(pool,a.id);if(!gs.some(g=>g.role==='hr'))fail(403,'Mapa de férias reservado aos Recursos Humanos.');const rows=(await pool.query(`${select} WHERE EXISTS(SELECT 1 FROM leave_records l WHERE l.process_id=p.id AND l.active) ORDER BY p.start_date,p.id`)).rows.filter(p=>scoped(gs,'hr',p));const cell=(s:any)=>'"'+String(s??'').replace(/^[=+@-]/,"'").replaceAll('"','""')+'"';return reply.type('text/csv; charset=utf-8').header('Content-Disposition','attachment; filename="mapa-ferias.csv"').send('\uFEFF'+[['Protocolo','Requerente','Serviço','Início','Fim','Dias'],...rows.map(p=>[p.code,p.applicant_name,p.department,p.start_date.split('-').reverse().join('/'),p.end_date.split('-').reverse().join('/'),Object.values(p.leave_days).reduce((n:any,x:any)=>n+x,0)])].map(row=>row.map(cell).join(';')).join('\r\n'));});
}
