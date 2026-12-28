/**
 * Rotas de auditoria com filtragem por entidade, módulo e actor. SP-11.05/11.06.
 *
 * GET /api/audit?entity=&module=&actor=&limit=&offset=
 * GET /api/audit/sensitive — acessos a recursos sensíveis (documentos, exportações, registos confidenciais)
 *
 * Acesso: admin ou manager. Eventos funcionais (processos médicos, etc.) só acessíveis com role 'admin'.
 * SP-11.05: auditoria técnica (contas, config) ≠ controlo funcional (processos, documentos).
 */
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {pool,audit as auditLog} from '../../../packages/database/index.js';
import {requireRoles,requireUser,fail} from './security.js';

// Entidades técnicas — acessíveis a admin, auditor (sem mandato funcional) e manager
const TECHNICAL_ENTITIES=new Set(['users','departments','settings','sessions','stock_location_grants','procurement_grants','process_grants','task_grants','institutional_memberships','institutional_workspaces','delegations','institutional_mandates','procurement_governance_rules']);
// Entidades funcionais — admin ou utilizador com mandato funcional ativo ('auditoria_funcional' / 'fiscal_unico')
const FUNCTIONAL_ENTITIES=new Set(['procurement_requisitions','administrative_processes','process_document_access','stock_movements','requests','tasks','institutional_area_records','audit_logs','stock_reservations']);

async function hasFunctionalMandate(userId:number){
  return Boolean((await pool.query(
    `SELECT 1 FROM institutional_mandates
     WHERE user_id=$1 AND mandate_type IN ('auditoria_funcional','fiscal_unico')
       AND revoked_at IS NULL AND valid_from<=CURRENT_DATE
       AND (valid_until IS NULL OR valid_until>=CURRENT_DATE)
     LIMIT 1`,
    [userId],
  )).rowCount);
}

export async function auditRoutes(app:FastifyInstance){
  /** GET /api/audit — log de auditoria com filtros */
  app.get('/api/audit',async request=>{
    const user=requireUser(request);
    const isAdmin=user.roles.includes('admin');
    const isAuditor=user.roles.includes('auditor');
    const mandate=await hasFunctionalMandate(user.id);
    if(!isAdmin&&!isAuditor&&!mandate)fail(403,'Acesso reservado a administradores, auditores ou titulares de mandato.');

    const q=z.object({
      entity:z.string().trim().max(80).optional(),
      module:z.string().trim().max(40).optional(),
      actor:z.coerce.number().int().positive().optional(),
      action:z.string().trim().max(40).optional(),
      limit:z.coerce.number().int().min(1).max(500).default(100),
      offset:z.coerce.number().int().min(0).default(0),
    }).parse(request.query);

    // auditores sem mandato só vêem entidades técnicas; admins ou titulares de mandato funcional vêem tudo
    const allowedEntities=(isAdmin||mandate)?null:Array.from(TECHNICAL_ENTITIES);
    const conditions:string[]=['1=1'];
    const params:unknown[]=[q.limit,q.offset];
    let p=3;
    if(q.entity){conditions.push(`a.entity=$${p++}`);params.push(q.entity);}
    else if(allowedEntities){conditions.push(`a.entity=ANY($${p++}::text[])`);params.push(allowedEntities);}
    if(q.module){conditions.push(`a.module=$${p++}`);params.push(q.module);}
    if(q.actor){conditions.push(`a.actor_id=$${p++}`);params.push(q.actor);}
    if(q.action){conditions.push(`a.action=$${p++}`);params.push(q.action);}

    const rows=(await pool.query(
      `SELECT a.id,a.action,a.entity,a.entity_id,a.module,a.created_at,
              u.name actor,u.email actor_email
       FROM audit_logs a
       LEFT JOIN users u ON u.id=a.actor_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY a.id DESC
       LIMIT $1 OFFSET $2`,
      params,
    )).rows;

    // para o total, reconstruir condições sem limit/offset
    const countConditions=conditions.slice(1); // remover '1=1'
    const countParams=params.slice(2);         // remover limit e offset
    const countWhere=countConditions.length?countConditions.join(' AND '):'1=1';
    // reindexar params ($3... → $1...)
    const reindexed=countWhere.replace(/\$(\d+)/g,(_,n)=>`$${Number(n)-2}`);
    const total=(await pool.query(
      `SELECT COUNT(*)::int n FROM audit_logs a WHERE ${reindexed}`,
      countParams,
    )).rows[0].n;

    return {total,limit:q.limit,offset:q.offset,entries:rows};
  });

  /** GET /api/audit/sensitive — acessos a recursos sensíveis. SP-11.06. */
  app.get('/api/audit/sensitive',async request=>{
    requireRoles(request,'admin');
    const q=z.object({
      limit:z.coerce.number().int().min(1).max(200).default(50),
      offset:z.coerce.number().int().min(0).default(0),
    }).parse(request.query);

    const rows=(await pool.query(
      `SELECT a.id,a.action,a.entity,a.entity_id,a.module,a.created_at,
              u.name actor,u.email actor_email
       FROM audit_logs a
       LEFT JOIN users u ON u.id=a.actor_id
       WHERE a.entity IN ('process_document_access','process_access','private_document_access','stock_access','integration_access','audit_logs')
          OR (a.entity='administrative_processes' AND a.action='read')
          OR a.action IN ('download','export','read.sensitive')
       ORDER BY a.id DESC
       LIMIT $1 OFFSET $2`,
      [q.limit,q.offset],
    )).rows;

    return {limit:q.limit,offset:q.offset,entries:rows};
  });

  /** POST /api/audit/export — exportar log (CSV). Admin apenas. */
  app.get('/api/audit/export',async(request,reply)=>{
    requireRoles(request,'admin');
    const q=z.object({
      entity:z.string().trim().max(80).optional(),
      limit:z.coerce.number().int().min(1).max(5000).default(1000),
    }).parse(request.query);

    const conditions=['1=1'];
    const params:unknown[]=[q.limit];
    if(q.entity){conditions.push(`a.entity=$2`);params.push(q.entity);}

    const rows=(await pool.query(
      `SELECT a.id,a.action,a.entity,a.entity_id,a.module,a.created_at,
              u.name actor,u.email actor_email
       FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY a.id DESC LIMIT $1`,
      params,
    )).rows;

    await auditLog(pool,request.user!.id,'export','audit_logs',null,{entity:q.entity,count:rows.length});

    const header='id,action,entity,entity_id,module,actor,actor_email,created_at';
    const csv=[header,...rows.map(r=>[r.id,r.action,r.entity,r.entity_id??'',r.module??'',`"${(r.actor??'').replace(/"/g,'""')}"`,r.actor_email??'',r.created_at].join(','))].join('\n');

    reply.type('text/csv').header('Content-Disposition','attachment; filename="auditoria.csv"');
    return reply.send(csv);
  });
}
