import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {pool,transaction,audit,type DB} from '../../../packages/database/index.js';
import {hasModule,type CurrentUser} from '../../../packages/shared/index.js';
import {inspOrgans,inspServices,organizationMatchKey,organizationNameKey} from '../../../packages/shared/organization.js';
import {workspaceCodes,workspaceCatalog,institutionalRecordTypes,institutionalUnitSchema,membershipSchema,membershipRevokeSchema,type WorkspaceCode} from '../../../packages/shared/institutional.js';
import {validateAreaMetadata} from '../../../packages/shared/area-schemas.js';
import {liveInstitutionalUnitsSql,institutionalOriginUnits} from './institutional-access.js';
import {stockScope} from './stock-access.js';
import {institutionalReview,privilegeReview} from './institutional-review.js';
import {workspaceOperations} from './institutional-operations.js';
import {requireUser,requireRoles,fail} from './security.js';

// A unidade superior não transmite acesso a outra área operacional.
const scopes=`${liveInstitutionalUnitsSql}, scope AS (
 SELECT w.code,u.id,u.department_id FROM institutional_workspaces w JOIN live u ON u.id=w.unit_id WHERE w.active
 UNION ALL SELECT s.code,u.id,u.department_id FROM scope s JOIN live u ON u.parent_id=s.id WHERE s.code<>'conselho' AND NOT EXISTS(SELECT 1 FROM institutional_workspaces w WHERE w.unit_id=u.id)
)`;
const visible=`EXISTS(SELECT 1 FROM scope s JOIN institutional_memberships m ON m.unit_id=s.id WHERE s.code=w.code AND m.user_id=$1 AND m.revoked_at IS NULL AND m.valid_from<=CURRENT_DATE AND (m.valid_until IS NULL OR m.valid_until>=CURRENT_DATE))`;
export async function institutionalWorkspaces(db:DB,user:CurrentUser){
 const rows=(await db.query(`${scopes} SELECT w.code,w.name,w.unit_id,u.name unit FROM institutional_workspaces w JOIN task_units u ON u.id=w.unit_id WHERE ${visible} ORDER BY w.name`,[user.id])).rows;
 return rows.map(row=>({...row,modules:user.modules}));
}
const idOf=(params:unknown)=>z.coerce.number().int().positive().parse((params as {id:string}).id);
export async function institutionalRoutes(app:FastifyInstance){
 const areaRecordSchema=z.object({
  record_type:z.string().trim().min(2).max(80),
  title:z.string().trim().min(2).max(180),
  description:z.string().trim().max(4000).nullable().default(null),
  status:z.enum(['draft','active','scheduled','completed','archived','cancelled']).default('draft'),
  responsible_id:z.number().int().positive().nullable().default(null),
  unit_id:z.number().int().positive().nullable().default(null),
  start_date:z.string().date().nullable().default(null),
  end_date:z.string().date().nullable().default(null),
  metadata:z.record(z.string(),z.unknown()).default({})
 }).strict().refine(v=>!v.start_date||!v.end_date||v.end_date>=v.start_date,{message:'A data final deve ser igual ou posterior à inicial.',path:['end_date']});
 const expectedVersionSchema=z.object({expected_version:z.number().int().positive().max(2147483647)}).strict();
 const areaRecordUpdateSchema=z.object({
  expected_version:z.number().int().positive().max(2147483647),
  record_type:z.string().trim().min(2).max(80).optional(),
  title:z.string().trim().min(2).max(180).optional(),
  description:z.string().trim().max(4000).nullable().optional(),
  status:z.enum(['draft','active','scheduled','completed','archived','cancelled']).optional(),
  responsible_id:z.number().int().positive().nullable().optional(),
  unit_id:z.number().int().positive().nullable().optional(),
  start_date:z.string().date().nullable().optional(),
  end_date:z.string().date().nullable().optional(),
  metadata:z.record(z.string(),z.unknown()).optional()
 }).strict();
 async function requireArea(request:import('fastify').FastifyRequest,code:WorkspaceCode){
  const actor=requireUser(request);
  const workspace=(await institutionalWorkspaces(pool,actor)).find(w=>w.code===code);
  if(!workspace)fail(404,'Área inexistente ou sem vínculo em vigor.');
  return {actor,workspace};
 }
 app.get('/api/institutional/review',async(request,reply)=>{
  const actor=requireRoles(request,'admin');
  const query=z.object({download:z.enum(['1']).optional()}).strict().parse(request.query);
  const result=await institutionalReview(scopes,actor);
  if(query.download)reply.header('Content-Disposition',`attachment; filename="revisao-institucional-${result.today}.json"`);
  return result;
 });
 app.get('/api/institutional/privilege-review',async(request,reply)=>{
  const actor=requireRoles(request,'admin');
  const query=z.object({download:z.enum(['1']).optional()}).strict().parse(request.query);
  const result=await privilegeReview(actor);
  if(query.download)reply.header('Content-Disposition',`attachment; filename="revisao-permissoes-${result.today}.json"`);
  return result;
 });
 app.get('/api/institutional/my-units',async request=>institutionalOriginUnits(pool,requireUser(request).id));
 app.get('/api/institutional/workspaces',async request=>institutionalWorkspaces(pool,requireUser(request)));
 app.get('/api/institutional/workspaces/:code',async request=>{
  const actor=requireUser(request),code=z.enum(workspaceCodes).parse((request.params as {code:string}).code);
  const workspace=(await institutionalWorkspaces(pool,actor)).find(w=>w.code===code);
  if(!workspace)fail(404,'Área inexistente ou sem vínculo em vigor.');
  const stockAccess=hasModule(actor,'stocks')?await stockScope(pool,actor):null;
  const row=(await pool.query(`${scopes}, stock_tree AS (
   SELECT id,department_id FROM stock_locations WHERE parent_id IS NULL
   UNION ALL SELECT child.id,coalesce(child.department_id,parent.department_id) FROM stock_locations child JOIN stock_tree parent ON child.parent_id=parent.id
  ) SELECT
   (SELECT count(*)::int FROM tasks t JOIN scope s ON s.id=t.unit_id WHERE s.code=$1 AND $3::boolean AND $2 IN(t.created_by,t.assignee_id,t.supervisor_id,t.board_id) AND t.status<>'done') tasks,
   (SELECT count(*)::int FROM procurement_requisitions r WHERE $4::boolean AND r.requester_id=$2 AND (r.origin_unit_id IN(SELECT id FROM scope WHERE code=$1) OR (r.origin_unit_id IS NULL AND r.department_id IN(SELECT department_id FROM scope WHERE code=$1))) AND r.status NOT IN('completed','cancelled','rejected')) requisitions,
   (SELECT count(distinct b.id)::int FROM stock_batches b JOIN stock_tree l ON l.id=b.location_id JOIN scope s ON s.department_id=l.department_id WHERE s.code=$1 AND $5::boolean AND ($6::int[] IS NULL OR b.location_id=ANY($6)) AND b.quantity>0) stocks`,
   [code,actor.id,hasModule(actor,'tasks'),hasModule(actor,'procurement'),hasModule(actor,'stocks'),stockAccess?.locationIds??null])).rows[0];
  const processCount=hasModule(actor,'processes')?(await pool.query(`${scopes} SELECT count(distinct p.id)::int n FROM administrative_processes p JOIN scope s ON s.department_id IS NOT NULL AND (p.department_id=s.department_id OR p.responsible_department_id=s.department_id) WHERE s.code=$1 AND p.status NOT IN('approved','rejected','cancelled','archived') AND (p.owner_id=$2 OR p.registered_by=$2 OR EXISTS(SELECT 1 FROM process_grants g WHERE g.user_id=$2 AND (g.expires_at IS NULL OR g.expires_at>now()) AND (g.type_id IS NULL OR g.type_id=p.type_id) AND (g.department_id IS NULL OR g.department_id=s.department_id)))`,[code,actor.id])).rows[0].n:0;
  const transportCount=hasModule(actor,'transport')?(await pool.query(`${scopes} SELECT count(distinct r.id)::int n FROM requests r JOIN users u ON u.id=r.user_id JOIN scope s ON s.department_id=r.department_id WHERE s.code=$1 AND r.user_id=$2 AND r.status NOT IN('completed','rejected','cancelled')`,[code,actor.id])).rows[0].n:0;
   const recordCount=(await pool.query("SELECT count(*)::int total,count(*) FILTER (WHERE status='active')::int active,count(*) FILTER (WHERE status='scheduled')::int scheduled,count(*) FILTER (WHERE status='completed')::int completed FROM institutional_area_records WHERE workspace_code=$1 AND deleted_at IS NULL",[code])).rows[0];
   const subunits=(await pool.query(`${scopes} SELECT u.id,u.name,u.kind,u.parent_id,
    (SELECT count(*)::int FROM institutional_area_records r WHERE r.workspace_code=$1 AND r.deleted_at IS NULL AND r.unit_id=u.id) record_count
    FROM scope s JOIN task_units u ON u.id=s.id
    WHERE s.code=$1 AND u.id<>$2
    ORDER BY CASE u.kind WHEN 'department' THEN 1 WHEN 'laboratory' THEN 2 ELSE 3 END, u.name`,[code,workspace.unit_id])).rows;
   const counts={tasks:row.tasks,requisitions:row.requisitions,stocks:row.stocks,processes:processCount,transport:transportCount,records:recordCount.total,active_records:recordCount.active,scheduled_records:recordCount.scheduled,completed_records:recordCount.completed};
  return {workspace,counts,planned:workspaceCatalog[code].planned,subunits};
 });
 app.get('/api/institutional/workspaces/:code/operations',async request=>{
  const code=z.enum(workspaceCodes).parse((request.params as {code:string}).code);
  const {actor}=await requireArea(request,code);
  return workspaceOperations(scopes,code,actor);
 });
 const areaRecordFilter=(code:WorkspaceCode,query:{type?:string;status?:string;q?:string;unit_id?:number})=>({
  clause:`WHERE r.workspace_code=$1 AND r.deleted_at IS NULL
    AND ($2::text IS NULL OR r.record_type=$2)
    AND ($3::text IS NULL OR r.status=$3)
    AND ($4::text IS NULL OR r.title ILIKE '%'||$4||'%' OR coalesce(r.description,'') ILIKE '%'||$4||'%')
    AND ($5::int IS NULL OR r.unit_id=$5)`,
  params:[code,query.type||null,query.status||null,query.q||null,query.unit_id??null] as unknown[],
 });
 app.get('/api/institutional/workspaces/:code/records',async request=>{
  const code=z.enum(workspaceCodes).parse((request.params as {code:string}).code);
  await requireArea(request,code);
  const query=z.object({type:z.string().trim().min(1).max(80).optional(),status:z.enum(['draft','active','scheduled','completed','archived','cancelled']).optional(),q:z.string().trim().max(180).optional(),unit_id:z.coerce.number().int().positive().optional(),page:z.coerce.number().int().positive().max(100000).default(1),pageSize:z.coerce.number().int().refine(v=>[12,24,48].includes(v),{message:'Escolha 12, 24 ou 48 registos por página.'}).default(12)}).strict().parse(request.query);
  const filter=areaRecordFilter(code,query);
  const count=(await pool.query(`SELECT count(*)::int total FROM institutional_area_records r ${filter.clause}`,filter.params)).rows[0];
  const total=count.total,pageCount=Math.max(1,Math.ceil(total/query.pageSize)),page=query.page>pageCount?pageCount:query.page;
  const offset=(page-1)*query.pageSize;
  const result=await pool.query(`SELECT r.*,u.name responsible,n.name unit
   FROM institutional_area_records r
   LEFT JOIN users u ON u.id=r.responsible_id
   LEFT JOIN task_units n ON n.id=r.unit_id
   ${filter.clause}
   ORDER BY r.updated_at DESC,r.id DESC
   LIMIT $6 OFFSET $7`,[...filter.params,query.pageSize,offset]);
  return {records:result.rows,total,page,pageSize:query.pageSize,pageCount};
 });
  app.get('/api/institutional/workspaces/:code/records/:id',async request=>{
   const code=z.enum(workspaceCodes).parse((request.params as {code:string}).code);
   await requireArea(request,code);
   z.object({}).strict().parse(request.query);
   const id=z.coerce.number().int().positive().parse((request.params as {id:string}).id);
   const record=(await pool.query(`SELECT r.*,responsible.name responsible,unit.name unit,
    creator.name created_by_name,editor.name updated_by_name
    FROM institutional_area_records r
    LEFT JOIN users responsible ON responsible.id=r.responsible_id
    LEFT JOIN task_units unit ON unit.id=r.unit_id
    LEFT JOIN users creator ON creator.id=r.created_by
    LEFT JOIN users editor ON editor.id=r.updated_by
    WHERE r.id=$1 AND r.workspace_code=$2`,[id,code])).rows[0];
   if(!record)fail(404,'Registo inexistente nesta área.');
   const history=(await pool.query(`SELECT a.id,a.action,u.name actor,a.created_at,a.data
    FROM audit_logs a
    LEFT JOIN users u ON u.id=a.actor_id
    WHERE a.entity='institutional_area_records' AND a.entity_id=$1
    ORDER BY a.id ASC`,[id])).rows;
   return {record,history};
  });
 app.get('/api/institutional/workspaces/:code/records/export',async(request,reply)=>{
  const code=z.enum(workspaceCodes).parse((request.params as {code:string}).code);
  await requireArea(request,code);
  const query=z.object({type:z.string().trim().min(1).max(80).optional(),status:z.enum(['draft','active','scheduled','completed','archived','cancelled']).optional(),q:z.string().trim().max(180).optional(),unit_id:z.coerce.number().int().positive().optional(),format:z.enum(['csv','json']).default('csv'),limit:z.coerce.number().int().positive().max(5000).default(5000)}).strict().parse(request.query);
  const filter=areaRecordFilter(code,query);
  const result=await pool.query(`SELECT r.*,u.name responsible,n.name unit
   FROM institutional_area_records r
   LEFT JOIN users u ON u.id=r.responsible_id
   LEFT JOIN task_units n ON n.id=r.unit_id
   ${filter.clause}
   ORDER BY r.updated_at DESC,r.id DESC
   LIMIT $6`,[...filter.params,query.limit]);
  const total=(await pool.query(`SELECT count(*)::int total FROM institutional_area_records r ${filter.clause}`,filter.params)).rows[0].total;
  if(query.format==='json'){
    const today=(await pool.query('SELECT CURRENT_DATE today')).rows[0].today;
   reply.header('Content-Type','application/json; charset=utf-8');
    reply.header('Content-Disposition',`attachment; filename="registos-${code}-${today}.json"`);
   reply.header('X-Export-Limit',String(query.limit));
   return {area:code,total,returned:result.rows.length,truncated:total>result.rows.length,limit:query.limit,records:result.rows};
  }
  const csvCell=(value:unknown)=>{
   if(value===null||value===undefined)return '';
   let text=typeof value==='object'?JSON.stringify(value):String(value);
   if(/^[=+\-@]/.test(text))text=`'${text}`;
   return `"${text.replaceAll('"','""')}"`;
  };
  const headers=['id','tipo','titulo','descricao','estado','responsavel','unidade','data_inicial','data_final','atualizado_em'];
  const lines=[headers.map(csvCell).join(';'),...result.rows.map(row=>[
   row.id,row.record_type,row.title,row.description,row.status,row.responsible,row.unit,row.start_date,row.end_date,row.updated_at
  ].map(csvCell).join(';'))];
  reply.header('Content-Type','text/csv; charset=utf-8');
  reply.header('Content-Disposition',`attachment; filename="registos-${code}.csv"`);
  reply.header('X-Export-Limit',String(query.limit));
  reply.header('X-Export-Returned',String(result.rows.length));
  reply.header('X-Export-Total',String(total));
  return '\uFEFF'+lines.join('\r\n');
 });
 app.post('/api/institutional/workspaces/:code/records',async request=>{
  const code=z.enum(workspaceCodes).parse((request.params as {code:string}).code);
  const {actor}=await requireArea(request,code);
  const body=areaRecordSchema.parse(request.body);
  if(!institutionalRecordTypes[code].includes(body.record_type))fail(400,'Tipo de registo não configurado para esta área.');
  if(body.responsible_id&&(await pool.query('SELECT id FROM users WHERE id=$1 AND active AND deleted_at IS NULL',[body.responsible_id])).rowCount===0)fail(400,'Escolha uma pessoa responsável ativa.');
  if(body.unit_id&&(await pool.query('SELECT id FROM task_units WHERE id=$1 AND active',[body.unit_id])).rowCount===0)fail(400,'Escolha uma unidade ativa.');
  const validatedMetadata=validateAreaMetadata(code,body.record_type,body.metadata??{});
  const result=await transaction(async db=>{
   const row=(await db.query(`INSERT INTO institutional_area_records
    (workspace_code,record_type,title,description,status,responsible_id,unit_id,start_date,end_date,metadata,created_by,updated_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11) RETURNING *`,
    [code,body.record_type,body.title,body.description,body.status,body.responsible_id,body.unit_id,body.start_date,body.end_date,JSON.stringify(validatedMetadata),actor.id])).rows[0];
   await audit(db,actor.id,'create','institutional_area_records',row.id,{workspace_code:code,record_type:body.record_type,title:body.title,status:body.status});
   return row;
  });
  return {...result,message:'Registo da área criado.'};
 });
 app.patch('/api/institutional/workspaces/:code/records/:id',async request=>{
  const code=z.enum(workspaceCodes).parse((request.params as {code:string}).code);
  const {actor}=await requireArea(request,code);
  const id=z.coerce.number().int().positive().parse((request.params as {id:string}).id);
  const body=areaRecordUpdateSchema.parse(request.body);
  if(body.record_type&&!institutionalRecordTypes[code].includes(body.record_type))fail(400,'Tipo de registo não configurado para esta área.');
  if(body.responsible_id&&(await pool.query('SELECT id FROM users WHERE id=$1 AND active AND deleted_at IS NULL',[body.responsible_id])).rowCount===0)fail(400,'Escolha uma pessoa responsável ativa.');
  if(body.unit_id&&(await pool.query('SELECT id FROM task_units WHERE id=$1 AND active',[body.unit_id])).rowCount===0)fail(400,'Escolha uma unidade ativa.');
  const result=await transaction(async db=>{
   const before=(await db.query('SELECT * FROM institutional_area_records WHERE id=$1 AND workspace_code=$2 FOR UPDATE',[id,code])).rows[0];
   if(!before)fail(404,'Registo inexistente.');
   if(before.deleted_at)fail(409,'Este registo foi arquivado entretanto. Recarregue os registos da área.');
   if(before.version!==body.expected_version)fail(409,'Este registo foi alterado entretanto. Recarregue a versão atual antes de continuar.');
   const next={record_type:body.record_type??before.record_type,title:body.title??before.title,description:body.description===undefined?before.description:body.description,status:body.status??before.status,responsible_id:body.responsible_id===undefined?before.responsible_id:body.responsible_id,unit_id:body.unit_id===undefined?before.unit_id:body.unit_id,start_date:body.start_date===undefined?before.start_date:body.start_date,end_date:body.end_date===undefined?before.end_date:body.end_date,metadata:body.metadata===undefined?before.metadata:body.metadata};
   if(next.end_date&&next.start_date&&next.end_date<next.start_date)fail(400,'A data final deve ser igual ou posterior à inicial.');
   const validatedMeta=validateAreaMetadata(code,next.record_type,next.metadata??{});
   const after=(await db.query(`UPDATE institutional_area_records SET record_type=$1,title=$2,description=$3,status=$4,responsible_id=$5,unit_id=$6,start_date=$7,end_date=$8,metadata=$9,updated_by=$10,updated_at=now(),version=version+1 WHERE id=$11 RETURNING *`,
    [next.record_type,next.title,next.description,next.status,next.responsible_id,next.unit_id,next.start_date,next.end_date,JSON.stringify(validatedMeta),actor.id,id])).rows[0];
   await audit(db,actor.id,'update','institutional_area_records',id,{before,after});
   return after;
  });
  return {...result,message:'Registo da área atualizado.'};
 });
 app.delete('/api/institutional/workspaces/:code/records/:id',async request=>{
  const code=z.enum(workspaceCodes).parse((request.params as {code:string}).code);
  const {actor}=await requireArea(request,code);
  const id=z.coerce.number().int().positive().parse((request.params as {id:string}).id);
  const body=expectedVersionSchema.parse(request.body);
  await transaction(async db=>{
   const before=(await db.query('SELECT * FROM institutional_area_records WHERE id=$1 AND workspace_code=$2 FOR UPDATE',[id,code])).rows[0];
   if(!before)fail(404,'Registo inexistente.');
   if(before.deleted_at)fail(409,'Este registo foi arquivado entretanto. Recarregue os registos da área.');
   if(before.version!==body.expected_version)fail(409,'Este registo foi alterado entretanto. Recarregue a versão atual antes de continuar.');
   const after=(await db.query('UPDATE institutional_area_records SET deleted_at=now(),updated_by=$1,updated_at=now(),version=version+1 WHERE id=$2 RETURNING *',[actor.id,id])).rows[0];
   await audit(db,actor.id,'archive','institutional_area_records',id,{before,after});
  });
  return {message:'Registo arquivado.'};
 });
 app.get('/api/institutional/configuration',async request=>{
  requireRoles(request,'admin');
  const [units,workspaces,memberships]=await Promise.all([
   pool.query('SELECT * FROM task_units ORDER BY name'),pool.query('SELECT * FROM institutional_workspaces ORDER BY name'),
   pool.query(`SELECT m.*,u.name person,n.name unit FROM institutional_memberships m JOIN users u ON u.id=m.user_id JOIN task_units n ON n.id=m.unit_id ORDER BY m.id DESC`)
  ]);
  return {units:units.rows,workspaces:workspaces.rows,memberships:memberships.rows};
 });
 app.post('/api/institutional/initialize',async request=>{
  const actor=requireRoles(request,'admin');
  await transaction(async db=>{
   await db.query('SELECT pg_advisory_xact_lock(8102028)');
   const units=(await db.query('SELECT * FROM task_units')).rows;
   const existingWorkspaces=new Set((await db.query('SELECT code FROM institutional_workspaces')).rows.map(r=>r.code as WorkspaceCode));
   if(existingWorkspaces.size===workspaceCodes.length)return;
   const ensure=async(name:string,kind:string,parent:number|null)=>{
    let matches=units.filter(u=>organizationNameKey(u.name)===organizationNameKey(name));
    if(!matches.length)matches=units.filter(u=>organizationMatchKey(u.name)===organizationMatchKey(name));
    if(matches.length>1)fail(409,`Designação duplicada: ${name}. Reveja o cadastro.`);
    let unit=matches[0];
    if(unit){
     if(unit.parent_id!==null&&unit.parent_id!==parent)fail(409,`Hierarquia divergente: ${name}. Reveja o cadastro antes de preparar as áreas.`);
     // Não reparentear unidades existentes: pode ampliar âmbitos de chefias de Tarefas.
     await db.query('UPDATE task_units SET kind=$2 WHERE id=$1',[unit.id,kind]);
     await audit(db,actor.id,'classify','institutional_units',unit.id,{kind});
    }else{
     unit=(await db.query('INSERT INTO task_units(name,kind,parent_id) VALUES($1,$2,$3) RETURNING *',[name,kind,parent])).rows[0];units.push(unit);
     await audit(db,actor.id,'create','institutional_units',unit.id,{name,kind,parent_id:parent});
    }
    return unit.id as number;
   };
   const board=await ensure('Conselho Diretivo','board',null);
   const map:Record<WorkspaceCode,number>={
    conselho:board,consultivo:0,cientifico:0,fiscal:0,secretariado:0,
    cooperacao:0,investigacao:0,promocao:0,vigilancia:0,observatorio:0,laboratorios:0,saf:0,
   };
   for(const organ of inspOrgans){
    if(organ.code==='conselho')continue;
    map[organ.code]=await ensure(organ.name,organ.kind,board);
   }
   const serviceMap:[WorkspaceCode,string,'service'|'office'][]=[
    ['saf','SAF','service'],
    ['investigacao','SICIF','service'],
    ['promocao','SPSCR','service'],
    ['vigilancia','SVS','service'],
    ['laboratorios','SLSP','service'],
    ['cooperacao','GCDI','office'],
    ['secretariado','Secretariado','office'],
   ];
   for(const [code,service,kind] of serviceMap){
    const source=inspServices.find(s=>s.code===service)!;
    map[code]=await ensure(source.name,kind,board);
    for(const child of source.children){
     if(code==='vigilancia'&&organizationNameKey(child)===organizationNameKey('Observatório Nacional de Saúde')){
      map.observatorio=await ensure(child,'other',map.vigilancia);
     }else{
      const childKind=code==='laboratorios'?'laboratory':child.startsWith('Departamento')?'department':'other';
      await ensure(child,childKind,map[code]);
     }
    }
   }
   if(!map.observatorio)map.observatorio=await ensure('Observatório Nacional de Saúde','other',map.vigilancia);
   for(const code of workspaceCodes){
    if(!existingWorkspaces.has(code)){
     await db.query('INSERT INTO institutional_workspaces(code,name,unit_id) VALUES($1,$2,$3) ON CONFLICT(code) DO NOTHING',[code,workspaceCatalog[code].name,map[code]]);
    }
   }
   await audit(db,actor.id,'initialize','institutional_workspaces',null,{codes:workspaceCodes});
  });return {message:'Todas as áreas do organograma e respetivas subunidades foram preparadas. Atribua vínculos explícitos; as permissões dos módulos são preservadas.'};
 });
 for(const method of ['post','patch'] as const)app[method](method==='post'?'/api/institutional/units':'/api/institutional/units/:id',async request=>{
  const actor=requireRoles(request,'admin'),body=institutionalUnitSchema.parse(request.body),id=method==='patch'?idOf(request.params):null;
  await transaction(async db=>{
   await db.query('SELECT pg_advisory_xact_lock(8102028)');
   const units=(await db.query('SELECT * FROM task_units')).rows;
   if(id&&!units.some(u=>u.id===id))fail(404,'Unidade inexistente.');
   let parent=body.parent_id;const seen=new Set<number>();
   while(parent!==null){if(parent===id||seen.has(parent))fail(400,'A hierarquia não pode conter ciclos.');seen.add(parent);const unit=units.find(u=>u.id===parent);if(!unit||!unit.active)fail(400,'Escolha uma unidade superior ativa.');parent=unit.parent_id;}
   if(id&&!body.active&&(await db.query("SELECT 1 FROM tasks WHERE unit_id=$1 AND status<>'done' UNION ALL SELECT 1 FROM task_units WHERE parent_id=$1 AND active LIMIT 1",[id])).rowCount)fail(409,'Resolva as tarefas e subunidades ativas antes de desativar.');
   const values=[body.name,body.kind,body.parent_id,body.department_id,body.active,body.valid_from,body.valid_until];
   const result=id?await db.query('UPDATE task_units SET name=$1,kind=$2,parent_id=$3,department_id=$4,active=$5,valid_from=$6,valid_until=$7 WHERE id=$8 RETURNING id',[...values,id]):await db.query('INSERT INTO task_units(name,kind,parent_id,department_id,active,valid_from,valid_until) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',values);
   await audit(db,actor.id,id?'update':'create','institutional_units',result.rows[0].id,body);
  });return {message:'Unidade guardada.'};
 });
 app.post('/api/institutional/memberships',async request=>{
  const actor=requireRoles(request,'admin'),body=membershipSchema.parse(request.body);
  await transaction(async db=>{
   if(!(await db.query('SELECT id FROM users WHERE id=$1 AND active AND deleted_at IS NULL FOR UPDATE',[body.user_id])).rowCount)fail(400,'Escolha uma conta ativa.');
   if(!(await db.query('SELECT id FROM task_units WHERE id=$1 AND active',[body.unit_id])).rowCount)fail(400,'Escolha uma unidade ativa.');
   const result=await db.query('INSERT INTO institutional_memberships(user_id,unit_id,responsibility,valid_from,valid_until,created_by,justification) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',[body.user_id,body.unit_id,body.responsibility,body.valid_from,body.valid_until,actor.id,body.justification]);
   await audit(db,actor.id,'grant','institutional_memberships',result.rows[0].id,body);
  });return {message:'Vínculo registado. Não concede competências de aprovação nos módulos.'};
 });
 app.post('/api/institutional/memberships/:id/revoke',async request=>{
  const actor=requireRoles(request,'admin'),id=idOf(request.params),body=membershipRevokeSchema.parse(request.body);
  await transaction(async db=>{
   await db.query('SELECT pg_advisory_xact_lock(8102028)');
   const before=(await db.query('SELECT * FROM institutional_memberships WHERE id=$1 FOR UPDATE',[id])).rows[0];
   if(!before)fail(404,'Vínculo inexistente.');
   if(before.revoked_at)fail(409,'Vínculo já revogado.');
   const after=(await db.query('UPDATE institutional_memberships SET revoked_at=now(),revoked_by=$1,revocation_reason=$2 WHERE id=$3 RETURNING *',[actor.id,body.reason,id])).rows[0];
   await audit(db,actor.id,'revoke','institutional_memberships',id,{before,after});
  });
  return {message:'Vínculo revogado. O histórico foi preservado.'};
 });
}
