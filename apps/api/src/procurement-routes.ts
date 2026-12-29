import type {FastifyInstance,FastifyRequest} from 'fastify';
import {z} from 'zod';
import {createLetterheadPdf, formatLongDatePt, INSP_NIF} from './pdf-letterhead.js';
import {mkdir,readFile,unlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pool,transaction,audit,notify,type DB} from '../../../packages/database/index.js';
import {procurementDraftSchema,procurementPriorities,procurementStatuses,procurementWorkflowSchema,procurementGrantSchema,procurementGrantPeriodSchema,procurementGrantRevokeSchema,type ProcurementRole,type ProcurementStatus} from '../../../packages/shared/procurement.js';
import {fail,requireRoles,requireUser,token} from './security.js';
import {institutionalOriginUnits,requireOriginUnit} from './institutional-access.js';
import {uploadDir} from './fleet-routes.js';
import {documentMime} from './private-documents.js';

const idOf=(request:FastifyRequest)=>z.coerce.number().int().positive().parse((request.params as {id:string}).id);
const terminal=new Set<ProcurementStatus>(['completed','rejected','cancelled']);
const selectRequisition=`SELECT r.*, 'REQ-'||to_char(r.created_at AT TIME ZONE 'Atlantic/Cape_Verde','YYYY')||'-'||lpad(r.id::text,greatest(6,length(r.id::text)),'0') code,u.name requester,d.name department FROM procurement_requisitions r JOIN users u ON u.id=r.requester_id LEFT JOIN departments d ON d.id=r.department_id`;
const versionSchema=z.object({version:z.number().int().positive()});
const activeGrantSql=`g.revoked_at IS NULL AND (g.valid_from IS NULL OR g.valid_from<=CURRENT_DATE) AND (g.valid_until IS NULL OR g.valid_until>=CURRENT_DATE)`;
const grantStateSql=`CASE WHEN g.revoked_at IS NOT NULL THEN 'revoked' WHEN g.valid_from>CURRENT_DATE THEN 'scheduled' WHEN g.valid_until<CURRENT_DATE THEN 'expired' ELSE 'active' END`;
async function grantManagementLock(db:DB,request:FastifyRequest){await db.query('SELECT pg_advisory_xact_lock(8102031)');await procurementActorLock(db,request);}
async function validateGrantEnd(db:DB,end:string|null){if(end&&(await db.query('SELECT $1::date<CURRENT_DATE expired',[end])).rows[0].expired)fail(400,'A atribuição não pode terminar numa data já passada.');}
async function editableGrant(db:DB,id:number){
 const target=(await db.query('SELECT user_id FROM procurement_grants WHERE id=$1',[id])).rows[0];
 if(!target)fail(404,'Atribuição inexistente.');
 await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[target.user_id]);
 const grant=(await db.query('SELECT * FROM procurement_grants WHERE id=$1 FOR UPDATE',[id])).rows[0];
 if(grant.revoked_at)fail(409,'A atribuição já foi revogada. O histórico mantém-se.');
 return grant;
}
async function procurementActorLock(db:DB,r:FastifyRequest){
 const actor=requireUser(r),adminAction=/\/api\/procurement\/(workflows|grants)/.test(r.url);
 if(!(await db.query("SELECT id FROM users u WHERE id=$1 AND active AND deleted_at IS NULL AND NOT must_change_password AND 'procurement'=ANY(modules) AND (NOT $2::boolean OR EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='admin')) FOR SHARE",[actor.id,adminAction])).rowCount)fail(403,'As permissões de Requisições foram alteradas. Entre novamente.');
}

async function roleGrant(db:DB,userId:number,role:ProcurementRole,departmentId:number|null){
 return Boolean((await db.query(`SELECT 1 FROM procurement_grants g WHERE g.user_id=$1 AND g.role=$2 AND (g.department_id IS NULL OR g.department_id=$3) AND ${activeGrantSql} LIMIT 1`,[userId,role,departmentId])).rowCount);
}
async function canRead(db:DB,userId:number,requisition:any){
 if(requisition.requester_id===userId)return true;
 const state=requisition.status==='returned'?requisition.return_status:requisition.status;
 if(!state)return false;
 const matching=(requisition.workflow_snapshot||[]).find((step:any)=>step.status===state);
 if(matching&&await roleGrant(db,userId,matching.role,requisition.department_id))return true;
 if(requisition.status!=='draft'){
  for(const step of requisition.workflow_snapshot||[])if(await roleGrant(db,userId,step.role,requisition.department_id))return true;
 }
 return false;
}
async function canAct(db:DB,userId:number,requisition:any){
 if(requisition.requester_id===userId||['draft','returned','completed','rejected','cancelled'].includes(requisition.status))return false;
 const current=requisition.status==='returned'?requisition.return_status:requisition.status;
 const stage=(requisition.workflow_snapshot||[]).find((step:any)=>step.status===current);
 return Boolean(stage&&await roleGrant(db,userId,stage.role,requisition.department_id));
}
async function visible(db:DB,userId:number,id:number,lock=false){
 const requisition=(await db.query(`${selectRequisition} WHERE r.id=$1${lock?' FOR UPDATE OF r':''}`,[id])).rows[0];
 if(!requisition||!await canRead(db,userId,requisition))fail(404,'Requisição inexistente ou sem acesso.');
 return requisition;
}
async function recordEvent(db:DB,actorId:number,id:number,action:string,fromStatus:string|null,toStatus:string|null,note='',data:unknown={}){
 await db.query('INSERT INTO procurement_events(requisition_id,actor_id,action,from_status,to_status,note,data) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,actorId,action,fromStatus,toStatus,note,JSON.stringify(data)]);
 await audit(db,actorId,action,'procurement_requisitions',id,{from_status:fromStatus,to_status:toStatus});
}
async function announceRole(db:DB,role:ProcurementRole,departmentId:number|null,id:number,code:string){
 const users=(await db.query(`SELECT DISTINCT user_id FROM procurement_grants g JOIN users u ON u.id=g.user_id WHERE g.role=$1 AND (g.department_id IS NULL OR g.department_id=$2) AND ${activeGrantSql} AND u.active AND u.deleted_at IS NULL AND u.id<>$3`,[role,departmentId,id])).rows;
 for(const {user_id} of users)await notify(db,user_id,'Requisição pendente de análise',`${code} aguarda a sua etapa de análise no módulo Requisições.`,'procurement');
}
function nextRole(workflow:any[],status:string):ProcurementRole|null{return workflow.find(step=>step.status===status)?.role||null;}

export async function procurementRoutes(app:FastifyInstance){
 app.get('/api/procurement/workspace',async request=>{
  const actor=requireUser(request),technicalAdmin=actor.roles.includes('admin');
  const requisitions=(await pool.query(`${selectRequisition} WHERE r.requester_id=$1 OR EXISTS(SELECT 1 FROM procurement_grants g WHERE g.user_id=$1 AND ${activeGrantSql} AND (g.department_id IS NULL OR g.department_id=r.department_id) AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.workflow_snapshot) s WHERE s->>'role'=g.role)) ORDER BY r.updated_at DESC,r.id DESC LIMIT 500`,[actor.id])).rows;
  for(const req of requisitions){req.can_edit=req.requester_id===actor.id&&['draft','returned'].includes(req.status);req.can_act=await canAct(pool,actor.id,req);}
  const [grants,users,departments,myGrants,govRow]=await Promise.all([
   technicalAdmin?pool.query(`SELECT g.*,${grantStateSql} state,u.name user,d.name department FROM procurement_grants g JOIN users u ON u.id=g.user_id LEFT JOIN departments d ON d.id=g.department_id ORDER BY u.name,g.role,g.id DESC`):Promise.resolve({rows:[]}),
   technicalAdmin?pool.query("SELECT u.id,u.name,u.department_id,d.name department FROM users u LEFT JOIN departments d ON d.id=u.department_id WHERE u.active AND u.deleted_at IS NULL AND 'procurement'=ANY(u.modules) ORDER BY u.name"):Promise.resolve({rows:[]}),
   technicalAdmin?pool.query('SELECT id,name FROM departments ORDER BY name'):Promise.resolve({rows:[]}),
   pool.query(`SELECT g.role,g.department_id FROM procurement_grants g WHERE g.user_id=$1 AND ${activeGrantSql} ORDER BY g.role`,[actor.id]),
   pool.query('SELECT * FROM procurement_governance_rules WHERE id=true')
  ]);
  return {origin_units:await institutionalOriginUnits(pool,actor.id),requisitions:requisitions.filter(req=>req.requester_id===actor.id||req.status!=='draft'),grants:grants.rows,my_grants:myGrants.rows,users:users.rows,departments:departments.rows,technical_admin:technicalAdmin,governance_rules:govRow.rows[0]??null,today:(await pool.query('SELECT CURRENT_DATE today')).rows[0].today};
 });
 app.get('/api/procurement/workflows',async request=>{
  requireRoles(request,'admin');
  return (await pool.query('SELECT request_type,steps,updated_at FROM procurement_workflows ORDER BY request_type')).rows;
 });
 app.put('/api/procurement/workflows/:type',async request=>{
  const actor=requireRoles(request,'admin'),type=z.enum(['goods','services']).parse((request.params as {type:string}).type),steps=procurementWorkflowSchema.parse((request.body as any)?.steps);
  if(steps[0].status!=='validation'||steps.at(-1)?.status!=='in_reception'||!steps.some(step=>step.status==='awaiting_authorization')||!steps.some(step=>step.status==='authorized'))fail(400,'O fluxo deve começar pela validação, incluir autorização interna e terminar na receção.');
  await transaction(async db=>{await procurementActorLock(db,request);await db.query('UPDATE procurement_workflows SET steps=$1,updated_by=$2,updated_at=now() WHERE request_type=$3',[JSON.stringify(steps),actor.id,type]);await audit(db,actor.id,'configure_workflow','procurement_workflows',null,{request_type:type,steps});});
  return {message:'Fluxo atualizado. Aplica-se a novas requisições; os processos existentes mantêm o fluxo registado na submissão.'};
 });
 app.post('/api/procurement/grants',async request=>{
  const actor=requireRoles(request,'admin'),body=procurementGrantSchema.parse(request.body);
  const id=await transaction(async db=>{await grantManagementLock(db,request);
   await validateGrantEnd(db,body.valid_until);
   const user=(await db.query("SELECT id FROM users WHERE id=$1 AND active AND deleted_at IS NULL AND 'procurement'=ANY(modules) FOR UPDATE",[body.user_id])).rows[0];
   if(!user)fail(400,'A conta deve estar ativa e ter acesso ao módulo Requisições.');
   if(body.department_id&&(await db.query('SELECT 1 FROM departments WHERE id=$1',[body.department_id])).rowCount===0)fail(400,'Departamento inexistente.');
   const grant=(await db.query('INSERT INTO procurement_grants(user_id,role,department_id,justification,valid_from,valid_until,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[body.user_id,body.role,body.department_id,body.justification,body.valid_from,body.valid_until,actor.id])).rows[0];
   await audit(db,actor.id,'grant','procurement_grants',body.user_id,{grant_id:grant.id,after:grant});return grant.id;
  });return {id,message:'Atribuição registada com fundamento e vigência.'};
 });
 app.patch('/api/procurement/grants/:id',async request=>{
  const actor=requireRoles(request,'admin'),id=idOf(request),body=procurementGrantPeriodSchema.parse(request.body);
  await transaction(async db=>{await grantManagementLock(db,request);const before=await editableGrant(db,id);
   if(before.version!==body.expected_version)fail(409,'A atribuição foi alterada. Reabra a edição antes de guardar.');
   await validateGrantEnd(db,body.valid_until);
   if(!(await db.query("SELECT id FROM users WHERE id=$1 AND active AND deleted_at IS NULL AND 'procurement'=ANY(modules)",[before.user_id])).rowCount)fail(400,'A conta deve estar ativa e ter acesso ao módulo Requisições.');
   const after=(await db.query('UPDATE procurement_grants SET justification=$1,valid_from=$2,valid_until=$3,version=version+1 WHERE id=$4 RETURNING *',[body.justification,body.valid_from,body.valid_until,id])).rows[0];
   await audit(db,actor.id,'update','procurement_grants',before.user_id,{grant_id:id,before,after});
  });return {message:'Fundamento e vigência atualizados. A função e o âmbito foram preservados.'};
 });
 app.delete('/api/procurement/grants/:id',async request=>{
  const actor=requireRoles(request,'admin'),id=idOf(request),body=procurementGrantRevokeSchema.parse(request.body);
  await transaction(async db=>{await grantManagementLock(db,request);const before=await editableGrant(db,id);
   if(before.version!==body.expected_version)fail(409,'A atribuição foi alterada. Atualize os dados antes de revogar.');
   const after=(await db.query('UPDATE procurement_grants SET revoked_by=$1,revoked_at=now(),revocation_reason=$2,version=version+1 WHERE id=$3 RETURNING *',[actor.id,body.reason,id])).rows[0];
   await audit(db,actor.id,'revoke','procurement_grants',before.user_id,{grant_id:id,before,after});
  });return {message:'Atribuição revogada. O fundamento e o histórico foram preservados.'};
 });
 app.post('/api/procurement/requisitions',async request=>{
  const actor=requireUser(request),body=procurementDraftSchema.parse(request.body);
  const id=await transaction(async db=>{await procurementActorLock(db,request);
   const user=(await db.query('SELECT department_id FROM users WHERE id=$1 AND active AND deleted_at IS NULL FOR SHARE',[actor.id])).rows[0];
   await db.query('SELECT pg_advisory_xact_lock(8102028)');
   const origin=body.origin_unit_id?await requireOriginUnit(db,actor.id,body.origin_unit_id):null;
   const id=(await db.query('INSERT INTO procurement_requisitions(request_type,requester_id,department_id,title,justification,priority,estimated_value,origin_unit_id,origin_unit_name) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',[body.request_type,actor.id,origin?origin.department_id:user.department_id,body.title,body.justification,body.priority,body.estimated_value,origin?.id??null,origin?.name??null])).rows[0].id;
   await db.query('INSERT INTO procurement_items(requisition_id,description,specifications,quantity,unit,estimated_unit_value,position) SELECT $1,x.description,x.specifications,x.quantity,x.unit,x.estimated_unit_value,x.position FROM jsonb_to_recordset($2::jsonb) AS x(description text,specifications text,quantity numeric,unit text,estimated_unit_value numeric,position integer)',[id,JSON.stringify(body.items.map((item,position)=>({...item,position:position+1})))]);
   await recordEvent(db,actor.id,id,'created',null,'draft','',{origin_unit_id:origin?.id??null,origin_unit_name:origin?.name??null,department_id:origin?origin.department_id:user.department_id});
   return id;
  });
  return {id,message:'Rascunho de requisição guardado.'};
 });
 app.patch('/api/procurement/requisitions/:id',async request=>{
  const actor=requireUser(request),id=idOf(request),{version,...body}=procurementDraftSchema.merge(versionSchema).parse(request.body);
  await transaction(async db=>{await procurementActorLock(db,request);
   const req=await visible(db,actor.id,id,true);if(req.requester_id!==actor.id||!['draft','returned'].includes(req.status))fail(403,'Só pode editar o seu rascunho ou uma requisição devolvida para correção.');
   if(req.workflow_snapshot.length&&req.request_type!==body.request_type)fail(409,'O tipo de uma requisição submetida mantém-se. Crie outra requisição para alterar o tipo.');
   if(req.version!==version)fail(409,'A requisição foi atualizada por outra pessoa. Atualize os dados antes de guardar.');
   const originId=body.origin_unit_id===undefined?req.origin_unit_id:body.origin_unit_id;
   if(req.workflow_snapshot.length&&originId!==req.origin_unit_id)fail(409,'A unidade de origem de uma requisição submetida mantém-se, incluindo nas devoluções.');
   await db.query('SELECT pg_advisory_xact_lock(8102028)');
   const origin=originId?await requireOriginUnit(db,actor.id,originId,!req.workflow_snapshot.length):null;
   const departmentId=req.workflow_snapshot.length||(!origin&&req.origin_unit_id===null)?req.department_id:origin?origin.department_id:(await db.query('SELECT department_id FROM users WHERE id=$1',[actor.id])).rows[0].department_id;
   const originName=req.workflow_snapshot.length?req.origin_unit_name:origin?.name??null;
   await db.query('UPDATE procurement_requisitions SET request_type=$1,title=$2,justification=$3,priority=$4,estimated_value=$5,origin_unit_id=$6,origin_unit_name=$7,department_id=$8,version=version+1,updated_at=now() WHERE id=$9',[body.request_type,body.title,body.justification,body.priority,body.estimated_value,originId,originName,departmentId,id]);
   await db.query('DELETE FROM procurement_items WHERE requisition_id=$1',[id]);
   await db.query('INSERT INTO procurement_items(requisition_id,description,specifications,quantity,unit,estimated_unit_value,position) SELECT $1,x.description,x.specifications,x.quantity,x.unit,x.estimated_unit_value,x.position FROM jsonb_to_recordset($2::jsonb) AS x(description text,specifications text,quantity numeric,unit text,estimated_unit_value numeric,position integer)',[id,JSON.stringify(body.items.map((item,position)=>({...item,position:position+1})))]);
   await recordEvent(db,actor.id,id,'updated',req.status,req.status,'',{origin_unit_id:originId,origin_unit_name:originName,department_id:departmentId,previous_origin_unit_id:req.origin_unit_id});
  });
  return {message:'Requisição atualizada.'};
 });
 app.post('/api/procurement/requisitions/:id/submit',async request=>{
  const actor=requireUser(request),id=idOf(request),{version}=versionSchema.parse(request.body);
  await transaction(async db=>{await procurementActorLock(db,request);
   const req=await visible(db,actor.id,id,true);
   if(req.requester_id!==actor.id||!['draft','returned'].includes(req.status))fail(403,'Só pode submeter o seu rascunho ou uma requisição devolvida.');
   if(req.version!==version)fail(409,'A requisição foi atualizada por outra pessoa.');
   await db.query('SELECT pg_advisory_xact_lock(8102028)');
   if(req.origin_unit_id){
    const origin=await requireOriginUnit(db,actor.id,req.origin_unit_id,!req.workflow_snapshot.length);
    if(!req.workflow_snapshot.length&&origin.department_id!==req.department_id)fail(409,'O enquadramento da unidade mudou. Volte a guardar o rascunho antes de submeter.');
   }
   if(!(await db.query('SELECT 1 FROM procurement_items WHERE requisition_id=$1 LIMIT 1',[id])).rowCount)fail(400,'Adicione pelo menos um bem ou serviço antes de submeter.');
   let workflow=req.workflow_snapshot;
   let nextStatus:string;
   if(req.status==='returned'){nextStatus=req.return_status;workflow=req.workflow_snapshot;}
   else{workflow=(await db.query('SELECT steps FROM procurement_workflows WHERE request_type=$1',[req.request_type])).rows[0]?.steps;if(!workflow?.length)fail(409,'Configure e valide o fluxo de requisições antes da submissão.');nextStatus=workflow[0].status;}
   await db.query("UPDATE procurement_requisitions SET status=$1,return_status=NULL,workflow_snapshot=$2,version=version+1,updated_at=now() WHERE id=$3",[nextStatus,JSON.stringify(workflow),id]);
   await recordEvent(db,actor.id,id,req.status==='returned'?'resubmitted':'submitted',req.status,nextStatus,'',{origin_unit_id:req.origin_unit_id,origin_unit_name:req.origin_unit_name,department_id:req.department_id});
   const role=nextRole(workflow,nextStatus);
   if(role)await announceRole(db,role,req.department_id,actor.id,req.code);
  });
  return {message:'Requisição submetida para análise. A submissão não constitui adjudicação nem autorização de pagamento.'};
 });
 app.post('/api/procurement/requisitions/:id/transition',async request=>{
  const actor=requireUser(request),id=idOf(request),body=versionSchema.extend({decision:z.enum(['advance','return','reject','cancel']),note:z.string().trim().max(2000).default('')}).parse(request.body);
  await transaction(async db=>{await procurementActorLock(db,request);
   const req=await visible(db,actor.id,id,true);if(req.version!==body.version)fail(409,'A requisição foi atualizada por outra pessoa.');
   if(body.decision==='cancel'){
    if(req.requester_id!==actor.id||!['draft','returned','validation','administrative_review','financial_review','awaiting_authorization'].includes(req.status))fail(403,'Esta requisição já não pode ser cancelada pelo requerente.');
   }else if(!await canAct(db,actor.id,req))fail(403,'Não tem competência para decidir esta etapa.');
   if(body.decision!=='advance'&&body.note.length<3)fail(400,'Indique o fundamento da decisão.');
   const from=req.status;let to:ProcurementStatus;
   if(body.decision==='cancel')to='cancelled';
   else if(body.decision==='reject')to='rejected';
   else if(body.decision==='return')to='returned';
   else{
    const rules=(await db.query('SELECT * FROM procurement_governance_rules WHERE id=true')).rows[0];
    if(rules?.enforce_segregation&&!rules.allow_same_user_override_in_test){
     const controlStages=['administrative_review','financial_review','awaiting_authorization'];
     if(controlStages.includes(req.status)){
      const priorControl=(await db.query(`SELECT 1 FROM procurement_events WHERE requisition_id=$1 AND actor_id=$2 AND action='advance' AND from_status=ANY($3::text[]) AND from_status<>$4 LIMIT 1`,[id,actor.id,controlStages,req.status])).rowCount;
      if(priorControl)fail(403,'Segregação de funções ativa: o mesmo utilizador não pode validar duas etapas distintas de controlo na mesma requisição.');
     }
     if(req.status==='awaiting_authorization'&&rules.authorizer_limit!==null&&req.estimated_value!==null&&Number(req.estimated_value)>Number(rules.authorizer_limit)){
      const inConselho=Boolean((await db.query(`SELECT 1 FROM institutional_memberships m JOIN institutional_workspaces w ON w.unit_id=m.unit_id WHERE w.code='conselho' AND m.user_id=$1 AND m.revoked_at IS NULL AND m.valid_from<=CURRENT_DATE AND (m.valid_until IS NULL OR m.valid_until>=CURRENT_DATE) LIMIT 1`,[actor.id])).rowCount);
      if(!inConselho)fail(403,`Valor estimado (${req.estimated_value} CVE) acima da alçada padrão (${rules.authorizer_limit} CVE): exige autorização por membro do Conselho Diretivo.`);
     }
    }
    if(req.status==='administrative_review'&&req.request_type==='goods'&&req.stock_check==='pending')fail(409,'Registe a verificação de stock antes de encaminhar.');
    if(req.status==='financial_review'&&!req.budget_reference.trim())fail(409,'Registe a referência da análise financeira / cabimento.');
    if(req.status==='awaiting_authorization'&&!req.authorization_reference.trim())fail(409,'Registe a referência da autorização interna.');
    if(req.status==='in_acquisition'&&!req.procurement_reference.trim())fail(409,'Registe a referência do procedimento de aquisição.');
    if(req.status==='in_reception'&&!req.reception_note.trim())fail(409,'Registe a conferência de receção antes de concluir.');
    const steps=req.workflow_snapshot as {status:ProcurementStatus;role:ProcurementRole}[],index=steps.findIndex(step=>step.status===(req.status==='returned'?req.return_status:req.status));
    if(index<0)fail(409,'Não existe uma etapa de fluxo ativa para esta requisição.');
    to=steps[index+1]?.status||'completed';
   }
   await db.query("UPDATE procurement_requisitions SET status=$1,return_status=$2,stock_check=CASE WHEN $4 THEN 'pending' ELSE stock_check END,stock_check_note=CASE WHEN $4 THEN '' ELSE stock_check_note END,budget_reference=CASE WHEN $4 THEN '' ELSE budget_reference END,authorization_reference=CASE WHEN $4 THEN '' ELSE authorization_reference END,procurement_reference=CASE WHEN $4 THEN '' ELSE procurement_reference END,reception_note=CASE WHEN $4 THEN '' ELSE reception_note END,version=version+1,updated_at=now() WHERE id=$3",[to,body.decision==='return'?req.workflow_snapshot[0].status:null,id,body.decision==='return']);
   await recordEvent(db,actor.id, id,body.decision,from,to,body.note);
   if(req.requester_id!==actor.id)await notify(db,req.requester_id,`Requisição ${to==='returned'?'devolvida':to==='rejected'?'indeferida':to==='completed'?'concluída':'atualizada'}`,`A requisição ${req.code} foi atualizada. Consulte o módulo Requisições.`,'procurement');
   const next=nextRole(req.workflow_snapshot,to);
   if(next&&!terminal.has(to))await announceRole(db,next,req.department_id,actor.id,req.code);
  });
  return {message:'Decisão registada no histórico. A aprovação interna não equivale a adjudicação ou autorização de pagamento.'};
 });
 app.post('/api/procurement/requisitions/:id/stock-check',async request=>{
  const actor=requireUser(request),id=idOf(request),body=z.object({status:z.enum(['available','partial','unavailable','not_applicable']),note:z.string().trim().min(3).max(2000),version:z.number().int().positive()}).parse(request.body);
  await transaction(async db=>{await procurementActorLock(db,request);
   const req=await visible(db,actor.id,id,true);if(req.version!==body.version)fail(409,'A requisição foi atualizada por outra pessoa.');
   if(terminal.has(req.status))fail(409,'A requisição está concluída; o histórico está protegido.');
   if(!await roleGrant(db,actor.id,'administrative',req.department_id))fail(403,'A verificação de stock está reservada aos Serviços Administrativos.');
   await db.query('UPDATE procurement_requisitions SET stock_check=$1,stock_check_note=$2,version=version+1,updated_at=now() WHERE id=$3',[body.status,body.note,id]);
   await recordEvent(db,actor.id,id,'stock_check',req.status,req.status,body.note,{stock_check:body.status});
  });
  return {message:'Verificação de stock registada.'};
 });
 app.post('/api/procurement/requisitions/:id/record',async request=>{
  const actor=requireUser(request),id=idOf(request),body=z.object({field:z.enum(['budget_reference','authorization_reference','procurement_reference','reception_note']),value:z.string().trim().min(2).max(2000),version:z.number().int().positive()}).parse(request.body);
  const allowed:Record<typeof body.field,ProcurementRole>={budget_reference:'finance',authorization_reference:'authorizer',procurement_reference:'procurement',reception_note:'receiver'};
  await transaction(async db=>{await procurementActorLock(db,request);
   const req=await visible(db,actor.id,id,true);if(req.version!==body.version)fail(409,'A requisição foi atualizada por outra pessoa.');
   if(terminal.has(req.status))fail(409,'A requisição está concluída; o histórico está protegido.');
   if(!await roleGrant(db,actor.id,allowed[body.field],req.department_id))fail(403,'Não tem permissão para registar esta informação.');
   await db.query(`UPDATE procurement_requisitions SET ${body.field}=$1,version=version+1,updated_at=now() WHERE id=$2`,[body.value,id]);
   await recordEvent(db,actor.id,id,body.field,req.status,req.status,body.value);
  });
  return {message:'Informação da etapa registada.'};
 });
 app.get('/api/procurement/requisitions/:id',async request=>{
  const actor=requireUser(request),id=idOf(request),req=await visible(pool,actor.id,id);
  const [items,events,attachments,govRow]=await Promise.all([
   pool.query('SELECT * FROM procurement_items WHERE requisition_id=$1 ORDER BY position',[id]),
   pool.query('SELECT e.*,u.name actor FROM procurement_events e JOIN users u ON u.id=e.actor_id WHERE e.requisition_id=$1 ORDER BY e.id DESC',[id]),
   pool.query('SELECT a.id,a.original_name,a.mime,a.size,a.created_at,a.doc_category,a.supplier_name,a.supplier_nif,a.quoted_value,a.is_selected,u.name actor FROM procurement_attachments a JOIN users u ON u.id=a.actor_id WHERE a.requisition_id=$1 ORDER BY a.id',[id]),
   pool.query('SELECT * FROM procurement_governance_rules WHERE id=true')
  ]);
  const rules=govRow.rows[0],governanceAlerts:string[]=[];
  if(rules){
   const val=req.estimated_value!==null?Number(req.estimated_value):null;
   if(val!==null&&rules.department_manager_limit!==null&&val>Number(rules.department_manager_limit))governanceAlerts.push(`Valor estimado (${val} CVE) supera a alçada proposta de chefia (${rules.department_manager_limit} CVE).`);
   if(val!==null&&rules.board_escalation_threshold!==null&&val>Number(rules.board_escalation_threshold))governanceAlerts.push(`Valor estimado (${val} CVE) exige escalonamento proposto ao Conselho Diretivo (> ${rules.board_escalation_threshold} CVE).`);
   const controlActors=events.rows.filter(e=>e.action==='advance'&&['administrative_review','financial_review','awaiting_authorization'].includes(e.from_status)).map(e=>e.actor_id);
   if(new Set(controlActors).size<controlActors.length)governanceAlerts.push('Atenção de segregação: o mesmo utilizador validou mais do que uma etapa de controlo.');
  }
  return {requisition:{...req,can_edit:req.requester_id===actor.id&&['draft','returned'].includes(req.status),can_act:await canAct(pool,actor.id,req)},items:items.rows,events:events.rows,attachments:attachments.rows,governance_alerts:governanceAlerts,governance_rules:rules??null};
 });
 app.post('/api/procurement/requisitions/:id/attachments',async request=>{
  const actor=requireUser(request),id=idOf(request),req=await visible(pool,actor.id,id);
  const canOwnerUpload=req.requester_id===actor.id&&['draft','returned'].includes(req.status);
  const canStaffUpload=['validation','administrative_review','financial_review','awaiting_authorization','authorized','in_acquisition','in_reception','completed'].includes(req.status)&&(
   await roleGrant(pool,actor.id,'department_manager',req.department_id)||
   await roleGrant(pool,actor.id,'administrative',req.department_id)||
   await roleGrant(pool,actor.id,'finance',req.department_id)||
   await roleGrant(pool,actor.id,'authorizer',req.department_id)||
   await roleGrant(pool,actor.id,'procurement',req.department_id)||
   await roleGrant(pool,actor.id,'receiver',req.department_id)
  );
  if(!canOwnerUpload&&!canStaffUpload)fail(403,'Não tem permissão para anexar documentos neste estado da requisição.');
  let buffer:Buffer|null=null,rawName='documento.pdf';
  const fields:Record<string,string>={};
  for await(const part of request.parts()){
   if(part.type==='file'){
    if(!buffer){buffer=await part.toBuffer();rawName=part.filename||'documento.pdf';}
    else{await part.toBuffer();}
   }else{
    fields[part.fieldname]=String(part.value??'').trim();
   }
  }
  if(!buffer)fail(400,'Selecione um documento.');
  const docCategory=(['proforma','final_invoice','receipt','other'].includes(fields.doc_category)?fields.doc_category:'other');
  const supplierName=fields.supplier_name?fields.supplier_name.slice(0,180):null;
  const supplierNif=fields.supplier_nif?fields.supplier_nif.slice(0,40):null;
  const parsedVal=fields.quoted_value?Number(fields.quoted_value.replace(',','.')):null;
  const quotedValue=parsedVal!==null&&Number.isFinite(parsedVal)&&parsedVal>=0?parsedVal:null;
  const mime=await documentMime(buffer);
  const dir=path.join(uploadDir(),'procurement'),stored=token(),original=path.basename(rawName).slice(0,180);await mkdir(dir,{recursive:true});await writeFile(path.join(dir,stored),buffer,{flag:'wx',mode:0o600});
  try{
   await transaction(async db=>{
    await procurementActorLock(db,request);
    const current=await visible(db,actor.id,id,true);
    await db.query(
     'INSERT INTO procurement_attachments(requisition_id,actor_id,stored_name,original_name,mime,size,doc_category,supplier_name,supplier_nif,quoted_value) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
     [id,actor.id,stored,original,mime,buffer!.length,docCategory,supplierName,supplierNif,quotedValue]
    );
    const catLabel=docCategory==='proforma'?'Fatura pró-forma':docCategory==='final_invoice'?'Fatura final':docCategory==='receipt'?'Recibo':'Documento';
    await recordEvent(db,actor.id,id,'attachment',current.status,current.status,`${catLabel} anexada${supplierName?` (${supplierName})`:''}.`,{name:original,doc_category:docCategory,supplier_name:supplierName,quoted_value:quotedValue});
   });
  }catch(error){await unlink(path.join(dir,stored));throw error;}
  return {message:'Documento anexado.'};
 });
 app.post('/api/procurement/attachments/:id/select-quote',async request=>{
  const actor=requireUser(request),id=idOf(request);
  const file=(await pool.query('SELECT * FROM procurement_attachments WHERE id=$1',[id])).rows[0];
  if(!file)fail(404,'Documento inexistente.');
  if(file.doc_category!=='proforma')fail(400,'Apenas faturas pró-forma podem ser selecionadas como proposta vencedora.');
  const req=await visible(pool,actor.id,file.requisition_id);
  const allowed=await roleGrant(pool,actor.id,'procurement',req.department_id)||await roleGrant(pool,actor.id,'authorizer',req.department_id)||await roleGrant(pool,actor.id,'administrative',req.department_id)||await roleGrant(pool,actor.id,'finance',req.department_id);
  if(!allowed)fail(403,'Não tem permissão para selecionar a proposta vencedora.');
  await transaction(async db=>{
   await db.query('UPDATE procurement_attachments SET is_selected=false WHERE requisition_id=$1 AND doc_category=$2',[file.requisition_id,'proforma']);
   await db.query('UPDATE procurement_attachments SET is_selected=true WHERE id=$1',[id]);
   await recordEvent(db,actor.id,file.requisition_id,'quote_selected',req.status,req.status,`Proposta selecionada: ${file.supplier_name||file.original_name}.`,{document_id:id,supplier_name:file.supplier_name,quoted_value:file.quoted_value});
  });
  return {message:'Proposta vencedora selecionada.'};
 });
 app.get('/api/procurement/attachments/:id',async(request,reply)=>{
  const actor=requireUser(request),id=idOf(request),file=(await pool.query('SELECT * FROM procurement_attachments WHERE id=$1',[id])).rows[0];if(!file)fail(404,'Documento inexistente.');
  await visible(pool,actor.id,file.requisition_id);
  const inline=(request.query as Record<string,string|undefined>)?.inline==='1';
  await audit(pool,actor.id,'download','procurement_document_access',file.requisition_id,{document_id:id,inline});
  const disposition=inline&&file.mime==='application/pdf'?'inline':'attachment';
  return reply.type(file.mime).header('Content-Disposition',`${disposition}; filename*=UTF-8''${encodeURIComponent(file.original_name)}`).header('Content-Security-Policy',"default-src 'self' 'unsafe-inline'; frame-ancestors 'self'").send(await readFile(path.join(uploadDir(),'procurement',file.stored_name)));
 });
 app.get('/api/procurement/requisitions/:id/pdf',async(request,reply)=>{
  const actor=requireUser(request),id=idOf(request),req=await visible(pool,actor.id,id);
  const items=(await pool.query('SELECT * FROM procurement_items WHERE requisition_id=$1 ORDER BY position',[id])).rows;
  const events=(await pool.query('SELECT e.*,u.name actor FROM procurement_events e JOIN users u ON u.id=e.actor_id WHERE e.requisition_id=$1 ORDER BY e.id',[id])).rows;
  const attachments=(await pool.query('SELECT * FROM procurement_attachments WHERE requisition_id=$1 ORDER BY id',[id])).rows;
  const selectedQuote=attachments.find((a:any)=>a.doc_category==='proforma'&&a.is_selected);
  const proformas=attachments.filter((a:any)=>a.doc_category==='proforma');
  const authEvent=[...events].reverse().find((e:any)=>e.from_status==='awaiting_authorization'&&e.action==='advance');
  const {doc,margin,drawSignature,finish}=createLetterheadPdf({
   serviceSubtitle:'Serviços de Gestão Administrativo, Financeiro e Patrimonial',
   margin:54,
  });
  const year=new Date(req.created_at).toLocaleString('en-CA',{timeZone:'Atlantic/Cape_Verde',year:'numeric'});
  const longDate=formatLongDatePt(req.created_at);
  const num=String(req.id).padStart(3,'0');
  const contentWidth=doc.page.width-margin*2;

  // Bloco destinatário (prioriza o fornecedor vencedor da consulta ao mercado)
  doc.font('Helvetica').fontSize(10.5).fillColor('#0f172a').text('À',margin,doc.y);
  doc.moveDown(0.5).font('Helvetica-Bold').text(selectedQuote?.supplier_name||req.supplier_name||req.department||'Fornecedor / Destinatário');
  if(selectedQuote?.supplier_nif)doc.font('Helvetica').fontSize(9.5).text(`NIF: ${selectedQuote.supplier_nif}`);
  doc.moveDown(0.4).font('Helvetica').fontSize(10.5).text('Praia');

  // Título oficial centrado, negrito e sublinhado
  doc.moveDown(2.2).font('Helvetica-Bold').fontSize(12).fillColor('#0f172a').text(`REQUISIÇÃO Nº ${num}/INSP/${year}`,margin,doc.y,{width:contentWidth,align:'center',underline:true});

  // Corpo principal no formato oficial INSP
  const tipoTexto=req.request_type==='goods'?'o fornecimento dos bens':'os serviços';
  doc.moveDown(1.8).font('Helvetica-Bold').fontSize(10.5).text(`O Instituto Nacional de Saúde Pública, NIF ${INSP_NIF}, `,{width:contentWidth,align:'justify',lineGap:4,continued:true})
   .font('Helvetica').text(`requisita ${tipoTexto} referente a «${req.title}»${req.justification?`, ${req.justification.replace(/\.$/,'')}`:''}.`);

  if(items.length>0){
   doc.moveDown(1.1).font('Helvetica-Bold').fontSize(10).text('Itens solicitados:');
   doc.moveDown(0.3);
   for(const item of items){
    const line=`${item.position}. ${item.description} — ${item.quantity} ${item.unit}${item.estimated_unit_value===null?'':` (${item.estimated_unit_value} CVE/un)`}`;
    doc.font('Helvetica').fontSize(9.5).text(line,{width:contentWidth,indent:10,lineGap:2});
    if(item.specifications)doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#475569').text(`Especificações: ${item.specifications}`,{width:contentWidth,indent:18}).fillColor('#0f172a');
   }
  }

  // Nota de faturação oficial
  doc.moveDown(1.6).font('Helvetica-Bold').fontSize(10).text('OBS: ',{width:contentWidth,align:'justify',lineGap:3,continued:true})
   .font('Helvetica').text('Solicitamos o envio da fatura em até 3 dias úteis. O recibo deverá ser encaminhado no prazo máximo de 5 dias após a confirmação do pagamento.');

  // Data por extenso
  doc.moveDown(2.2).font('Helvetica').fontSize(10.5).text(`Instituto Nacional de Saúde Pública na Praia, ${longDate}.`,margin,doc.y,{width:contentWidth,align:'left'});

  // Bloco de assinatura: reflete a entidade autorizadora após aprovação da Presidência
  if(authEvent){
   drawSignature('A Presidente do INSP',authEvent.actor||'','C/C: Gabinete do Presidente do INSP');
  }else{
   drawSignature('A Responsável do Serviço',req.requester||'','C/C: Gabinete do Presidente do INSP');
  }

  // Anexo interno com referências das etapas, pró-formas e histórico
  doc.addPage();
  doc.font('Helvetica-Bold').fontSize(12).fillColor('#0f3a52').text(`ANEXO INTERNO · TRAMITAÇÃO (${req.code})`,margin,doc.y,{width:contentWidth});
  doc.moveDown(0.6).font('Helvetica').fontSize(9.5).fillColor('#334155')
   .text(`Estado atual: ${procurementStatuses[req.status as keyof typeof procurementStatuses]}`)
   .text(`Prioridade: ${procurementPriorities[req.priority as keyof typeof procurementPriorities]}`)
   .text(`Serviço / Origem: ${req.origin_unit_name||req.department||'Não indicado'}`)
   .text(`Valor estimado: ${req.estimated_value===null?'Não indicado':`${req.estimated_value} CVE`}`);
  const stockCheckLabels:Record<string,string>={
   pending:'Pendente',available:'Disponível',partial:'Parcialmente disponível',unavailable:'Indisponível',not_applicable:'Não aplicável',
  };
  const eventActionLabels:Record<string,string>={
   created:'Criada',
   updated:'Atualizada',
   submitted:'Submetida',
   resubmitted:'Reenviada após correção',
   stock_check:'Verificação de stock',
   advance:'Validada e encaminhada',
   return:'Devolvida para correção',
   returned:'Devolvida para correção',
   reject:'Indeferida',
   rejected:'Indeferida',
   cancel:'Cancelada',
   cancelled:'Cancelada',
   budget_reference:'Referência financeira / cabimento',
   authorization_reference:'Referência de autorização interna',
   procurement_reference:'Referência de aquisição',
   reception_note:'Informação da receção',
   attachment:'Documento anexado',
   quote_selected:'Proposta selecionada',
  };
  doc.moveDown(0.8).font('Helvetica-Bold').fontSize(10.5).fillColor('#0f172a').text('Referências de controlo e execução');
  doc.moveDown(0.25).font('Helvetica').fontSize(9.5).fillColor('#334155')
   .text(`Verificação de stock: ${stockCheckLabels[req.stock_check]||'Pendente'}${req.stock_check_note?` — ${req.stock_check_note}`:''}`)
   .text(`Referência financeira / cabimento: ${req.budget_reference||'—'}`)
   .text(`Referência de autorização interna: ${req.authorization_reference||'—'}`)
   .text(`Referência de aquisição: ${req.procurement_reference||'—'}`)
   .text(`Informação da receção: ${req.reception_note||'—'}`);
  if(proformas.length>0){
   doc.moveDown(0.8).font('Helvetica-Bold').fontSize(10.5).fillColor('#0f172a').text(`Faturas Pró-forma / Cotações (${proformas.length})`);
   for(const q of proformas){
    doc.moveDown(0.25).font('Helvetica').fontSize(9).fillColor('#334155')
     .text(`• ${q.supplier_name||q.original_name}${q.supplier_nif?` (NIF ${q.supplier_nif})`:''}${q.quoted_value!=null?` — ${q.quoted_value} CVE`:''}${q.is_selected?' [SELECIONADA]':''}`);
   }
  }
  if(events.length>0){
   doc.moveDown(0.9).font('Helvetica-Bold').fontSize(10.5).fillColor('#0f172a').text('Histórico de tramitação');
   for(const event of events){
    const actionLabel=eventActionLabels[event.action]||event.action;
    doc.moveDown(0.3).font('Helvetica').fontSize(9).fillColor('#334155').text(`${new Intl.DateTimeFormat('pt-PT',{timeZone:'Atlantic/Cape_Verde',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(event.created_at))} · ${event.actor} · ${actionLabel}${event.note?` · ${event.note}`:''}`);
   }
  }
  doc.moveDown(1.4).font('Helvetica-Oblique').fontSize(8.5).fillColor('#64748b').text('Este anexo regista a tramitação interna. A aprovação interna não constitui adjudicação, contrato ou autorização de pagamento.');

  const inline=(request.query as Record<string,string|undefined>)?.inline==='1';
  return reply.type('application/pdf').header('Content-Disposition',`${inline?'inline':'attachment'}; filename="${req.code}.pdf"`).send(await finish());
 });
 app.get('/api/procurement/requisitions/:id/delivery-guide.pdf',async(request,reply)=>{
  const actor=requireUser(request),id=idOf(request),req=await visible(pool,actor.id,id);
  const items=(await pool.query('SELECT * FROM procurement_items WHERE requisition_id=$1 ORDER BY position',[id])).rows;
  const events=(await pool.query('SELECT e.*,u.name actor FROM procurement_events e JOIN users u ON u.id=e.actor_id WHERE e.requisition_id=$1 ORDER BY e.id',[id])).rows;
  const deliverEvent=[...events].reverse().find((e:any)=>['in_reception','in_acquisition'].includes(e.from_status)&&e.action==='advance');
  const delivererName=deliverEvent?.actor||actor.name||'';
  const {doc,margin,drawDualSignature,finish}=createLetterheadPdf({
   serviceSubtitle:'Serviços de Gestão Administrativo, Financeiro e Patrimonial',
   margin:54,
  });
  const year=new Date(req.updated_at||req.created_at).toLocaleString('en-CA',{timeZone:'Atlantic/Cape_Verde',year:'numeric'});
  const longDate=formatLongDatePt(new Date().toISOString());
  const num=String(req.id).padStart(2,'0');
  const contentWidth=doc.page.width-margin*2;
  const kindLabel=req.request_type==='goods'?'Material':'Serviços';

  doc.font('Helvetica').fontSize(10.5).fillColor('#0f172a').text('À',margin,doc.y);
  doc.moveDown(0.35).font('Helvetica-Bold').text(req.requester||'Destinatário');
  doc.moveDown(0.25).font('Helvetica').text('Praia');

  doc.moveDown(2.2).font('Helvetica-Bold').fontSize(12).fillColor('#0f172a')
   .text(`Guia de Entrega de ${kindLabel} Nº ${num}/INSP/${year}`,margin,doc.y,{width:contentWidth,align:'center',underline:true});

  doc.moveDown(1.8).font('Helvetica-Bold').fontSize(10.5)
   .text('O Serviço de Gestão Administrativo, Financeiro e Patrimonial do INSP, ',{width:contentWidth,align:'justify',lineGap:4,continued:true})
   .font('Helvetica').text('vem por esta via, proceder a entrega dos seguintes materiais:');

  doc.moveDown(1.0);
  if(items.length>0){
   for(const item of items){
    const qty=String(item.quantity).replace(/\.000$/,'');
    const line=`•  ${qty} ${item.unit} — ${item.description}${item.specifications?` (${item.specifications})`:''};`;
    doc.font('Helvetica').fontSize(10).text(line,{width:contentWidth,indent:14,lineGap:4});
   }
  }else{
   doc.font('Helvetica').fontSize(10).text(`•  Referente a «${req.title}» (${req.code}).`,{width:contentWidth,indent:14});
  }
  if(req.reception_note){
   doc.moveDown(1.0).font('Helvetica-Oblique').fontSize(9.5).fillColor('#475569').text(`Observação da entrega: ${req.reception_note}`,{width:contentWidth}).fillColor('#0f172a');
  }

  doc.moveDown(2.4).font('Helvetica').fontSize(10.5).text(`Instituto Nacional de Saúde Pública na Praia, ${longDate}.`,margin,doc.y,{width:contentWidth,align:'left'});

  drawDualSignature('Entreguei',delivererName,'Recebi',req.requester||'','C/C: Coordenadora dos SGAFP');

  const inline=(request.query as Record<string,string|undefined>)?.inline==='1';
  return reply.type('application/pdf').header('Content-Disposition',`${inline?'inline':'attachment'}; filename="Guia-Entrega-${req.code}.pdf"`).send(await finish());
 });
}
