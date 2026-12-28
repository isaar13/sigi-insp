import type {FastifyRequest} from 'fastify';
import type {DB} from '../../../packages/database/index.js';
import type {Module} from '../../../packages/shared/index.js';
import type {TaskProfile,TaskUnit,TaskGrant} from '../../../packages/shared/tasks.js';
import {audit} from '../../../packages/database/index.js';
import {requireModule,requireUser,fail} from './security.js';


/** O perfil é geral; o âmbito é obtido da afetação que o administrador escolheu para a pessoa. */
export async function saveTaskProfile(db:DB,request:FastifyRequest,userId:number,profile:TaskProfile,departmentId:number|null,modules:Module[]){
 const actor=requireModule(request,'tasks');
 if(profile!=='collaborator'&&!modules.includes('tasks'))fail(400,'Autorize o módulo Gestão de Tarefas antes de atribuir este perfil.');
 let unitId:number|null=null;
 if(profile==='service_manager'||profile==='unit_manager'){
  const units=(await db.query<TaskUnit>('SELECT * FROM task_units')).rows;
  let unit=units.find(u=>departmentId!==null&&u.department_id===departmentId);
  if(!unit)fail(400,'Escolha o serviço ou a unidade do utilizador antes de atribuir o perfil de diretor ou coordenador.');
  const seen=new Set<number>();let current:TaskUnit|undefined=unit;
  while(current){if(seen.has(current.id)||!current.active)fail(400,'Escolha um serviço e uma unidade ativos para este utilizador.');seen.add(current.id);if(profile==='service_manager')unit=current;current=units.find(u=>u.id===current!.parent_id);}
  unitId=unit.id;
 }
 const existing=(await db.query<TaskGrant>('SELECT * FROM task_grants WHERE user_id=$1',[userId])).rows;
 const desired=profile==='collaborator'?null:{role:profile,unit_id:unitId};
 for(const grant of existing)if(!desired||grant.role!==desired.role||grant.unit_id!==desired.unit_id){
  await db.query('DELETE FROM task_grants WHERE id=$1',[grant.id]);await audit(db,actor.id,'revoke','task_grants',grant.id,{...grant,source:'user_form',profile});
 }
 if(desired&&!existing.some(g=>g.role===desired.role&&g.unit_id===desired.unit_id)){
  const grant=(await db.query('INSERT INTO task_grants(user_id,role,unit_id) VALUES($1,$2,$3) RETURNING id',[userId,desired.role,desired.unit_id])).rows[0];
  await audit(db,actor.id,'grant','task_grants',grant.id,{user_id:userId,...desired,source:'user_form',profile});
 }
}

/** O chamador mantém o bloqueio do utilizador; a permissão permanece em task_grants. */
export async function saveTaskBoard(db:DB,request:FastifyRequest,userId:number,enabled:boolean|undefined,modules:Module[]){
 if(enabled===undefined)return;
 if(enabled&&!modules.includes('tasks'))fail(400,'O perfil Conselho Diretivo exige acesso ao módulo Gestão de Tarefas.');
 const current=(await db.query("SELECT id FROM task_grants WHERE user_id=$1 AND role='board'",[userId])).rows[0];
 if(Boolean(current)===enabled)return;
 const actor=requireModule(request,'tasks');
 if(enabled){
  const grant=(await db.query("INSERT INTO task_grants(user_id,role,unit_id) VALUES($1,'board',NULL) RETURNING id",[userId])).rows[0];
  await audit(db,actor.id,'grant','task_grants',grant.id,{user_id:userId,role:'board',unit_id:null,source:'user_form'});
 }else{
  await db.query('DELETE FROM task_grants WHERE id=$1',[current.id]);
  await audit(db,requireUser(request).id,'revoke','task_grants',current.id,{user_id:userId,role:'board',unit_id:null,source:'user_form'});
 }
}
