/**
 * Análises e agregações por área institucional. SP-14.07, SP-16.06, SP-17.04.
 *
 * GET /api/institutional/workspaces/:code/analytics
 *   — métricas específicas por área: orçamento (SAF), equipamentos (Laboratórios), indicadores (Observatório)
 */
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {pool} from '../../../packages/database/index.js';
import {requireUser,fail} from './security.js';
import {workspaceCodes,type WorkspaceCode} from '../../../packages/shared/institutional.js';
import {liveInstitutionalUnitsSql} from './institutional-access.js';

export async function areaAnalyticsRoutes(app:FastifyInstance){
  app.get('/api/institutional/workspaces/:code/analytics',async request=>{
    const code=z.enum(workspaceCodes).parse((request.params as {code:string}).code);
    const user=requireUser(request);

    // Verificar vínculo vigente
    const member=(await pool.query(
      `${liveInstitutionalUnitsSql}
       SELECT 1 FROM institutional_memberships m
       JOIN live u ON u.id=m.unit_id
       JOIN institutional_workspaces w ON w.unit_id=u.id
       WHERE w.code=$1 AND m.user_id=$2
         AND m.revoked_at IS NULL AND m.valid_from<=CURRENT_DATE
         AND (m.valid_until IS NULL OR m.valid_until>=CURRENT_DATE)`,
      [code,user.id],
    )).rowCount;
    if(!member&&!user.roles.includes('admin'))fail(403,'Sem vínculo vigente nesta área.');

    // Contagens gerais
    const counts=(await pool.query(
      `SELECT
         COUNT(*)::int total,
         COUNT(*) FILTER (WHERE status='active')::int active,
         COUNT(*) FILTER (WHERE status='scheduled')::int scheduled,
         COUNT(*) FILTER (WHERE status='completed')::int completed,
         COUNT(*) FILTER (WHERE status='draft')::int draft,
         COUNT(*) FILTER (WHERE end_date IS NOT NULL AND end_date<CURRENT_DATE AND status NOT IN ('completed','archived','cancelled'))::int overdue,
         COUNT(*) FILTER (WHERE end_date IS NOT NULL AND end_date BETWEEN CURRENT_DATE AND CURRENT_DATE+7 AND status NOT IN ('completed','archived','cancelled'))::int due_soon
       FROM institutional_area_records
       WHERE workspace_code=$1 AND deleted_at IS NULL`,
      [code],
    )).rows[0];

    // Contagens por tipo
    const byType=(await pool.query(
      `SELECT record_type,COUNT(*)::int n,
              COUNT(*) FILTER (WHERE status='active')::int active
       FROM institutional_area_records
       WHERE workspace_code=$1 AND deleted_at IS NULL
       GROUP BY record_type ORDER BY n DESC`,
      [code],
    )).rows;

    // Dados específicos por área
    let specific:Record<string,unknown>={};

    if(code==='saf'){
      // SP-14.07: Acompanhamento orçamental — somar valores do metadata
      const financial=(await pool.query(
        `SELECT
           COUNT(*)::int n,
           SUM((metadata->>'valor_previsto')::numeric) FILTER (WHERE metadata->>'valor_previsto' IS NOT NULL) total_previsto,
           SUM((metadata->>'valor_executado')::numeric) FILTER (WHERE metadata->>'valor_executado' IS NOT NULL) total_executado
         FROM institutional_area_records
         WHERE workspace_code='saf' AND record_type IN ('acompanhamento administrativo','acompanhamento financeiro')
           AND deleted_at IS NULL AND status IN ('active','completed')`,
      )).rows[0];
      const contracts=(await pool.query(
        `SELECT COUNT(*)::int total,
                COUNT(*) FILTER (WHERE (metadata->>'renovavel')::boolean)::int renewable,
                COUNT(*) FILTER (WHERE metadata->>'data_fim' IS NOT NULL AND (metadata->>'data_fim')::date<CURRENT_DATE+30)::int expiring_soon
         FROM institutional_area_records
         WHERE workspace_code='saf' AND record_type='contrato' AND deleted_at IS NULL AND status='active'`,
      )).rows[0];
      specific={financial,contracts};
    }

    if(code==='laboratorios'){
      // SP-16.06: Métricas de laboratório
      const equipment=(await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE record_type IN ('equipamento','reagente','consumível'))::int total_equipment,
           COUNT(*) FILTER (WHERE record_type='calibração' AND status='active')::int pending_calibrations,
           COUNT(*) FILTER (WHERE record_type='manutenção' AND (metadata->>'resultado')='nao_conforme' AND status='active')::int non_conformances,
           COUNT(*) FILTER (WHERE end_date IS NOT NULL AND end_date<CURRENT_DATE+30 AND record_type IN ('calibração','manutenção') AND status='active')::int upcoming_maintenance
         FROM institutional_area_records
         WHERE workspace_code='laboratorios' AND deleted_at IS NULL`,
      )).rows[0];
      specific={equipment};
    }

    if(code==='observatorio'){
      // SP-17.04: Métricas do Observatório
      const indicators=(await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE record_type='indicador')::int total_indicators,
           COUNT(*) FILTER (WHERE record_type='fonte de dados' AND status='active')::int active_sources,
           COUNT(*) FILTER (WHERE record_type='fonte de dados' AND (metadata->>'estado')='inativa')::int inactive_sources,
           COUNT(*) FILTER (WHERE record_type='painel estatístico' AND status='active')::int active_panels,
           COUNT(*) FILTER (WHERE record_type='publicação' AND (metadata->>'acesso_aberto')::boolean)::int open_access
         FROM institutional_area_records
         WHERE workspace_code='observatorio' AND deleted_at IS NULL`,
      )).rows[0];
      specific={indicators};
    }

    if(code==='investigacao'){
      // SP-15.07: Métricas de financiamento e formação
      const research=(await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE record_type='projeto científico')::int total_projects,
           COUNT(*) FILTER (WHERE record_type='projeto científico' AND (metadata->>'estado_execucao')='em_execucao')::int active_projects,
           COUNT(*) FILTER (WHERE record_type='publicação')::int publications,
           COUNT(*) FILTER (WHERE record_type='publicação' AND (metadata->>'acesso_aberto')::boolean)::int open_access,
           COUNT(*) FILTER (WHERE record_type IN ('formação / curso','estágio / orientação'))::int trainings,
           SUM((metadata->>'participantes_certificados')::int) FILTER (WHERE record_type IN ('formação / curso','estágio / orientação') AND metadata->>'participantes_certificados' IS NOT NULL)::int certified_participants,
           SUM((metadata->>'valor_total')::numeric) FILTER (WHERE record_type='financiamento' AND status='active') total_funding
         FROM institutional_area_records
         WHERE workspace_code='investigacao' AND deleted_at IS NULL`,
      )).rows[0];
      specific={research};
    }

    if(code==='promocao'){
      const promotion=(await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE record_type IN ('campanha de promoção','ação de literacia','material educativo IEC'))::int campaigns_and_iec,
           COUNT(*) FILTER (WHERE record_type IN ('plano de comunicação de risco','comunicado / alerta público','monitorização de rumores') AND status='active')::int active_risk_comms,
           COUNT(*) FILTER (WHERE (metadata->>'abordagem_one_health')::boolean)::int one_health_actions,
           SUM((metadata->>'alcance_estimado')::int) FILTER (WHERE metadata->>'alcance_estimado' IS NOT NULL)::int estimated_reach
         FROM institutional_area_records
         WHERE workspace_code='promocao' AND deleted_at IS NULL`,
      )).rows[0];
      specific={promotion};
    }

    if(code==='vigilancia'){
      const surveillance=(await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE record_type IN ('evento / alerta epidemiológico','investigação de surto') AND status='active')::int active_events,
           COUNT(*) FILTER (WHERE record_type='ativação COESP' AND (metadata->>'nivel_ativacao_coesp') NOT IN ('prontidao','desativado'))::int coesp_activations,
           COUNT(*) FILTER (WHERE record_type='inspeção de resíduos hospitalares')::int waste_inspections,
           COUNT(*) FILTER (WHERE record_type IN ('inspeção de resíduos hospitalares','ocorrência ambiental / biossegurança') AND (metadata->>'conformidade') IN ('nao_conforme','nao_conforme_parcial') AND status='active')::int environmental_non_conformances
         FROM institutional_area_records
         WHERE workspace_code='vigilancia' AND deleted_at IS NULL`,
      )).rows[0];
      specific={surveillance};
    }

    if(code==='consultivo'){
      const advisory=(await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE record_type='sessão consultiva')::int sessions,
           COUNT(*) FILTER (WHERE record_type IN ('parecer estratégico','recomendação multissetorial'))::int opinions,
           COUNT(*) FILTER (WHERE (metadata->>'acolhimento')='acolhido')::int adopted_recommendations
         FROM institutional_area_records
         WHERE workspace_code='consultivo' AND deleted_at IS NULL`,
      )).rows[0];
      specific={advisory};
    }

    if(code==='cientifico'){
      const scientific=(await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE record_type IN ('parecer científico','avaliação científica'))::int evaluations,
           COUNT(*) FILTER (WHERE (metadata->>'decisao_cientifica') IN ('aprovado','aprovado_com_reservas'))::int approved_opinions,
           COUNT(*) FILTER (WHERE (metadata->>'decisao_cientifica')='em_avaliacao' AND status='active')::int pending_evaluations
         FROM institutional_area_records
         WHERE workspace_code='cientifico' AND deleted_at IS NULL`,
      )).rows[0];
      specific={scientific};
    }

    if(code==='fiscal'){
      const fiscal=(await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE record_type='parecer sobre contas')::int account_opinions,
           COUNT(*) FILTER (WHERE record_type IN ('relatório de fiscalização','recomendação de auditoria','verificação patrimonial'))::int audits_and_checks,
           COUNT(*) FILTER (WHERE (metadata->>'estado_cumprimento')='pendente' AND status='active')::int open_recommendations,
           COUNT(*) FILTER (WHERE (metadata->>'nivel_risco') IN ('alto','critico') AND (metadata->>'estado_cumprimento')<>'regularizado')::int high_risk_findings
         FROM institutional_area_records
         WHERE workspace_code='fiscal' AND deleted_at IS NULL`,
      )).rows[0];
      specific={fiscal};
    }

    if(code==='secretariado'){
      const secretariat=(await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE record_type IN ('parecer jurídico','nota técnica'))::int technical_legal_notes,
           COUNT(*) FILTER (WHERE record_type='expediente da presidência' AND status='active')::int open_expedient,
           COUNT(*) FILTER (WHERE (metadata->>'urgencia') IN ('urgente','muito_urgente') AND status='active')::int urgent_items
         FROM institutional_area_records
         WHERE workspace_code='secretariado' AND deleted_at IS NULL`,
      )).rows[0];
      specific={secretariat};
    }

    if(code==='cooperacao'){
      const cooperation=(await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE record_type='parceiro' AND status='active')::int active_partners,
           COUNT(*) FILTER (WHERE record_type IN ('acordo','protocolo') AND status='active')::int active_agreements,
           COUNT(*) FILTER (WHERE record_type='projeto de cooperação' AND (metadata->>'estado')='execucao')::int active_projects,
           COUNT(*) FILTER (WHERE end_date IS NOT NULL AND end_date<CURRENT_DATE+60 AND record_type IN ('acordo','protocolo') AND status='active')::int expiring_agreements
         FROM institutional_area_records
         WHERE workspace_code='cooperacao' AND deleted_at IS NULL`,
      )).rows[0];
      specific={cooperation};
    }

    if(code==='conselho'){
      const council=(await pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE record_type IN ('aprovação','despacho','deliberação'))::int decisions,
           COUNT(*) FILTER (WHERE record_type='reunião')::int meetings,
           COUNT(*) FILTER (WHERE record_type='projeto estratégico' AND status='active')::int active_strategic_projects,
           COUNT(*) FILTER (WHERE record_type IN ('aprovação','despacho','deliberação') AND (metadata->>'publicado_bo')::boolean)::int published_in_bo
         FROM institutional_area_records
         WHERE workspace_code='conselho' AND deleted_at IS NULL`,
      )).rows[0];
      specific={council};
    }

    return {
      workspace_code:code,
      generated_at:new Date().toISOString(),
      counts,
      by_type:byType,
      ...specific,
    };
  });
}
