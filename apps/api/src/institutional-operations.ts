import {pool} from '../../../packages/database/index.js';
import {hasModule,type CurrentUser} from '../../../packages/shared/index.js';
import type {WorkspaceCode} from '../../../packages/shared/institutional.js';
import type {ProcessRole} from '../../../packages/shared/processes.js';
import type {ProcurementRole} from '../../../packages/shared/procurement.js';
import {stockScope} from './stock-access.js';
import {canManage} from './security.js';

const activeProcGrantSql=`g.revoked_at IS NULL AND (g.valid_from IS NULL OR g.valid_from<=CURRENT_DATE) AND (g.valid_until IS NULL OR g.valid_until>=CURRENT_DATE)`;

function canActProcurement(
 userId:number,
 grants:{role:ProcurementRole;department_id:number|null}[],
 req:{requester_id:number;department_id:number|null;status:string;return_status:string|null;workflow_snapshot:{status:string;role:ProcurementRole}[]},
){
 if(req.requester_id===userId||['draft','returned','completed','rejected','cancelled'].includes(req.status))return false;
 const current=req.status==='returned'?req.return_status:req.status;
 const stage=(req.workflow_snapshot||[]).find(step=>step.status===current);
 if(!stage)return false;
 return grants.some(g=>g.role===stage.role&&(g.department_id===null||g.department_id===req.department_id));
}

function evaluateProcessAccess(
 p:any,
 userId:number,
 gs:{role:ProcessRole;type_id:number|null;department_id:number|null}[],
){
 const scoped=(role:ProcessRole,dept?:number|null)=>gs.some(g=>g.role===role&&(g.type_id===null||g.type_id===p.type_id)&&(g.department_id===null||g.department_id===(dept??p.responsible_department_id??p.department_id)));
 const has=(role:ProcessRole)=>scoped(role)||scoped(role,p.department_id);
 const own=p.owner_id===userId;
 const clinical=scoped('medical');
 const medical=p.confidentiality==='medical';
 const operationalRoles:ProcessRole[]=['protocol','manager','service_director','process_staff','hr','hr_director','medical','authority','auditor'];
 const canRead=own||p.registered_by===userId||(p.status!=='draft'&&operationalRoles.some(has));
 const step=p.workflow_snapshot?.[p.step];
 const canAct=Boolean(!own&&!['approved','rejected','cancelled','archived','draft','returned','clarification'].includes(p.status)&&step&&scoped(step.role,step.department_id??p.responsible_department_id??p.department_id));
 const canPrivate=canRead&&(!medical||own||clinical);
 return {canRead,canAct,canPrivate};
}

export async function workspaceOperations(scopesSql:string,code:WorkspaceCode,actor:CurrentUser){
 const isSaf=code==='saf';

 // 1) Requisições (DGAFP no SAF ou originadas/autorizadas nesta área)
 const procurement=await (async()=>{
  if(!hasModule(actor,'procurement'))return {enabled:false,open_count:0,action_count:0,items:[]};
  const myGrants=(await pool.query(`SELECT g.role,g.department_id FROM procurement_grants g WHERE g.user_id=$1 AND ${activeProcGrantSql}`,[actor.id])).rows as {role:ProcurementRole;department_id:number|null}[];
  const areaClause=isSaf?'':'AND (r.origin_unit_id IN (SELECT id FROM scope WHERE code=$2) OR (r.origin_unit_id IS NULL AND r.department_id IN (SELECT department_id FROM scope WHERE code=$2)))';
  const rows=(await pool.query(`${scopesSql} SELECT r.id,'REQ-'||to_char(r.created_at AT TIME ZONE 'Atlantic/Cape_Verde','YYYY')||'-'||lpad(r.id::text,greatest(6,length(r.id::text)),'0') code,
    r.title,r.status,r.return_status,r.priority,r.estimated_value,r.requester_id,r.department_id,r.workflow_snapshot,u.name requester,d.name department
    FROM procurement_requisitions r JOIN users u ON u.id=r.requester_id LEFT JOIN departments d ON d.id=r.department_id
    WHERE r.status NOT IN ('completed','rejected','cancelled')
     AND (r.requester_id=$1 OR (r.status<>'draft' AND EXISTS(
      SELECT 1 FROM procurement_grants g WHERE g.user_id=$1 AND ${activeProcGrantSql}
       AND (g.department_id IS NULL OR g.department_id=r.department_id)
       AND EXISTS(SELECT 1 FROM jsonb_array_elements(r.workflow_snapshot) s WHERE s->>'role'=g.role)
     )))
     ${areaClause}
    ORDER BY r.updated_at DESC,r.id DESC LIMIT 40`,isSaf?[actor.id]:[actor.id,code])).rows;
  const enriched=rows.map(r=>({
   id:r.id,code:r.code,title:r.title,status:r.status,priority:r.priority,
   estimated_value:r.estimated_value,requester:r.requester,department:r.department,
   can_act:canActProcurement(actor.id,myGrants,r),
  }));
  return {
   enabled:true,
   open_count:enriched.length,
   action_count:enriched.filter(i=>i.can_act).length,
   items:enriched.sort((a,b)=>Number(b.can_act)-Number(a.can_act)).slice(0,8),
  };
 })();

 // 2) Stocks (alertas de mínimo e validades nos próximos 60 dias dentro do stockScope)
 const stocks=await (async()=>{
  if(!hasModule(actor,'stocks'))return {enabled:false,restricted:false,low_stock_count:0,expiring_count:0,low_items:[],expiring_batches:[]};
  const scope=await stockScope(pool,actor);
  const scopeCode=isSaf?null:code;
  const lowRows=(await pool.query(`${scopesSql} SELECT i.id,i.code,i.name,i.unit,i.minimum,
    coalesce(sum(b.quantity) FILTER(WHERE b.expiry IS NULL OR b.expiry>=CURRENT_DATE),0) usable_quantity
    FROM stock_items i
    LEFT JOIN stock_batches b ON b.item_id=i.id AND ($1::int[] IS NULL OR b.location_id=ANY($1))
    LEFT JOIN stock_locations l ON l.id=b.location_id
    WHERE i.active AND i.minimum>0
     AND ($2::text IS NULL OR l.department_id IN (SELECT department_id FROM scope WHERE code=$2 AND department_id IS NOT NULL))
    GROUP BY i.id
    HAVING coalesce(sum(b.quantity) FILTER(WHERE b.expiry IS NULL OR b.expiry>=CURRENT_DATE),0)<=i.minimum
     AND (NOT $3::boolean OR count(b.id)>0)
    ORDER BY (coalesce(sum(b.quantity) FILTER(WHERE b.expiry IS NULL OR b.expiry>=CURRENT_DATE),0)-i.minimum) ASC,i.name
    LIMIT 50`,[scope.locationIds,scopeCode,scope.restricted])).rows;
  const expRows=(await pool.query(`${scopesSql} SELECT b.id,i.code,i.name,i.unit,b.lot_number,b.expiry,b.quantity,l.name location
    FROM stock_batches b JOIN stock_items i ON i.id=b.item_id JOIN stock_locations l ON l.id=b.location_id
    WHERE b.quantity>0 AND b.expiry IS NOT NULL AND b.expiry<=(CURRENT_DATE+interval '60 days')::date
     AND ($1::int[] IS NULL OR b.location_id=ANY($1))
     AND ($2::text IS NULL OR l.department_id IN (SELECT department_id FROM scope WHERE code=$2 AND department_id IS NOT NULL))
    ORDER BY b.expiry ASC,i.name LIMIT 50`,[scope.locationIds,scopeCode])).rows;
  return {
   enabled:true,
   restricted:scope.restricted,
   low_stock_count:lowRows.length,
   expiring_count:expRows.length,
   low_items:lowRows.slice(0,6),
   expiring_batches:expRows.slice(0,6),
  };
 })();

 // 3) Transportes (DGAFP/gestores veem pedidos pendentes/ativos; restantes utilizadores veem apenas os seus)
 const transport=await (async()=>{
  if(!hasModule(actor,'transport'))return {enabled:false,can_manage:false,pending_count:0,active_count:0,items:[]};
  const manager=canManage(actor);
  const deptClause=isSaf?'':'AND r.department_id IN (SELECT department_id FROM scope WHERE code=$3 AND department_id IS NOT NULL)';
  const rows=(await pool.query(`${scopesSql} SELECT r.id,r.destination,r.status,r.start,r."end",u.name requester,d.name department
    FROM requests r JOIN users u ON u.id=r.user_id LEFT JOIN departments d ON d.id=r.department_id
    WHERE r.status IN ('pending','approved','in_progress') AND ($1::boolean OR r.user_id=$2) ${deptClause}
    ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END,r.start ASC LIMIT 20`,
   isSaf?[manager,actor.id]:[manager,actor.id,code])).rows;
  return {
   enabled:true,
   can_manage:manager,
   pending_count:rows.filter(r=>r.status==='pending').length,
   active_count:rows.filter(r=>r.status!=='pending').length,
   items:rows.slice(0,6),
  };
 })();

 // 4) Processos e RH (DGRH no SAF ou processos autorizados na área, com máscara estrita de confidencialidade)
 const processes=await (async()=>{
  if(!hasModule(actor,'processes'))return {enabled:false,open_count:0,hr_count:0,action_count:0,items:[]};
  const gs=(await pool.query('SELECT * FROM process_grants WHERE user_id=$1 AND (expires_at IS NULL OR expires_at>now())',[actor.id])).rows as {role:ProcessRole;type_id:number|null;department_id:number|null}[];
  const areaClause=isSaf?'':'AND (p.department_id IN (SELECT department_id FROM scope WHERE code=$1 AND department_id IS NOT NULL) OR p.responsible_department_id IN (SELECT department_id FROM scope WHERE code=$1 AND department_id IS NOT NULL))';
  const rows=(await pool.query(`${scopesSql} SELECT p.id,'PRO-'||to_char(p.created_at AT TIME ZONE 'Atlantic/Cape_Verde','YYYY')||'-'||lpad(p.id::text,greatest(6,length(p.id::text)),'0') code,
    p.subject,p.status,p.confidentiality,p.type_id,p.owner_id,p.registered_by,p.department_id,p.responsible_department_id,p.step,p.workflow_snapshot,p.start_date,p.end_date,
    t.name type,t."group",u.name owner,d.name department
    FROM administrative_processes p JOIN process_types t ON t.id=p.type_id JOIN users u ON u.id=p.owner_id LEFT JOIN departments d ON d.id=p.department_id
    WHERE p.status NOT IN ('approved','rejected','cancelled','archived') ${areaClause}
    ORDER BY p.created_at DESC,p.id DESC LIMIT 60`,isSaf?[]:[code])).rows;
  const visible=rows.flatMap(p=>{
   const access=evaluateProcessAccess(p,actor.id,gs);
   if(!access.canRead)return [];
   return [{
    id:p.id,
    code:p.code,
    subject:access.canPrivate?p.subject:'Processo pessoal / comunicação reservada',
    type:p.type,
    group:p.group,
    status:p.status,
    owner:access.canPrivate?p.owner:p.owner,
    department:p.department,
    start_date:p.start_date,
    end_date:p.end_date,
    can_act:access.canAct,
   }];
  });
  const hrItems=visible.filter(p=>p.group==='leave'||p.group==='absence');
  return {
   enabled:true,
   open_count:visible.length,
   hr_count:hrItems.length,
   action_count:visible.filter(p=>p.can_act).length,
   items:visible.sort((a,b)=>Number(b.can_act)-Number(a.can_act)).slice(0,8),
   hr_items:hrItems.sort((a,b)=>Number(b.can_act)-Number(a.can_act)).slice(0,8),
  };
 })();

 // 5) Tarefas em curso na área em que o utilizador participa
 const tasks=await (async()=>{
  if(!hasModule(actor,'tasks'))return {enabled:false,open_count:0,overdue_count:0,items:[]};
  const rows=(await pool.query(`${scopesSql} SELECT t.id,'T-'||lpad(t.id::text,greatest(6,length(t.id::text)),'0') code,t.title,t.status,t.priority,t.due_date,u.name unit_name
    FROM tasks t JOIN scope s ON s.id=t.unit_id JOIN task_units u ON u.id=t.unit_id
    WHERE s.code=$1 AND t.status<>'done' AND $2 IN (t.created_by,t.assignee_id,t.supervisor_id,t.board_id)
    ORDER BY t.due_date ASC,t.id DESC LIMIT 20`,[code,actor.id])).rows;
  const today=(await pool.query('SELECT CURRENT_DATE::text today')).rows[0].today as string;
  return {
   enabled:true,
   open_count:rows.length,
   overdue_count:rows.filter(r=>String(r.due_date).slice(0,10)<today).length,
   items:rows.slice(0,6),
  };
 })();

 return {
  code,
  procurement,
  stocks,
  transport,
  processes,
  tasks,
 };
}
