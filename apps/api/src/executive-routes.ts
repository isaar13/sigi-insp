/**
 * Painel executivo — métricas por área e módulo. SP-13.05.
 * Acesso: membros do Conselho Diretivo (workspace 'conselho') ou admin.
 * Dados baseados em registos existentes e autorizados — sem inventar fontes.
 *
 * GET /api/executive/summary
 */
import type {FastifyInstance} from 'fastify';
import {pool} from '../../../packages/database/index.js';
import {requireUser} from './security.js';

export async function executiveRoutes(app:FastifyInstance){
  app.get('/api/executive/summary',async request=>{
    const user=requireUser(request);
    const isAdmin=user.roles.includes('admin');

    // Verificar vínculo ao Conselho ou role admin
    const hasConselho=isAdmin||(await pool.query(
      `SELECT 1 FROM institutional_memberships m
       JOIN institutional_workspaces w ON w.unit_id=m.unit_id
       WHERE w.code='conselho' AND m.user_id=$1
         AND m.revoked_at IS NULL AND m.valid_from<=CURRENT_DATE
         AND (m.valid_until IS NULL OR m.valid_until>=CURRENT_DATE)`,
      [user.id],
    )).rowCount;

    if(!hasConselho)throw Object.assign(new Error('Acesso reservado ao Conselho Diretivo.'),{statusCode:403});

    const [
      requisitions,
      processes,
      tasks,
      transports,
      stockAlerts,
      areaRecords,
      delegations,
      auditRecent,
    ]=await Promise.all([
      // Requisições por estado (últimos 90 dias)
      pool.query(`SELECT status,COUNT(*)::int n FROM procurement_requisitions WHERE created_at>now()-interval '90 days' GROUP BY status ORDER BY n DESC`),
      // Processos por estado
      pool.query(`SELECT status,COUNT(*)::int n FROM administrative_processes WHERE created_at>now()-interval '90 days' GROUP BY status ORDER BY n DESC`),
      // Tarefas abertas por prioridade
      pool.query(`SELECT priority,COUNT(*)::int n FROM tasks WHERE status<>'done' GROUP BY priority ORDER BY n DESC`),
      // Transportes — pedidos abertos
      pool.query(`SELECT status,COUNT(*)::int n FROM requests WHERE status NOT IN ('completed','cancelled','rejected') GROUP BY status`),
      // Alertas de stock (mínimos e validades próximas)
      pool.query(`SELECT COUNT(*)::int low_stock FROM stock_items i WHERE i.active AND i.minimum>0 AND EXISTS(SELECT 1 FROM stock_batches b WHERE b.item_id=i.id AND b.quantity<=i.minimum)`),
      // Registos de área por workspace e estado
      pool.query(`SELECT workspace_code,status,COUNT(*)::int n FROM institutional_area_records WHERE deleted_at IS NULL GROUP BY workspace_code,status ORDER BY workspace_code,n DESC`),
      // Delegações activas
      pool.query(`SELECT COUNT(*)::int n FROM delegations WHERE revoked_at IS NULL AND valid_from<=CURRENT_DATE AND (valid_until IS NULL OR valid_until>=CURRENT_DATE)`),
      // Actividade recente de auditoria (últimas 24h)
      pool.query(`SELECT COUNT(*)::int n FROM audit_logs WHERE created_at>now()-interval '24 hours'`),
    ]);

    // Tempo médio de decisão em requisições concluídas (últimos 30 dias)
    const decisionTime=await pool.query(`
      SELECT ROUND(AVG(EXTRACT(EPOCH FROM (updated_at-created_at))/3600))::int avg_hours
      FROM procurement_requisitions
      WHERE status IN ('completed','authorized')
        AND updated_at>now()-interval '30 days'
    `);

    return {
      generated_at:new Date().toISOString(),
      period_days:90,
      requisitions:{by_status:requisitions.rows,avg_decision_hours:decisionTime.rows[0]?.avg_hours??null},
      processes:{by_status:processes.rows},
      tasks:{open_by_priority:tasks.rows},
      transports:{open_by_status:transports.rows},
      stock:{low_stock_items:stockAlerts.rows[0]?.low_stock??0},
      area_records:{by_workspace_status:areaRecords.rows},
      delegations:{active:delegations.rows[0]?.n??0},
      audit:{actions_last_24h:auditRecent.rows[0]?.n??0},
    };
  });
}
