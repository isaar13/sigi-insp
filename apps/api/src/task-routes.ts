import type {FastifyInstance,FastifyRequest} from 'fastify';
import {z} from 'zod';
import {mkdir,writeFile,readFile,unlink} from 'node:fs/promises';
import path from 'node:path';
import {pool,transaction,audit,notify,type DB} from '../../../packages/database/index.js';
import {taskSchema,taskStatuses,taskPriorities,taskUnitScope,taskUnitLabel,canAssignTask,taskProfileFromGrants,type TaskUnit,type TaskGrant} from '../../../packages/shared/tasks.js';
import {inspServices,inspOrganizationSource,organizationNameKey} from '../../../packages/shared/organization.js';
import {requireUser,requireRoles,fail,token} from './security.js';
import {uploadDir} from './fleet-routes.js';

const idOf=(request:FastifyRequest)=>z.coerce.number().int().positive().parse((request.params as {id:string}).id);
const selectTask=`SELECT t.*, 'T-'||lpad(t.id::text,greatest(6,length(t.id::text)),'0') code, n.name unit, a.name assignee,s.name supervisor,b.name board FROM tasks t JOIN task_units n ON n.id=t.unit_id JOIN users a ON a.id=t.assignee_id LEFT JOIN users s ON s.id=t.supervisor_id LEFT JOIN users b ON b.id=t.board_id`;

function resolveAccess(units:TaskUnit[],grants:TaskGrant[],userId:number){
 const board=grants.some(g=>g.role==='board'),managed=new Set<number>();
 for(const unit of units){let current:TaskUnit|undefined=unit;const seen=new Set<number>();while(current&&!seen.has(current.id)){seen.add(current.id);if(!current.active)break;if(board||grants.some(g=>g.unit_id===current!.id))managed.add(unit.id);current=units.find(u=>u.id===current!.parent_id);}}
 return {units,grants,board,managed,userId};
}
async function access(db:DB,userId:number){
 const units=(await db.query<TaskUnit>('SELECT * FROM task_units ORDER BY name')).rows;
 const grants=(await db.query<TaskGrant>('SELECT * FROM task_grants WHERE user_id=$1',[userId])).rows;
 return resolveAccess(units,grants,userId);
}
type Access=Awaited<ReturnType<typeof access>>;
const manages=(a:Access,unit:number)=>a.managed.has(unit);
const participates=(a:Access,t:any)=>[t.created_by,t.assignee_id,t.supervisor_id,t.board_id].includes(a.userId);
const canRead=(a:Access,t:any)=>a.board||manages(a,t.unit_id)||participates(a,t);
const canUpdate=(a:Access,t:any)=>manages(a,t.unit_id)||[t.assignee_id,t.supervisor_id,t.board_id].includes(a.userId);
const canPlan=(a:Access,t:any)=>manages(a,t.unit_id)||(t.assignee_id===a.userId&&[...a.managed].some(id=>taskUnitScope(a.units,t.unit_id).has(id)));
const present=(a:Access,t:any)=>({...t,unit:taskUnitLabel(a.units,t.unit_id),can_manage:t.status==='done'?manages(a,t.unit_id):canPlan(a,t),can_update:canUpdate(a,t)});
async function visibleTask(db:DB,a:Access,id:number,lock=false){
 const t=(await db.query(`${selectTask} WHERE t.id=$1${lock?' FOR UPDATE OF t':''}`,[id])).rows[0];
 if(!t||!canRead(a,t))fail(404,'Tarefa inexistente ou sem acesso.');return t;
}
async function event(db:DB,actor:number,id:number,action:string,detail:unknown={}){
 await db.query('INSERT INTO task_events(task_id,actor_id,action,detail) VALUES($1,$2,$3,$4)',[id,actor,action,JSON.stringify(detail)]);
 // O conteúdo da tarefa fica no histórico protegido, não na auditoria técnica global.
 await audit(db,actor,action,'tasks',id);
}
async function validatePeople(db:DB,a:Access,body:z.infer<typeof taskSchema>){
 // Atribuir e eliminar/desativar uma conta concorrem pelo mesmo bloqueio.
 await db.query('SELECT id FROM users WHERE id=ANY($1::int[]) ORDER BY id FOR UPDATE',[[...new Set([body.assignee_id,body.supervisor_id,body.board_id].filter((id):id is number=>id!==null))]]);
 if(!manages(a,body.unit_id)||!a.units.find(u=>u.id===body.unit_id)?.active)fail(403,'Não tem permissão para atribuir tarefas nesta unidade.');
 for(const [field,id] of [['assignee',body.assignee_id],['supervisor',body.supervisor_id],['board',body.board_id]] as const){
  if(id===null)continue;
  const person=(await db.query("SELECT id,department_id FROM users WHERE id=$1 AND active AND deleted_at IS NULL AND 'tasks'=ANY(modules)",[id])).rows[0];
  if(!person)fail(400,'Um dos intervenientes não tem uma conta ativa com acesso a Tarefas.');
  const other=await access(db,id);
  if(field==='board'){if(!other.board)fail(400,'O acompanhamento do Conselho Diretivo exige esse perfil em Tarefas.');}
  else if(field==='supervisor'){if(!other.managed.has(body.unit_id))fail(400,'O supervisor deve ter permissão de chefia nesta unidade.');}
  else {
   if(!canAssignTask(a.units,a.grants,a.userId,body.unit_id,{...person,name:'',managed_units:[...other.managed],board:other.board,profile:taskProfileFromGrants(other.grants)}))fail(400,'Escolha um interveniente permitido pela hierarquia e pelo âmbito do seu serviço ou unidade.');
  }
 }
}
const checkVersion=(t:any,version:number)=>{if(t.version!==version)fail(409,'Esta tarefa foi atualizada por outra pessoa. Atualize os dados antes de guardar.');};
const versionSchema=z.object({version:z.number().int().positive()});
const csvCell=(value:unknown)=>{let s=String(value??'');if(/^[\s]*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};

export async function taskRoutes(app:FastifyInstance){
 app.get('/api/tasks/workspace',async request=>{
  const actor=requireUser(request),a=await access(pool,actor.id),technical=actor.roles.includes('admin');
  const tasks=(await pool.query(`${selectTask} WHERE $1::boolean OR t.unit_id=ANY($2::int[]) OR $3 IN (t.created_by,t.assignee_id,t.supervisor_id,t.board_id) ORDER BY t.due_date,t.id`,[a.board,[...a.managed],actor.id])).rows.map(t=>present(a,t));
  const relevant=new Set(a.managed);
  for(const id of a.managed){let current=a.units.find(u=>u.id===id);const seen=new Set<number>();while(current&&!seen.has(current.id)){seen.add(current.id);relevant.add(current.id);current=a.units.find(u=>u.id===current!.parent_id);}}
  const candidates=(await pool.query(`SELECT DISTINCT u.id,u.name,u.department_id FROM users u WHERE u.active AND u.deleted_at IS NULL AND 'tasks'=ANY(u.modules) AND ($1::boolean OR u.id=$2 OR u.department_id IN(SELECT department_id FROM task_units WHERE id=ANY($3::int[])) OR u.id IN(SELECT user_id FROM task_grants WHERE role='board' OR unit_id=ANY($3::int[]))) ORDER BY u.name`,[technical||a.board,actor.id,[...relevant]])).rows;
  const candidateGrants=(await pool.query<TaskGrant>('SELECT * FROM task_grants WHERE user_id=ANY($1::int[])',[candidates.map(p=>p.id)])).rows;
  const people=candidates.map(person=>{const permissions=resolveAccess(a.units,candidateGrants.filter(g=>g.user_id===person.id),person.id);return {...person,managed_units:[...permissions.managed],board:permissions.board,profile:taskProfileFromGrants(candidateGrants.filter(g=>g.user_id===person.id))};});
  return {units:a.units,grants:technical?(await pool.query('SELECT * FROM task_grants ORDER BY id')).rows:a.grants,people,managed_units:[...a.managed],technical_admin:technical,tasks,today:(await pool.query('SELECT CURRENT_DATE AS date')).rows[0].date};
 });
 app.get('/api/tasks/export',async(request,reply)=>{
  const actor=requireUser(request),a=await access(pool,actor.id);
  const rows=(await pool.query(`${selectTask} WHERE $1::boolean OR t.unit_id=ANY($2::int[]) OR $3 IN (t.created_by,t.assignee_id,t.supervisor_id,t.board_id) ORDER BY t.due_date,t.id`,[a.board,[...a.managed],actor.id])).rows.map(t=>present(a,t));
  const filters=z.object({status:z.enum(['todo','in_progress','done']).optional(),unit:z.coerce.number().int().positive().optional(),assignee:z.coerce.number().int().positive().optional(),board:z.union([z.literal('none'),z.coerce.number().int().positive()]).optional(),priority:z.enum(['high','medium','low']).optional(),from:z.string().date().optional(),to:z.string().date().optional(),search:z.string().max(200).optional(),view:z.enum(['all','mine','overdue','done']).default('all')}).parse(request.query);
  const today=(await pool.query('SELECT CURRENT_DATE AS date')).rows[0].date;
  const filtered=rows.filter(t=>(!filters.status||t.status===filters.status)&&(!filters.unit||taskUnitScope(a.units,filters.unit).has(t.unit_id))&&(!filters.assignee||t.assignee_id===filters.assignee)&&(!filters.board||(filters.board==='none'?t.board_id===null:t.board_id===filters.board))&&(!filters.priority||t.priority===filters.priority)&&(!filters.from||t.due_date>=filters.from)&&(!filters.to||t.due_date<=filters.to)&&(!filters.search||`${t.code} ${t.title} ${t.assignee} ${t.unit}`.toLocaleLowerCase('pt').includes(filters.search.toLocaleLowerCase('pt')))&&(filters.view!=='mine'||t.assignee_id===actor.id)&&(filters.view!=='overdue'||(t.status!=='done'&&t.due_date<today))&&(filters.view!=='done'||t.status==='done'));
  const header=['Código','Título','Serviço / unidade','Responsável','Supervisor','Acompanhamento CD','Prioridade','Estado','Prazo','Conclusão'];
  const lines=[header,...filtered.map(t=>[t.code,t.title,t.unit,t.assignee,t.supervisor,t.board,taskPriorities[t.priority as keyof typeof taskPriorities],taskStatuses[t.status as keyof typeof taskStatuses],t.due_date.split('-').reverse().join('/'),t.completed_at?new Intl.DateTimeFormat('pt-PT',{timeZone:'Atlantic/Cape_Verde'}).format(t.completed_at):''])];
  return reply.type('text/csv; charset=utf-8').header('Content-Disposition','attachment; filename="tarefas-insp.csv"').send('\uFEFF'+lines.map(row=>row.map(csvCell).join(';')).join('\r\n'));
 });
 app.get('/api/tasks/:id',async request=>{
  const actor=requireUser(request),a=await access(pool,actor.id),id=idOf(request),task=present(a,await visibleTask(pool,a,id));
  const [comments,events,attachments]=await Promise.all([
   pool.query('SELECT c.id,c.body,c.created_at,u.name actor FROM task_comments c JOIN users u ON u.id=c.actor_id WHERE task_id=$1 ORDER BY c.id',[id]),
   pool.query('SELECT e.id,e.action,e.detail,e.created_at,u.name actor FROM task_events e JOIN users u ON u.id=e.actor_id WHERE task_id=$1 ORDER BY e.id DESC',[id]),
   pool.query('SELECT f.id,f.original_name,f.size,f.created_at,u.name actor FROM task_attachments f JOIN users u ON u.id=f.actor_id WHERE task_id=$1 ORDER BY f.id',[id])]);
  return {task,comments:comments.rows,events:events.rows,attachments:attachments.rows};
 });
 app.post('/api/tasks',async request=>{
  const actor=requireUser(request),body=taskSchema.parse(request.body);
  const id=await transaction(async db=>{await db.query('SELECT pg_advisory_xact_lock_shared(8102028)');const a=await access(db,actor.id);await validatePeople(db,a,body);
   const id=(await db.query('INSERT INTO tasks(title,description,expected_result,unit_id,created_by,assignee_id,supervisor_id,board_id,priority,due_date) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id',[body.title,body.description,body.expected_result,body.unit_id,actor.id,body.assignee_id,body.supervisor_id,body.board_id,body.priority,body.due_date])).rows[0].id;
   await event(db,actor.id,id,'create',body);
   for(const user of new Set([body.assignee_id,body.supervisor_id,body.board_id]))if(user&&user!==actor.id)await notify(db,user,'Tarefas · Nova atribuição',`Foi indicado como interveniente na tarefa T-${String(id).padStart(6,'0')}. Consulte o módulo de Tarefas do SIGI-INSP.`,'tasks');
   return id;});return {id,message:'Tarefa registada e atribuída.'};
 });
 app.patch('/api/tasks/:id',async request=>{
  const actor=requireUser(request),id=idOf(request),{version,...body}=taskSchema.merge(versionSchema).parse(request.body);
  await transaction(async db=>{await db.query('SELECT pg_advisory_xact_lock_shared(8102028)');const a=await access(db,actor.id),t=await visibleTask(db,a,id,true);checkVersion(t,version);if(!canPlan(a,t))fail(403,'A edição e atribuição estão reservadas à chefia da unidade.');if(t.status==='done')fail(409,'Reabra a tarefa antes de alterar o planeamento.');await validatePeople(db,a,body);
   await db.query('UPDATE tasks SET title=$1,description=$2,expected_result=$3,unit_id=$4,assignee_id=$5,supervisor_id=$6,board_id=$7,priority=$8,due_date=$9,version=version+1,updated_at=now() WHERE id=$10',[body.title,body.description,body.expected_result,body.unit_id,body.assignee_id,body.supervisor_id,body.board_id,body.priority,body.due_date,id]);
   const before=Object.fromEntries(Object.keys(body).map(k=>[k,t[k]]));
   const labels:Record<string,string>={title:'Título',description:'Descrição',expected_result:'Resultado esperado',unit_id:'Serviço / unidade',assignee_id:'Responsável',supervisor_id:'Supervisor',board_id:'Acompanhamento CD',priority:'Prioridade',due_date:'Prazo'};
   const display=async(key:string,value:unknown)=>{if(value===null||value==='')return 'Não definido';if(key==='unit_id')return a.units.find(u=>u.id===value)?.name||'Unidade anterior';if(['assignee_id','supervisor_id','board_id'].includes(key))return (await db.query('SELECT name FROM users WHERE id=$1',[value])).rows[0]?.name||'Conta anterior';if(key==='priority')return taskPriorities[value as keyof typeof taskPriorities];if(key==='due_date')return String(value).split('-').reverse().join('/');return String(value);};
   const changes=[];for(const key of Object.keys(body) as (keyof typeof body)[])if(String(before[key]??'')!==String(body[key]??''))changes.push({label:labels[key],before:await display(key,before[key]),after:await display(key,body[key])});
   await event(db,actor.id,id,'update',{before,after:body,changes});
   if(t.assignee_id!==body.assignee_id)await notify(db,body.assignee_id,'Tarefas · Atribuição atualizada',`A tarefa ${t.code} foi-lhe atribuída. Consulte o módulo de Tarefas.`,'tasks');
  });return {message:'Tarefa atualizada.'};
 });
 app.post('/api/tasks/:id/status',async request=>{
  const actor=requireUser(request),id=idOf(request),body=versionSchema.extend({status:z.enum(['todo','in_progress','done']),note:z.string().trim().max(2000).default('')}).parse(request.body);
  await transaction(async db=>{const a=await access(db,actor.id),t=await visibleTask(db,a,id,true);checkVersion(t,body.version);if(!canUpdate(a,t))fail(403,'Não pode atualizar esta tarefa.');if(t.status===body.status)fail(409,'A tarefa já tem este estado.');
   if(t.status==='done'&&!manages(a,t.unit_id))fail(403,'A reabertura está reservada à chefia da unidade.');
   if((body.status==='done'||t.status==='done')&&body.note.length<3)fail(400,'Indique uma nota de conclusão ou o motivo da reabertura.');
   await db.query("UPDATE tasks SET status=$1,completed_at=CASE WHEN $1='done' THEN now() ELSE NULL END,completion_note=CASE WHEN $1='done' THEN $2 ELSE NULL END,updated_at=now(),version=version+1 WHERE id=$3",[body.status,body.note,id]);
   await event(db,actor.id,id,t.status==='done'?'reopen':'status',{before:t.status,after:body.status,note:body.note});
  });return {message:body.status==='done'?'Tarefa executada. O registo e o histórico foram preservados.':'Estado atualizado.'};
 });
 app.post('/api/tasks/:id/comments',async request=>{
  const actor=requireUser(request),id=idOf(request),{body}=z.object({body:z.string().trim().min(1).max(4000)}).parse(request.body);
  await transaction(async db=>{const a=await access(db,actor.id),t=await visibleTask(db,a,id,true);if(!canUpdate(a,t))fail(403,'Não pode comentar esta tarefa.');await db.query('INSERT INTO task_comments(task_id,actor_id,body) VALUES($1,$2,$3)',[id,actor.id,body]);await event(db,actor.id,id,'comment');});return {message:'Comentário adicionado.'};
 });
 app.post('/api/tasks/:id/attachments',async request=>{
  const actor=requireUser(request),id=idOf(request);const a=await access(pool,actor.id),task=await visibleTask(pool,a,id);if(!canUpdate(a,task))fail(403,'Não pode anexar ficheiros nesta tarefa.');
  const part=await request.file();if(!part)fail(400,'Selecione um ficheiro.');const buffer=await part.toBuffer();
  const mime=buffer.subarray(0,5).toString()==='%PDF-'?'application/pdf':buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':buffer[0]===255&&buffer[1]===216&&buffer[2]===255?'image/jpeg':null;if(!mime)fail(400,'Envie um PDF, PNG ou JPEG válido, até 8 MB.');
  const dir=path.join(uploadDir(),'tasks'),name=token();await mkdir(dir,{recursive:true});await writeFile(path.join(dir,name),buffer,{flag:'wx',mode:0o600});
  try{await transaction(async db=>{const current=await access(db,actor.id),t=await visibleTask(db,current,id,true);if(!canUpdate(current,t))fail(403,'O seu acesso a esta tarefa foi alterado.');await db.query('INSERT INTO task_attachments(task_id,actor_id,stored_name,original_name,mime,size) VALUES($1,$2,$3,$4,$5,$6)',[id,actor.id,name,path.basename(part.filename).slice(0,180),mime,buffer.length]);await event(db,actor.id,id,'attachment',{name:path.basename(part.filename).slice(0,180)});});}catch(error){await unlink(path.join(dir,name));throw error;}
  return {message:'Anexo adicionado.'};
 });
 app.get('/api/task-attachments/:id',async(request,reply)=>{
  const actor=requireUser(request),id=idOf(request),a=await access(pool,actor.id);const file=(await pool.query('SELECT * FROM task_attachments WHERE id=$1',[id])).rows[0];if(!file)fail(404,'Anexo inexistente.');await visibleTask(pool,a,file.task_id);
  return reply.type(file.mime).header('Content-Disposition',`attachment; filename*=UTF-8''${encodeURIComponent(file.original_name)}`).header('Content-Security-Policy',"default-src 'none'; sandbox").send(await readFile(path.join(uploadDir(),'tasks',file.stored_name)));
 });
 app.post('/api/task-units/insp-structure',async request=>{
  const actor=requireRoles(request,'admin');
  const result=await transaction(async db=>{
   await db.query('SELECT pg_advisory_xact_lock(8102028)');
   const units=(await db.query<TaskUnit>('SELECT * FROM task_units')).rows;
   const departments=(await db.query<{id:number;name:string}>('SELECT * FROM departments')).rows;let added=0,linked=0;
   const ensure=async(name:string,parent:number|null)=>{
    const matching=units.filter(u=>organizationNameKey(u.name)===organizationNameKey(name));
    if(matching.length>1||matching.some(u=>u.parent_id!==parent))fail(409,`Reveja a unidade «${name}»: já existe uma designação igual com outra hierarquia ou duplicada. Nenhuma unidade foi importada.`);
    if(matching.length&&matching[0].department_id!==null)return matching[0].id;
    if(parent!==null&&!units.find(u=>u.id===parent)?.active)fail(409,'Existe um serviço inativo na estrutura. Reveja o seu estado antes de importar subunidades. Nenhuma unidade foi importada.');
    const matches=departments.filter(d=>organizationNameKey(d.name)===organizationNameKey(name));
    if(matches.length>1||matches.some(d=>units.some(u=>u.department_id===d.id&&u.id!==matching[0]?.id)))fail(409,`Reveja o departamento «${name}»: a designação já está associada a outra unidade ou duplicada. Nenhuma alteração foi aplicada.`);
    let department=matches[0];
    if(!department){department=(await db.query<{id:number;name:string}>('INSERT INTO departments(name) VALUES($1) RETURNING *',[name])).rows[0];departments.push(department);await audit(db,actor.id,'create','departments',department.id,{name,source:inspOrganizationSource});}
    let unit=matching[0];
    if(unit){await db.query('UPDATE task_units SET department_id=$1 WHERE id=$2',[department.id,unit.id]);unit.department_id=department.id;}
    else{unit=(await db.query<TaskUnit>('INSERT INTO task_units(name,parent_id,department_id) VALUES($1,$2,$3) RETURNING *',[name,parent,department.id])).rows[0];units.push(unit);added++;}
    linked++;await audit(db,actor.id,matching.length?'update':'create','task_units',unit.id,{name,parent_id:parent,department_id:department.id,source:inspOrganizationSource});return unit.id;
   };
   for(const service of inspServices){const id=await ensure(service.name,null);for(const name of service.children)await ensure(name,id);}
   return {created:added,linked};
  });
  return {...result,message:result.created||result.linked?`Estrutura do documento carregada: ${result.created} unidades adicionadas e ${result.linked} ligações a departamentos preparadas. Os serviços e unidades estão disponíveis na edição de utilizadores.`:'A estrutura do documento já está registada. Os dados existentes foram preservados.'};
 });
 const unitSchema=z.object({name:z.string().trim().min(2).max(140),parent_id:z.number().int().positive().nullable(),department_id:z.number().int().positive().nullable(),active:z.boolean()});
 for(const method of ['post','patch'] as const)app[method](method==='post'?'/api/task-units':'/api/task-units/:id',async request=>{
  const actor=requireRoles(request,'admin'),body=unitSchema.parse(request.body),id=method==='patch'?idOf(request):null;
  await transaction(async db=>{await db.query('SELECT pg_advisory_xact_lock(8102028)');const units=(await db.query<TaskUnit>('SELECT * FROM task_units')).rows;
   if(id&&!units.some(u=>u.id===id))fail(404,'Unidade inexistente.');let parent=body.parent_id;const seen=new Set<number>();while(parent!==null){if(parent===id||seen.has(parent))fail(400,'A hierarquia não pode conter ciclos.');seen.add(parent);const unit=units.find(u=>u.id===parent);if(!unit||!unit.active)fail(400,'Escolha uma unidade superior ativa.');parent=unit.parent_id;}
   if(id&&!body.active&&(await db.query("SELECT 1 FROM tasks WHERE unit_id=$1 AND status<>'done' UNION ALL SELECT 1 FROM task_units WHERE parent_id=$1 AND active LIMIT 1",[id])).rowCount)fail(409,'Conclua ou transfira as tarefas e desative as subunidades antes de desativar esta unidade.');
   const result=id?await db.query('UPDATE task_units SET name=$1,parent_id=$2,department_id=$3,active=$4 WHERE id=$5 RETURNING id',[body.name,body.parent_id,body.department_id,body.active,id]):await db.query('INSERT INTO task_units(name,parent_id,department_id,active) VALUES($1,$2,$3,$4) RETURNING id',[body.name,body.parent_id,body.department_id,body.active]);await audit(db,actor.id,id?'update':'create','task_units',result.rows[0].id,body);
  });return {message:'Estrutura institucional atualizada.'};
 });
 app.post('/api/task-grants',async request=>{
  const actor=requireRoles(request,'admin'),body=z.object({user_id:z.number().int().positive(),role:z.enum(['service_manager','unit_manager','board']),unit_id:z.number().int().positive().nullable()}).parse(request.body);
  if((body.role==='board')!==(body.unit_id===null))fail(400,'Indique uma unidade para a chefia; o Conselho Diretivo tem âmbito institucional.');
  await transaction(async db=>{if(!(await db.query("SELECT id FROM users WHERE id=$1 AND active AND deleted_at IS NULL AND 'tasks'=ANY(modules) FOR UPDATE",[body.user_id])).rowCount)fail(400,'Escolha uma conta ativa com acesso a Tarefas.');if(body.unit_id&&!(await db.query('SELECT id FROM task_units WHERE id=$1 AND active',[body.unit_id])).rowCount)fail(400,'Escolha uma unidade ativa.');const grant=(await db.query('INSERT INTO task_grants(user_id,role,unit_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id',[body.user_id,body.role,body.unit_id])).rows[0];if(grant)await audit(db,actor.id,'grant','task_grants',grant.id,body);});return {message:'Permissão de Tarefas atribuída.'};
 });
 app.delete('/api/task-grants/:id',async request=>{
  const actor=requireRoles(request,'admin'),id=idOf(request);await transaction(async db=>{const grant=(await db.query('SELECT user_id FROM task_grants WHERE id=$1',[id])).rows[0];if(!grant)fail(404,'Permissão inexistente.');await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[grant.user_id]);const removed=(await db.query('DELETE FROM task_grants WHERE id=$1 RETURNING *',[id])).rows[0];if(!removed)fail(404,'Permissão inexistente.');await audit(db,actor.id,'revoke','task_grants',id,removed);});return {message:'Permissão de Tarefas removida.'};
 });
}
