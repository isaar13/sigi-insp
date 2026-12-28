import type {FastifyInstance,FastifyRequest} from 'fastify';
import {z} from 'zod';
import {pool,transaction,audit,type DB} from '../../../packages/database/index.js';
import {hasModule,type Module} from '../../../packages/shared/index.js';
import {requireUser,requireRoles,fail} from './security.js';

const idOf=(r:FastifyRequest)=>z.coerce.number().int().positive().parse((r.params as {id:string}).id);

const dateRegex=/^\d{4}-\d{2}-\d{2}$/;
const dateString=z.string().regex(dateRegex,'Introduza uma data válida no formato AAAA-MM-DD.');

export const delegationCreateSchema=z.object({
 delegator_user_id:z.number().int().positive(),
 delegate_user_id:z.number().int().positive(),
 scope:z.string().trim().min(1).max(80),
 scope_ref:z.string().trim().max(200).nullable().default(null),
 max_value_cve:z.number().nonnegative().nullable().default(null),
 allow_financial_approval:z.boolean().default(false),
 valid_from:dateString,
 valid_until:dateString.nullable().default(null),
 reason:z.string().trim().max(1000).nullable().default(null),
}).refine(d=>d.valid_until===null||d.valid_until>=d.valid_from,{message:'A data de fim deve ser igual ou posterior à data de início.',path:['valid_until']});

/** SQL para delegações ativas (não revogadas, dentro da vigência). */
export const activeDelegationSql=`revoked_at IS NULL AND valid_from<=CURRENT_DATE AND (valid_until IS NULL OR valid_until>=CURRENT_DATE)`;

/**
 * Devolve a delegação ativa e válida onde delegateUserId é o substituto no scope
 * (e opcionalmente scope_ref), ou null se não existir.
 */
export async function checkDelegationAccess(
 db:DB,
 delegateUserId:number,
 scope:string,
 scopeRef?:string|null,
):Promise<Record<string,unknown>|null>{
 const rows=(await db.query(
  `SELECT * FROM delegations WHERE delegate_user_id=$1 AND scope=$2 AND (scope_ref IS NULL OR $3::text IS NULL OR scope_ref=$3) AND ${activeDelegationSql} ORDER BY created_at DESC LIMIT 1`,
  [delegateUserId,scope,scopeRef??null],
 )).rows;
 return rows[0]??null;
}

export async function delegationRoutes(app:FastifyInstance){
 /** POST /api/delegations — criar delegação */
 app.post('/api/delegations',async request=>{
  const actor=requireUser(request);
  const body=delegationCreateSchema.parse(request.body);
  if(body.delegator_user_id!==actor.id)fail(403,'O titular da delegação deve ser o próprio utilizador autenticado.');
  if(body.delegate_user_id===actor.id)fail(400,'Não pode delegar a si próprio.');

  return transaction(async db=>{
   // Verifica que o titular tem o módulo correspondente ao scope
   const scopeModule=body.scope as Module;
   if(!hasModule(actor,scopeModule))fail(403,`Não tem acesso ao módulo '${body.scope}' e não pode delegar esse âmbito.`);

   // Lock do utilizador titular para serializar verificações
   await db.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[actor.id]);

   // Verifica ciclo: delegate não pode ter delegação ativa no mesmo scope que aponte de volta para actor
   const cycle=(await db.query(
    `SELECT id FROM delegations WHERE delegator_user_id=$1 AND delegate_user_id=$2 AND scope=$3 AND ${activeDelegationSql} LIMIT 1`,
    [body.delegate_user_id,actor.id,body.scope],
   )).rows[0];
   if(cycle)fail(409,`O substituto já tem uma delegação ativa neste âmbito que aponta de volta para si (ciclo A→B→A não permitido).`);

   // Verifica sobreposição: mesmo delegator + delegate + scope + período ativo
   const overlap=(await db.query(
    `SELECT id FROM delegations WHERE delegator_user_id=$1 AND delegate_user_id=$2 AND scope=$3 AND revoked_at IS NULL AND (valid_until IS NULL OR valid_until>=$4) AND valid_from<=$5 LIMIT 1`,
    [actor.id,body.delegate_user_id,body.scope,body.valid_from,body.valid_until??'9999-12-31'],
   )).rows[0];
   if(overlap)fail(409,'Já existe uma delegação ativa para este substituto, âmbito e período. Revogue-a antes de criar uma nova.');

   const result=await db.query(
    `INSERT INTO delegations(delegator_user_id,delegate_user_id,scope,scope_ref,max_value_cve,allow_financial_approval,valid_from,valid_until,reason,created_by)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$1) RETURNING *`,
    [actor.id,body.delegate_user_id,body.scope,body.scope_ref,body.max_value_cve,body.allow_financial_approval,body.valid_from,body.valid_until,body.reason],
   );
   const delegation=result.rows[0];
   await audit(db,actor.id,'delegation.create','delegations',delegation.id,{scope:body.scope,delegate_user_id:body.delegate_user_id,max_value_cve:body.max_value_cve,allow_financial_approval:body.allow_financial_approval,valid_from:body.valid_from,valid_until:body.valid_until});
   return {id:delegation.id,message:'Delegação criada com sucesso.'};
  });
 });

 /** GET /api/delegations — delegações do utilizador (como titular e como substituto) */
 app.get('/api/delegations',async request=>{
  const actor=requireUser(request);
  const [asDelegate,asSubstitute]=await Promise.all([
   pool.query(
    `SELECT d.*,u.name delegator_name,s.name delegate_name FROM delegations d
     JOIN users u ON u.id=d.delegator_user_id
     JOIN users s ON s.id=d.delegate_user_id
     WHERE d.delegator_user_id=$1 ORDER BY d.created_at DESC`,
    [actor.id],
   ),
   pool.query(
    `SELECT d.*,u.name delegator_name,s.name delegate_name FROM delegations d
     JOIN users u ON u.id=d.delegator_user_id
     JOIN users s ON s.id=d.delegate_user_id
     WHERE d.delegate_user_id=$1 ORDER BY d.created_at DESC`,
    [actor.id],
   ),
  ]);
  return {as_delegator:asDelegate.rows,as_delegate:asSubstitute.rows};
 });

 /** DELETE /api/delegations/:id — revogar (titular ou admin) */
 app.delete('/api/delegations/:id',async request=>{
  const actor=requireUser(request);
  const id=idOf(request);
  const revokeSchema=z.object({reason:z.string().trim().max(1000).nullable().default(null)});
  const {reason}=revokeSchema.parse(request.body??{});
  return transaction(async db=>{
   const row=(await db.query('SELECT * FROM delegations WHERE id=$1 FOR UPDATE',[id])).rows[0];
   if(!row)fail(404,'Delegação inexistente.');
   if(row.revoked_at)fail(409,'Esta delegação já foi revogada. O registo mantém-se.');
   if(row.delegator_user_id!==actor.id&&!actor.roles.includes('admin'))fail(403,'Só o titular ou um administrador pode revogar esta delegação.');
   await db.query(
    `UPDATE delegations SET revoked_at=now(),revoked_by=$2,revoked_reason=$3 WHERE id=$1`,
    [id,actor.id,reason],
   );
   await audit(db,actor.id,'delegation.revoke','delegations',id,{revoked_reason:reason});
   return {message:'Delegação revogada. O registo foi preservado.'};
  });
 });

 /** GET /api/delegations/admin — consulta administrativa (só leitura) */
 app.get('/api/delegations/admin',async request=>{
  requireRoles(request,'admin','manager');
  const rows=(await pool.query(
   `SELECT d.*,u.name delegator_name,s.name delegate_name,rb.name revoked_by_name
    FROM delegations d
    JOIN users u ON u.id=d.delegator_user_id
    JOIN users s ON s.id=d.delegate_user_id
    LEFT JOIN users rb ON rb.id=d.revoked_by
    ORDER BY d.created_at DESC LIMIT 1000`,
  )).rows;
  return {delegations:rows};
 });
}
