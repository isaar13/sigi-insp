/**
 * Pesquisa transversal de módulos. SP-03.07.
 *
 * Pesquisa em requisições, processos, tarefas e registos de área, com resultados
 * limitados pelo mesmo controlo de acesso já existente em cada módulo.
 * Documentos excluídos até SP-11.04 definir política documental.
 *
 * GET /api/search?q=<termo>&modules=requisitions,processes,tasks,records&limit=20
 */
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {pool} from '../../../packages/database/index.js';
import {requireUser} from './security.js';
import {hasModule} from '../../../packages/shared/index.js';
import {liveInstitutionalUnitsSql} from './institutional-access.js';

const querySchema=z.object({
  q:z.string().trim().min(1,'O termo de pesquisa não pode estar vazio.').max(200),
  modules:z.string().default('requisitions,processes,tasks,records'),
  limit:z.coerce.number().int().min(1).max(50).default(20),
});

export async function searchRoutes(app:FastifyInstance){
  app.get('/api/search',async request=>{
    const user=requireUser(request);
    const {q,modules:modulesRaw,limit}=querySchema.parse(request.query);
    const requested=new Set(modulesRaw.split(',').map(m=>m.trim()).filter(Boolean));
    const pattern=`%${q}%`;
    const results:Array<{kind:string;id:number;title:string;status:string|null;date:string|null;url:string}>=[];

    // --- Requisições (código calculado em runtime) ---
    if(requested.has('requisitions')&&hasModule(user,'procurement')){
      const rows=(await pool.query(
        `SELECT r.id,
                'REQ-'||to_char(r.created_at AT TIME ZONE 'Atlantic/Cape_Verde','YYYY')||'-'||lpad(r.id::text,greatest(6,length(r.id::text)),'0') AS code,
                r.title,r.status,r.created_at
         FROM procurement_requisitions r
         WHERE r.requester_id=$1
           AND (r.title ILIKE $2 OR r.justification ILIKE $2 OR r.budget_reference ILIKE $2)
         ORDER BY r.created_at DESC LIMIT $3`,
        [user.id,pattern,limit],
      )).rows;
      for(const r of rows)results.push({kind:'requisition',id:r.id,title:`${r.code} · ${r.title}`,status:r.status,date:r.created_at,url:'/requisicoes'});
    }

    // --- Processos ---
    if(requested.has('processes')&&hasModule(user,'processes')){
      const rows=(await pool.query(
        `SELECT p.id,
                'PRO-'||lpad(p.id::text,greatest(6,length(p.id::text)),'0') AS code,
                p.subject,p.status,p.created_at
         FROM administrative_processes p
         WHERE p.owner_id=$1
           AND (p.subject ILIKE $2 OR p.description ILIKE $2 OR p.applicant_name ILIKE $2)
         ORDER BY p.created_at DESC LIMIT $3`,
        [user.id,pattern,limit],
      )).rows;
      for(const p of rows)results.push({kind:'process',id:p.id,title:`${p.code} · ${p.subject}`,status:p.status,date:p.created_at,url:'/processos'});
    }

    // --- Tarefas ---
    if(requested.has('tasks')&&hasModule(user,'tasks')){
      const rows=(await pool.query(
        `SELECT t.id,t.title,t.status,t.created_at
         FROM tasks t
         WHERE (t.created_by=$1 OR t.assignee_id=$1 OR t.supervisor_id=$1)
           AND (t.title ILIKE $2 OR t.description ILIKE $2 OR t.expected_result ILIKE $2)
         ORDER BY t.created_at DESC LIMIT $3`,
        [user.id,pattern,limit],
      )).rows;
      for(const t of rows)results.push({kind:'task',id:t.id,title:`T-${String(t.id).padStart(6,'0')} · ${t.title}`,status:t.status,date:t.created_at,url:'/tarefas'});
    }

    // --- Registos de área (limitado a áreas com vínculo vigente) ---
    if(requested.has('records')){
      const rows=(await pool.query(
        `${liveInstitutionalUnitsSql}
         SELECT r.id,r.workspace_code,r.title,r.record_type,r.status,r.created_at
         FROM institutional_area_records r
         WHERE r.deleted_at IS NULL
           AND EXISTS(
             SELECT 1 FROM institutional_memberships m
             JOIN live u ON u.id=m.unit_id
             JOIN institutional_workspaces w ON w.unit_id=u.id
             WHERE w.code=r.workspace_code
               AND m.user_id=$1
               AND m.revoked_at IS NULL
               AND m.valid_from<=CURRENT_DATE
               AND (m.valid_until IS NULL OR m.valid_until>=CURRENT_DATE)
           )
           AND (r.title ILIKE $2 OR r.description ILIKE $2 OR r.record_type ILIKE $2)
         ORDER BY r.created_at DESC LIMIT $3`,
        [user.id,pattern,limit],
      )).rows;
      for(const r of rows)results.push({kind:'record',id:r.id,title:`${r.record_type} · ${r.title}`,status:r.status,date:r.created_at,url:`/areas/${r.workspace_code}`});
    }

    // ordenar por data descendente e aplicar limite global
    results.sort((a,b)=>new Date(b.date??0).getTime()-new Date(a.date??0).getTime());

    // --- Documentos de processos (SP-11.07) — só classificação public/institutional, sem médicos ---
    if(requested.has('documents')&&hasModule(user,'processes')){
      const rows=(await pool.query(
        `SELECT d.id,d.original_name,d.created_at,p.id process_id,
                'PRO-'||lpad(p.id::text,greatest(6,length(p.id::text)),'0') process_code
         FROM process_documents d
         JOIN administrative_processes p ON p.id=d.process_id
         WHERE p.owner_id=$1
           AND d.deleted_at IS NULL
           AND d.medical=false
           AND COALESCE(d.classification,'institutional') IN ('public','institutional')
           AND d.original_name ILIKE $2
         ORDER BY d.created_at DESC LIMIT $3`,
        [user.id,pattern,limit],
      )).rows;
      for(const d of rows)results.push({kind:'document',id:d.id,title:`${d.process_code} · ${d.original_name}`,status:null,date:d.created_at,url:`/processos`});
      // re-ordenar após adicionar documentos
      results.sort((a,b)=>new Date(b.date??0).getTime()-new Date(a.date??0).getTime());
    }

    return {
      query:q,
      total:results.length,
      results:results.slice(0,limit),
      excluded_modules:requested.has('documents')?[]:['documents'],
    };
  });
}
