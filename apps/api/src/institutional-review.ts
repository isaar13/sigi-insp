import {transaction} from '../../../packages/database/index.js';
import {organizationNameKey} from '../../../packages/shared/organization.js';
import {hasModule,type CurrentUser} from '../../../packages/shared/index.js';
import {workspaceCodes,workspaceCatalog,type InstitutionalReview,type InstitutionalReviewMembership,type InstitutionalReviewUnit,type PrivilegeReview} from '../../../packages/shared/institutional.js';

/** Usa o mesmo CTE de unidades e áreas da autorização; não deduz competências. */
export async function institutionalReview(scopes:string,actor:CurrentUser):Promise<InstitutionalReview>{
 return transaction(async db=>{
  await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
  await db.query("SET LOCAL statement_timeout='10s'");
  const clock=(await db.query('SELECT CURRENT_DATE today,now() generated_at')).rows[0];
  const units=(await db.query<InstitutionalReviewUnit>(`${scopes}
   SELECT u.id,u.name,u.parent_id,p.name parent_name,u.department_id,d.name department,u.active,
    EXISTS(SELECT 1 FROM live l WHERE l.id=u.id) effective,
    ARRAY(SELECT s.code FROM scope s WHERE s.id=u.id ORDER BY s.code) area_codes,
    CASE WHEN $1::boolean THEN coalesce(g.n,0)::int ELSE NULL END task_grants,
    CASE WHEN $1::boolean THEN coalesce(t.n,0)::int ELSE NULL END open_tasks
   FROM task_units u LEFT JOIN task_units p ON p.id=u.parent_id LEFT JOIN departments d ON d.id=u.department_id
   LEFT JOIN (SELECT unit_id,count(*) n FROM task_grants GROUP BY unit_id) g ON g.unit_id=u.id
   LEFT JOIN (SELECT unit_id,count(*) n FROM tasks WHERE status<>'done' AND $1::boolean
    AND $2 IN(created_by,assignee_id,supervisor_id,board_id) GROUP BY unit_id) t ON t.unit_id=u.id
   ORDER BY u.name,u.id`,[hasModule(actor,'tasks'),actor.id])).rows;
  const memberships=(await db.query<InstitutionalReviewMembership>(`${scopes}
   SELECT m.id,m.user_id,u.name person,m.unit_id,n.name unit,m.responsibility,m.valid_from,m.valid_until,
    CASE WHEN m.revoked_at IS NOT NULL THEN 'revoked'
     WHEN m.valid_until<CURRENT_DATE THEN 'expired' WHEN m.valid_from>CURRENT_DATE THEN 'scheduled'
     WHEN NOT u.active OR u.deleted_at IS NOT NULL OR l.id IS NULL THEN 'unavailable' ELSE 'active' END state,
    CASE WHEN m.revoked_at IS NOT NULL THEN coalesce(m.revocation_reason,'Vínculo revogado.')
     WHEN m.valid_until<CURRENT_DATE THEN 'A vigência terminou.' WHEN m.valid_from>CURRENT_DATE THEN 'A vigência ainda não começou.'
     WHEN NOT u.active OR u.deleted_at IS NOT NULL THEN 'A conta está inativa ou eliminada.'
     WHEN l.id IS NULL THEN 'A unidade ou uma unidade superior está inativa ou fora de vigência.' ELSE 'Conta, vínculo e cadeia de unidades vigentes.' END reason,
    ARRAY(SELECT s.code FROM scope s WHERE s.id=m.unit_id ORDER BY s.code) area_codes
   FROM institutional_memberships m JOIN users u ON u.id=m.user_id JOIN task_units n ON n.id=m.unit_id
   LEFT JOIN live l ON l.id=n.id ORDER BY u.name,n.name,m.id`)).rows;
  const workspaces=(await db.query('SELECT code,unit_id,active FROM institutional_workspaces')).rows;
  const areas:InstitutionalReview['areas']=workspaceCodes.map(code=>{
   const w=workspaces.find(row=>row.code===code),unit=units.find(row=>row.id===w?.unit_id);
   return {code,name:workspaceCatalog[code].name,unit_id:w?.unit_id??null,
    status:!w?'missing':!w.active?'inactive':!unit?.effective?'unavailable':'ready',
    members:new Set(memberships.filter(m=>m.state==='active'&&m.area_codes.includes(code)).map(m=>m.user_id)).size};
  });
  const findings:InstitutionalReview['findings']=[];
  for(const area of areas){
   if(area.status==='missing')findings.push({code:'area_missing',subject:area.name,detail:'Área ainda não preparada no cadastro.',unit_id:null});
   else if(area.status!=='ready')findings.push({code:'area_unavailable',subject:area.name,detail:'Área inativa ou com unidade/cadeia superior indisponível.',unit_id:area.unit_id});
   else if(!area.members)findings.push({code:'area_without_members',subject:area.name,detail:'Sem contas com vínculo vigente que permita abrir esta área.',unit_id:area.unit_id});
  }
  const names=new Map<string,InstitutionalReviewUnit[]>();
  for(const unit of units){
   const key=organizationNameKey(unit.name);names.set(key,[...(names.get(key)||[]),unit]);
   if(unit.active&&!unit.effective)findings.push({code:'unit_unavailable',subject:unit.name,detail:'Unidade marcada ativa, mas fora de vigência ou com cadeia superior indisponível.',unit_id:unit.id});
   if(unit.effective&&!unit.department_id)findings.push({code:'unit_without_department',subject:unit.name,detail:'Sem departamento de compatibilidade; não pode ser origem explícita de uma requisição.',unit_id:unit.id});
   if(unit.effective&&!unit.area_codes.length)findings.push({code:'unit_outside_area',subject:unit.name,detail:'Não pertence ao âmbito de nenhuma área ativa. Rever o enquadramento antes de mudar a hierarquia.',unit_id:unit.id});
  }
  for(const group of names.values())if(group.length>1)for(const unit of group)findings.push({code:'duplicate_name',subject:unit.name,detail:'Designação repetida no cadastro; confirmar a hierarquia para distinguir as unidades.',unit_id:unit.id});
  return {generated_at:clock.generated_at.toISOString(),today:clock.today,areas,units,memberships,findings};
 });
}

export async function privilegeReview(actor:CurrentUser):Promise<PrivilegeReview>{
  return transaction(async db=>{
   await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
   await db.query("SET LOCAL statement_timeout='10s'");
   const clock=(await db.query('SELECT CURRENT_DATE today,now() generated_at')).rows[0];
   const rows=(await db.query(`SELECT u.id user_id,u.name,u.email,u.active,u.modules,u.stock_role,u.integration_role,
    coalesce((SELECT array_agg(r.role ORDER BY r.role) FROM user_roles r WHERE r.user_id=u.id),'{}') roles,
    coalesce((SELECT array_agg(DISTINCT g.role ORDER BY g.role) FROM task_grants g WHERE g.user_id=u.id),'{}') task_grants,
    coalesce((SELECT array_agg(DISTINCT g.role ORDER BY g.role) FROM procurement_grants g WHERE g.user_id=u.id AND g.revoked_at IS NULL AND (g.valid_from IS NULL OR g.valid_from<=CURRENT_DATE) AND (g.valid_until IS NULL OR g.valid_until>=CURRENT_DATE)),'{}') procurement_grants,
    coalesce((SELECT array_agg(DISTINCT g.role ORDER BY g.role) FROM process_grants g WHERE g.user_id=u.id AND (g.expires_at IS NULL OR g.expires_at>now())),'{}') process_grants,
    (SELECT count(*)::int FROM institutional_memberships m JOIN task_units n ON n.id=m.unit_id WHERE m.user_id=u.id AND m.revoked_at IS NULL AND m.valid_from<=CURRENT_DATE AND (m.valid_until IS NULL OR m.valid_until>=CURRENT_DATE)) institutional_memberships
    FROM users u WHERE u.deleted_at IS NULL ORDER BY u.name,u.id`)).rows;
   const accounts=rows.map(row=>{
    const risks:string[]=[];
    if(row.roles.includes('admin'))risks.push('Administrador técnico com amplos poderes de configuração.');
    if(row.task_grants.includes('board'))risks.push('Perfil Conselho Diretivo em Tarefas.');
    if(row.stock_role==='manager')risks.push('Gestor de Stocks.');
    if(row.integration_role==='it_admin')risks.push('Administrador técnico das integrações.');
    if(row.procurement_grants.some((g:string)=>['authorizer','finance','administrative','procurement'].some(role=>g.startsWith(role+':')||g===role)))risks.push('Função sensível ou de tramitação em Requisições.');
    if(row.process_grants.some((g:string)=>g.startsWith('authority:')||g.startsWith('medical:')||g.startsWith('auditor:')))risks.push('Função sensível em Processos/documentação.');
    if(row.roles.includes('admin')&&row.institutional_memberships===0)risks.push('Administrador sem vínculo institucional vigente.');
    return {user_id:row.user_id,name:row.name,email:row.email,active:row.active,roles:row.roles,modules:row.modules,stock_role:row.stock_role,integration_role:row.integration_role,institutional_memberships:row.institutional_memberships,task_grants:row.task_grants,procurement_grants:row.procurement_grants,process_grants:row.process_grants,risks};
   });
   const summary={
    admins:accounts.filter(a=>a.roles.includes('admin')&&a.active).length,
    board:accounts.filter(a=>a.task_grants.includes('board')&&a.active).length,
    stock_managers:accounts.filter(a=>a.stock_role==='manager'&&a.active).length,
    integration_admins:accounts.filter(a=>a.integration_role==='it_admin'&&a.active).length,
    privileged_procurement:accounts.filter(a=>a.active&&a.procurement_grants.length).length,
    privileged_process:accounts.filter(a=>a.active&&a.process_grants.length).length
   };
   const recommendations=[];
   if(summary.admins>1)recommendations.push({code:'dual_admin_review',subject:'Administradores técnicos',detail:'Confirmar titularidade, substituição e menor privilégio dos administradores ativos.'});
   if(accounts.some(a=>a.active&&a.roles.includes('admin')&&a.institutional_memberships===0))recommendations.push({code:'admin_no_membership',subject:'Administrador sem vínculo institucional',detail:'Não presumir competência institucional pelo perfil administrativo; confirmar se deve manter apenas administração técnica.'});
   if(summary.board)recommendations.push({code:'board_scope_review',subject:'Perfis Conselho Diretivo em Tarefas',detail:'Rever o âmbito, participação e exportações antes de ampliar ou remover o perfil board.'});
   if(summary.privileged_procurement||summary.privileged_process)recommendations.push({code:'segregation_review',subject:'Funções sensíveis acumuladas',detail:'Comparar utilizador, função, unidade e vigência; confirmar incompatibilidades e delegações com os responsáveis.'});
   return {generated_at:clock.generated_at.toISOString(),today:clock.today,accounts,summary,recommendations};
  });
}
