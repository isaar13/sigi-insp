import type {FastifyInstance, FastifyRequest} from 'fastify';
import {z} from 'zod';
import ExcelJS from 'exceljs';
import {pool, transaction, audit, type DB} from '../../../packages/database/index.js';
import {
  activityExecutionStatusLabels,
  activityPeriodLabels,
  activityPlanEventSchema,
  activityPlanIndicatorSchema,
  activityPlanItemSchema,
  activityPlanNarrativeSchema,
  activityPlanStatusLabels,
  activityPeriods,
  computeAutoEvaluation,
  type ActivityPeriod,
  type ActivityPlan,
  type ActivityPlanAccess,
  type ActivityPlanConsolidatedRow,
  type ActivityPlanEvent,
  type ActivityPlanIndicator,
  type ActivityPlanItem,
} from '../../../packages/shared/activity-plans.js';
import {workspaceCodes, workspaceCatalog, type WorkspaceCode} from '../../../packages/shared/institutional.js';
import {requireUser, fail} from './security.js';
import {liveInstitutionalUnitsSql} from './institutional-access.js';
import {createLetterheadPdf, formatLongDatePt} from './pdf-letterhead.js';

const codeSchema = z.enum(workspaceCodes);
const idOf = (r: FastifyRequest, key = 'id') => z.coerce.number().int().positive().parse((r.params as Record<string, string>)[key]);
const fmtMoney = (v: number) => `${Math.round(Number(v || 0)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} CVE`;
const fmtDate = (v: string | Date | null | undefined) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '—');

async function getSubunits(db: DB, workspaceCode: WorkspaceCode) {
  const ws = (await db.query('SELECT unit_id FROM institutional_workspaces WHERE code = $1', [workspaceCode])).rows[0];
  if (!ws) return [];
  return (
    await db.query(
      `WITH RECURSIVE tree AS (
         SELECT id, name, kind, parent_id FROM task_units WHERE id = $1 AND active
         UNION ALL
         SELECT u.id, u.name, u.kind, u.parent_id FROM task_units u JOIN tree t ON u.parent_id = t.id WHERE u.active
       )
       SELECT id, name, kind, parent_id FROM tree ORDER BY CASE WHEN id = $1 THEN 0 ELSE 1 END, name`,
      [ws.unit_id],
    )
  ).rows as Array<{id: number; name: string; kind: string; parent_id: number | null}>;
}

async function getActivityPlanAccess(
  db: DB,
  user: {id: number; roles: string[]},
  workspaceCode: WorkspaceCode,
): Promise<ActivityPlanAccess> {
  if (user.roles.includes('admin')) {
    return {can_read: true, can_edit_plan: true, can_approve: true, can_update_own_items: true};
  }
  const memberships = (
    await db.query(
      `${liveInstitutionalUnitsSql}
       SELECT w.code, m.responsibility
       FROM institutional_memberships m
       JOIN live l ON l.id = m.unit_id
       LEFT JOIN institutional_workspaces w ON w.unit_id = l.id
       WHERE m.user_id = $1 AND m.revoked_at IS NULL
         AND m.valid_from <= CURRENT_DATE
         AND (m.valid_until IS NULL OR m.valid_until >= CURRENT_DATE)`,
      [user.id],
    )
  ).rows as Array<{code: string | null; responsibility: string}>;

  const isBoardMember = memberships.some(m => m.code === 'conselho');
  const isWorkspaceMember = memberships.some(m => m.code === workspaceCode);
  const managesWorkspace = memberships.some(
    m =>
      m.code === workspaceCode &&
      /coorden|diretor|director|chefe|respons[aá]vel|gestor|ponto focal/i.test(m.responsibility || ''),
  );

  // Também verifica se o utilizador pertence a alguma subunidade da área
  let isSubunitMember = false;
  if (!isWorkspaceMember) {
    const ws = (await db.query('SELECT unit_id FROM institutional_workspaces WHERE code = $1', [workspaceCode])).rows[0];
    if (ws) {
      const subRes = await db.query(
        `WITH RECURSIVE tree AS (
           SELECT id FROM task_units WHERE id = $1
           UNION ALL
           SELECT u.id FROM task_units u JOIN tree t ON u.parent_id = t.id
         )
         SELECT m.responsibility FROM institutional_memberships m
         JOIN tree t ON t.id = m.unit_id
         WHERE m.user_id = $2 AND m.revoked_at IS NULL
           AND m.valid_from <= CURRENT_DATE
           AND (m.valid_until IS NULL OR m.valid_until >= CURRENT_DATE)
         LIMIT 1`,
        [ws.unit_id, user.id],
      );
      isSubunitMember = (subRes.rowCount ?? 0) > 0;
    }
  }

  const canApprove = isBoardMember;
  const isAuditor = user.roles.includes('auditor');
  const isManager = user.roles.includes('manager');
  const canEditPlan = isBoardMember || managesWorkspace || (isManager && (isWorkspaceMember || isSubunitMember));
  const canRead = isBoardMember || isAuditor || isWorkspaceMember || isSubunitMember || isManager;

  return {
    can_read: canRead,
    can_edit_plan: canEditPlan,
    can_approve: canApprove,
    can_update_own_items: canRead,
  };
}

function normalizeItem(row: Record<string, unknown>): ActivityPlanItem {
  return {
    ...(row as unknown as ActivityPlanItem),
    budget_oe: Number(row.budget_oe || 0),
    budget_to_mobilize: Number(row.budget_to_mobilize || 0),
    is_planned: Boolean(row.is_planned),
    is_priority: Boolean(row.is_priority),
    pct_execution: Number(row.pct_execution || 0),
    completion_date: row.completion_date ? String(row.completion_date).slice(0, 10) : null,
  };
}

function normalizeIndicator(row: Record<string, unknown>): ActivityPlanIndicator {
  return {
    ...(row as unknown as ActivityPlanIndicator),
    target_annual: row.target_annual === null || row.target_annual === undefined ? null : Number(row.target_annual),
    m1: Number(row.m1 || 0),
    m2: Number(row.m2 || 0),
    m3: Number(row.m3 || 0),
    m4: Number(row.m4 || 0),
    m5: Number(row.m5 || 0),
    m6: Number(row.m6 || 0),
    m7: Number(row.m7 || 0),
    m8: Number(row.m8 || 0),
    m9: Number(row.m9 || 0),
    m10: Number(row.m10 || 0),
    m11: Number(row.m11 || 0),
    m12: Number(row.m12 || 0),
  };
}

async function fetchPlanBundle(db: DB, plan: ActivityPlan) {
  const items = (
    await db.query(
      `SELECT i.*, u.name AS department_unit_name, p.name AS responsible_name
       FROM activity_plan_items i
       LEFT JOIN task_units u ON u.id = i.department_unit_id
       LEFT JOIN users p ON p.id = i.responsible_id
       WHERE i.plan_id = $1
       ORDER BY i.axis ASC, COALESCE(u.name, '') ASC, i.id ASC`,
      [plan.id],
    )
  ).rows.map(normalizeItem);

  const events = (
    await db.query(
      `SELECT id, plan_id, title, event_type, period, event_date, participants, notes, created_at, updated_at
       FROM activity_plan_events
       WHERE plan_id = $1
       ORDER BY event_date DESC NULLS LAST, id DESC`,
      [plan.id],
    )
  ).rows as ActivityPlanEvent[];

  const indicators = (
    await db.query(
      `SELECT * FROM activity_plan_indicators WHERE plan_id = $1 ORDER BY id ASC`,
      [plan.id],
    )
  ).rows.map(normalizeIndicator);

  return {items, events, indicators};
}

function ensureRoom(doc: PDFKit.PDFDocument, needed: number, margin: number) {
  if (doc.y + needed > doc.page.height - 84) {
    doc.addPage();
    doc.x = margin;
  }
}

export async function activityPlanRoutes(app: FastifyInstance) {
  // Painel consolidado para o Conselho Diretivo (antes de /:code para evitar conflito)
  app.get('/api/activity-plans/consolidated', async r => {
    const actor = requireUser(r);
    const q = z.object({
      year: z.coerce.number().int().min(2020).max(2100).optional(),
      period: z.enum(activityPeriods).optional(),
    }).parse(r.query);
    const year = q.year ?? new Date().getFullYear();
    const period: ActivityPeriod = q.period ?? 'Anual';

    const conselhoAccess = await getActivityPlanAccess(pool, actor, 'conselho');
    if (!actor.roles.includes('admin') && !actor.roles.includes('auditor') && !conselhoAccess.can_read) {
      fail(403, 'Sem acesso ao painel consolidado do Conselho Diretivo.');
    }

    const plans = (
      await pool.query('SELECT * FROM activity_plans WHERE year = $1', [year])
    ).rows as ActivityPlan[];
    const planByCode = new Map(plans.map(p => [p.workspace_code, p]));
    const planIds = plans.map(p => p.id);

    const allItems = planIds.length
      ? (await pool.query('SELECT * FROM activity_plan_items WHERE plan_id = ANY($1)', [planIds])).rows.map(normalizeItem)
      : [];
    const itemsByPlan = new Map<number, ActivityPlanItem[]>();
    for (const item of allItems) {
      if (!itemsByPlan.has(item.plan_id)) itemsByPlan.set(item.plan_id, []);
      itemsByPlan.get(item.plan_id)!.push(item);
    }

    const eventsCountByPlan = new Map<number, number>();
    const indicatorsCountByPlan = new Map<number, number>();
    if (planIds.length) {
      const evRows = (await pool.query('SELECT plan_id, count(*)::int AS cnt FROM activity_plan_events WHERE plan_id = ANY($1) GROUP BY plan_id', [planIds])).rows;
      for (const row of evRows) eventsCountByPlan.set(Number(row.plan_id), Number(row.cnt));
      const indRows = (await pool.query('SELECT plan_id, count(*)::int AS cnt FROM activity_plan_indicators WHERE plan_id = ANY($1) GROUP BY plan_id', [planIds])).rows;
      for (const row of indRows) indicatorsCountByPlan.set(Number(row.plan_id), Number(row.cnt));
    }

    const years = (await pool.query('SELECT DISTINCT year FROM activity_plans ORDER BY year DESC')).rows.map(x => Number(x.year));
    if (!years.includes(year)) years.unshift(year);
    years.sort((a, b) => b - a);

    const rows: ActivityPlanConsolidatedRow[] = workspaceCodes.map(code => {
      const plan = planByCode.get(code) ?? null;
      const items = plan ? itemsByPlan.get(plan.id) ?? [] : [];
      const evalData = computeAutoEvaluation(items, period);
      const budget_oe = items.reduce((s, i) => s + Number(i.budget_oe || 0), 0);
      const budget_to_mobilize = items.reduce((s, i) => s + Number(i.budget_to_mobilize || 0), 0);
      return {
        workspace_code: code,
        workspace_name: workspaceCatalog[code].name,
        plan_id: plan?.id ?? null,
        status: plan?.status ?? null,
        realizada: evalData.realizada,
        em_curso: evalData.em_curso,
        nao_realizada: evalData.nao_realizada,
        realizada_nao_programada: evalData.realizada_nao_programada,
        total_planned: evalData.total_planned,
        pct_global: evalData.pct_global,
        budget_oe,
        budget_to_mobilize,
        events_count: plan ? eventsCountByPlan.get(plan.id) ?? 0 : 0,
        indicators_count: plan ? indicatorsCountByPlan.get(plan.id) ?? 0 : 0,
      };
    });

    const totals = rows.reduce(
      (acc, row) => ({
        plans_created: acc.plans_created + (row.plan_id ? 1 : 0),
        plans_approved: acc.plans_approved + (row.status === 'approved' ? 1 : 0),
        realizada: acc.realizada + row.realizada,
        em_curso: acc.em_curso + row.em_curso,
        nao_realizada: acc.nao_realizada + row.nao_realizada,
        realizada_nao_programada: acc.realizada_nao_programada + row.realizada_nao_programada,
        total_planned: acc.total_planned + row.total_planned,
        budget_oe: acc.budget_oe + row.budget_oe,
        budget_to_mobilize: acc.budget_to_mobilize + row.budget_to_mobilize,
        events_count: acc.events_count + row.events_count,
      }),
      {
        plans_created: 0,
        plans_approved: 0,
        realizada: 0,
        em_curso: 0,
        nao_realizada: 0,
        realizada_nao_programada: 0,
        total_planned: 0,
        budget_oe: 0,
        budget_to_mobilize: 0,
        events_count: 0,
      },
    );

    const pct_global = totals.total_planned > 0
      ? Math.round((totals.realizada / totals.total_planned) * 1000) / 10
      : 0;

    return {year, years, period, totals: {...totals, pct_global}, rows};
  });

  app.get('/api/activity-plans/:code', async r => {
    const actor = requireUser(r);
    const code = codeSchema.parse((r.params as {code: string}).code);
    const q = z.object({year: z.coerce.number().int().min(2020).max(2100).optional()}).parse(r.query);
    const year = q.year ?? new Date().getFullYear();

    const access = await getActivityPlanAccess(pool, actor, code);
    if (!access.can_read) fail(403, 'Sem acesso ao Plano de Atividades desta área.');

    const planRow = (
      await pool.query('SELECT * FROM activity_plans WHERE workspace_code = $1 AND year = $2', [code, year])
    ).rows[0] as ActivityPlan | undefined;

    const years = (
      await pool.query(
        'SELECT year FROM activity_plans WHERE workspace_code = $1 ORDER BY year DESC',
        [code],
      )
    ).rows.map(x => Number(x.year));
    if (!years.includes(year)) years.unshift(year);
    years.sort((a, b) => b - a);

    const subunits = await getSubunits(pool, code);
    const users = (
      await pool.query('SELECT id, name FROM users WHERE active AND deleted_at IS NULL ORDER BY name')
    ).rows as Array<{id: number; name: string}>;

    if (!planRow) {
      return {
        workspace_code: code,
        workspace_name: workspaceCatalog[code].name,
        year,
        years,
        plan: null,
        items: [],
        events: [],
        indicators: [],
        subunits,
        users,
        access,
      };
    }

    const {items, events, indicators} = await fetchPlanBundle(pool, planRow);
    return {
      workspace_code: code,
      workspace_name: workspaceCatalog[code].name,
      year,
      years,
      plan: planRow,
      items,
      events,
      indicators,
      subunits,
      users,
      access,
    };
  });

  app.post('/api/activity-plans/:code', async r => {
    const actor = requireUser(r);
    const code = codeSchema.parse((r.params as {code: string}).code);
    const b = activityPlanNarrativeSchema.parse(r.body ?? {});
    const year = b.year ?? new Date().getFullYear();

    const plan = await transaction(async db => {
      const access = await getActivityPlanAccess(db, actor, code);
      if (!access.can_edit_plan) fail(403, 'Apenas a coordenação da área ou administradores podem criar o Plano de Atividades.');

      const existing = (
        await db.query('SELECT * FROM activity_plans WHERE workspace_code = $1 AND year = $2', [code, year])
      ).rows[0] as ActivityPlan | undefined;

      if (existing) {
        if (b.status === 'approved' && !access.can_approve) {
          fail(403, 'Apenas o Conselho Diretivo ou administradores podem aprovar o plano.');
        }
        const updated = (
          await db.query(
            `UPDATE activity_plans
             SET intro_text = $1,
                 strategic_objectives_text = $2,
                 main_gains_text = $3,
                 final_considerations_text = $4,
                 status = COALESCE($5, status),
                 approved_by = CASE WHEN $5 = 'approved' THEN $6 ELSE approved_by END,
                 approved_at = CASE WHEN $5 = 'approved' THEN NOW() ELSE approved_at END,
                 updated_by = $6,
                 updated_at = NOW()
             WHERE id = $7
             RETURNING *`,
            [
              b.intro_text ?? existing.intro_text,
              b.strategic_objectives_text ?? existing.strategic_objectives_text,
              b.main_gains_text ?? existing.main_gains_text,
              b.final_considerations_text ?? existing.final_considerations_text,
              b.status ?? null,
              actor.id,
              existing.id,
            ],
          )
        ).rows[0] as ActivityPlan;
        await audit(db, actor.id, 'update', 'activity_plans', updated.id, {workspace_code: code, year, status: updated.status});
        return updated;
      }

      const created = (
        await db.query(
          `INSERT INTO activity_plans(
             workspace_code, year, status, intro_text, strategic_objectives_text,
             main_gains_text, final_considerations_text, created_by, updated_by
           ) VALUES($1, $2, 'draft', $3, $4, $5, $6, $7, $7)
           RETURNING *`,
          [
            code,
            year,
            b.intro_text ?? '',
            b.strategic_objectives_text ?? '',
            b.main_gains_text ?? '',
            b.final_considerations_text ?? '',
            actor.id,
          ],
        )
      ).rows[0] as ActivityPlan;
      await audit(db, actor.id, 'create', 'activity_plans', created.id, {workspace_code: code, year});
      return created;
    });

    return {plan, message: 'Plano de Atividades guardado.'};
  });

  app.patch('/api/activity-plans/:id', async r => {
    const actor = requireUser(r);
    const id = idOf(r);
    const b = activityPlanNarrativeSchema.parse(r.body ?? {});

    const plan = await transaction(async db => {
      const existing = (await db.query('SELECT * FROM activity_plans WHERE id = $1', [id])).rows[0] as ActivityPlan | undefined;
      if (!existing) fail(404, 'Plano de Atividades inexistente.');
      const access = await getActivityPlanAccess(db, actor, existing.workspace_code as WorkspaceCode);
      if (b.status === 'approved' && !access.can_approve) {
        fail(403, 'Apenas o Conselho Diretivo ou administradores podem aprovar o plano.');
      }
      if (!access.can_edit_plan && !(b.status === 'approved' && access.can_approve)) {
        fail(403, 'Sem permissão para editar este Plano de Atividades.');
      }
      const updated = (
        await db.query(
          `UPDATE activity_plans
           SET intro_text = $1,
               strategic_objectives_text = $2,
               main_gains_text = $3,
               final_considerations_text = $4,
               status = COALESCE($5, status),
               approved_by = CASE WHEN $5 = 'approved' THEN $6 ELSE approved_by END,
               approved_at = CASE WHEN $5 = 'approved' THEN NOW() ELSE approved_at END,
               updated_by = $6,
               updated_at = NOW()
           WHERE id = $7
           RETURNING *`,
          [
            b.intro_text ?? existing.intro_text,
            b.strategic_objectives_text ?? existing.strategic_objectives_text,
            b.main_gains_text ?? existing.main_gains_text,
            b.final_considerations_text ?? existing.final_considerations_text,
            b.status ?? null,
            actor.id,
            id,
          ],
        )
      ).rows[0] as ActivityPlan;
      await audit(db, actor.id, 'update', 'activity_plans', id, {status: updated.status});
      return updated;
    });

    return {plan, message: 'Plano atualizado com sucesso.'};
  });

  app.post('/api/activity-plans/:id/items', async r => {
    const actor = requireUser(r);
    const planId = idOf(r);
    const b = activityPlanItemSchema.parse(r.body);

    const item = await transaction(async db => {
      const plan = (await db.query('SELECT * FROM activity_plans WHERE id = $1', [planId])).rows[0] as ActivityPlan | undefined;
      if (!plan) fail(404, 'Plano de Atividades inexistente.');
      const access = await getActivityPlanAccess(db, actor, plan.workspace_code as WorkspaceCode);
      if (!access.can_edit_plan) fail(403, 'Apenas a coordenação da área ou administradores podem adicionar atividades.');

      const created = (
        await db.query(
          `INSERT INTO activity_plan_items(
             plan_id, axis, general_objective, department_unit_id, pe_initiative_code, pe_objective,
             activity, product, indicator, schedule, responsible_id, responsible_label, partner,
             budget_oe, budget_to_mobilize, is_planned, is_priority, execution_status, pct_execution,
             completion_date, evidence, indicator_result, deviation_cause, deviation_description,
             corrective_action, new_deadline, non_execution_reason, notes, period, created_by, updated_by
           ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$30)
           RETURNING *`,
          [
            planId,
            b.axis,
            b.general_objective,
            b.department_unit_id,
            b.pe_initiative_code,
            b.pe_objective,
            b.activity,
            b.product,
            b.indicator,
            b.schedule,
            b.responsible_id,
            b.responsible_label,
            b.partner,
            b.budget_oe,
            b.budget_to_mobilize,
            b.is_planned,
            b.is_priority,
            b.execution_status,
            b.pct_execution,
            b.completion_date,
            b.evidence,
            b.indicator_result,
            b.deviation_cause,
            b.deviation_description,
            b.corrective_action,
            b.new_deadline,
            b.non_execution_reason,
            b.notes,
            b.period,
            actor.id,
          ],
        )
      ).rows[0];
      await audit(db, actor.id, 'create', 'activity_plan_items', created.id, {plan_id: planId, activity: b.activity});
      return normalizeItem(created);
    });

    return {item, message: 'Atividade adicionada ao plano.'};
  });

  app.post('/api/activity-plans/:id/import-excel', async r => {
    const actor = requireUser(r);
    const planId = idOf(r);
    const file = await r.file();
    if (!file) fail(400, 'Selecione um ficheiro Excel (.xlsx).');
    const filename = (file.filename || '').toLowerCase();
    if (!filename.endsWith('.xlsx')) {
      fail(400, 'Formato não suportado. Utilize um ficheiro Excel (.xlsx).');
    }
    const buf = await file.toBuffer();

    const imported = await transaction(async db => {
      const plan = (await db.query('SELECT * FROM activity_plans WHERE id = $1', [planId])).rows[0] as ActivityPlan | undefined;
      if (!plan) fail(404, 'Plano de Atividades inexistente.');
      const access = await getActivityPlanAccess(db, actor, plan.workspace_code as WorkspaceCode);
      if (!access.can_edit_plan) fail(403, 'Apenas a coordenação da área ou administradores podem importar atividades.');

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf as unknown as ArrayBuffer);
      const ws = wb.worksheets.find(s => /respons[aá]vel|atividades|matriz/i.test(s.name)) || wb.worksheets[0];
      if (!ws) fail(400, 'O ficheiro Excel não contém folhas legíveis.');

      const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
      const cellStr = (v: unknown): string => {
        if (v === null || v === undefined) return '';
        if (typeof v === 'object' && v !== null) {
          if ('richText' in v && Array.isArray((v as {richText: Array<{text: string}>}).richText)) {
            return (v as {richText: Array<{text: string}>}).richText.map(t => t.text).join('').trim();
          }
          if ('text' in v) return String((v as {text: unknown}).text ?? '').trim();
          if ('result' in v) return String((v as {result: unknown}).result ?? '').trim();
        }
        return String(v).trim();
      };
      const cellMoney = (v: unknown): number => {
        const raw = cellStr(v).replace(/[^\d.,-]/g, '').replace(/\./g, '').replace(',', '.');
        const n = Number(raw);
        return Number.isFinite(n) && n >= 0 ? n : 0;
      };

      // Localiza linha de cabeçalho nas primeiras 10 linhas
      let headerRowIdx = 1;
      const headers = new Map<string, number>();
      for (let rIdx = 1; rIdx <= Math.min(10, ws.rowCount); rIdx++) {
        const row = ws.getRow(rIdx);
        let hits = 0;
        const candidate = new Map<string, number>();
        row.eachCell((cell, col) => {
          const text = norm(cellStr(cell.value));
          if (!text) return;
          if (/responsavel/.test(text)) { candidate.set('responsible', col); hits++; }
          else if (/eixo/.test(text)) { candidate.set('axis', col); hits++; }
          else if (/departamento|unidade/.test(text)) { candidate.set('unit', col); hits++; }
          else if (/objetivo|iniciativa/.test(text)) { candidate.set('pe_objective', col); hits++; }
          else if (/atividade/.test(text)) { candidate.set('activity', col); hits++; }
          else if (/produto/.test(text)) { candidate.set('product', col); hits++; }
          else if (/indicador/.test(text)) { candidate.set('indicator', col); hits++; }
          else if (/calendario|cronograma|prazo/.test(text)) { candidate.set('schedule', col); hits++; }
          else if (/parceiro/.test(text)) { candidate.set('partner', col); hits++; }
          else if (/orcamento.*oe|^oe$/.test(text)) { candidate.set('budget_oe', col); hits++; }
          else if (/mobilizar/.test(text)) { candidate.set('budget_mob', col); hits++; }
          else if (/observa/.test(text)) { candidate.set('notes', col); hits++; }
        });
        if (hits >= 3) {
          headerRowIdx = rIdx;
          for (const [k, c] of candidate.entries()) headers.set(k, c);
          break;
        }
      }
      if (!headers.size) {
        fail(400, 'Não foi possível identificar as colunas no ficheiro Excel (verifique cabeçalhos como Eixo, Atividade, Produto, Indicador, Responsável).');
      }

      const subunits = await getSubunits(db, plan.workspace_code as WorkspaceCode);
      const users = (await db.query('SELECT id, name FROM users WHERE active AND deleted_at IS NULL')).rows as Array<{id: number; name: string}>;

      const matchUser = (label: string): number | null => {
        const target = norm(label);
        if (!target || /sem responsavel|a confirmar/.test(target)) return null;
        const found = users.find(u => norm(u.name) === target || norm(u.name).includes(target));
        return found ? found.id : null;
      };
      const matchUnit = (label: string): number | null => {
        const target = norm(label);
        if (!target || /em branco/.test(target)) return null;
        const found = subunits.find(u => norm(u.name).includes(target) || target.includes(norm(u.name)));
        return found ? found.id : null;
      };

      let count = 0;
      for (let rIdx = headerRowIdx + 1; rIdx <= ws.rowCount; rIdx++) {
        const row = ws.getRow(rIdx);
        const get = (key: string) => {
          const col = headers.get(key);
          return col ? cellStr(row.getCell(col).value) : '';
        };
        const activity = get('activity') || get('product');
        if (!activity) continue;
        const responsibleLabel = get('responsible');
        const unitLabel = get('unit');
        await db.query(
          `INSERT INTO activity_plan_items(
             plan_id, axis, department_unit_id, pe_objective, activity, product, indicator,
             schedule, responsible_id, responsible_label, partner, budget_oe, budget_to_mobilize,
             is_planned, execution_status, pct_execution, notes, period, created_by, updated_by
           ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,TRUE,'nao_realizada',0,$14,'Anual',$15,$15)`,
          [
            planId,
            get('axis'),
            matchUnit(unitLabel),
            get('pe_objective'),
            activity.slice(0, 2000),
            get('product').slice(0, 2000),
            get('indicator').slice(0, 2000),
            get('schedule').slice(0, 120),
            matchUser(responsibleLabel),
            responsibleLabel.slice(0, 160),
            get('partner').slice(0, 240),
            headers.has('budget_oe') ? cellMoney(row.getCell(headers.get('budget_oe')!).value) : 0,
            headers.has('budget_mob') ? cellMoney(row.getCell(headers.get('budget_mob')!).value) : 0,
            get('notes').slice(0, 4000),
            actor.id,
          ],
        );
        count++;
      }
      await audit(db, actor.id, 'import', 'activity_plan_items', planId, {count, filename});
      return count;
    });

    return {imported, message: `${imported} atividade(s) importada(s) com sucesso.`};
  });

  app.patch('/api/activity-plan-items/:itemId', async r => {
    const actor = requireUser(r);
    const itemId = idOf(r, 'itemId');
    const b = activityPlanItemSchema.parse(r.body);

    const item = await transaction(async db => {
      const existing = (
        await db.query(
          `SELECT i.*, p.workspace_code FROM activity_plan_items i
           JOIN activity_plans p ON p.id = i.plan_id
           WHERE i.id = $1`,
          [itemId],
        )
      ).rows[0];
      if (!existing) fail(404, 'Atividade inexistente.');
      const access = await getActivityPlanAccess(db, actor, existing.workspace_code as WorkspaceCode);
      const isOwn = Number(existing.responsible_id) === actor.id;
      if (!access.can_edit_plan && !isOwn) {
        fail(403, 'Apenas a coordenação ou o responsável pela atividade podem editá-la.');
      }
      const updated = (
        await db.query(
          `UPDATE activity_plan_items
           SET axis=$1, general_objective=$2, department_unit_id=$3, pe_initiative_code=$4, pe_objective=$5,
               activity=$6, product=$7, indicator=$8, schedule=$9, responsible_id=$10, responsible_label=$11,
               partner=$12, budget_oe=$13, budget_to_mobilize=$14, is_planned=$15, is_priority=$16,
               execution_status=$17, pct_execution=$18, completion_date=$19, evidence=$20,
               indicator_result=$21, deviation_cause=$22, deviation_description=$23, corrective_action=$24,
               new_deadline=$25, non_execution_reason=$26, notes=$27, period=$28, updated_by=$29, updated_at=NOW()
           WHERE id=$30
           RETURNING *`,
          [
            access.can_edit_plan ? b.axis : existing.axis,
            access.can_edit_plan ? b.general_objective : existing.general_objective,
            access.can_edit_plan ? b.department_unit_id : existing.department_unit_id,
            access.can_edit_plan ? b.pe_initiative_code : existing.pe_initiative_code,
            access.can_edit_plan ? b.pe_objective : existing.pe_objective,
            access.can_edit_plan ? b.activity : existing.activity,
            access.can_edit_plan ? b.product : existing.product,
            access.can_edit_plan ? b.indicator : existing.indicator,
            access.can_edit_plan ? b.schedule : existing.schedule,
            access.can_edit_plan ? b.responsible_id : existing.responsible_id,
            access.can_edit_plan ? b.responsible_label : existing.responsible_label,
            access.can_edit_plan ? b.partner : existing.partner,
            access.can_edit_plan ? b.budget_oe : existing.budget_oe,
            access.can_edit_plan ? b.budget_to_mobilize : existing.budget_to_mobilize,
            access.can_edit_plan ? b.is_planned : existing.is_planned,
            access.can_edit_plan ? b.is_priority : existing.is_priority,
            b.execution_status,
            b.pct_execution,
            b.completion_date,
            b.evidence,
            b.indicator_result,
            b.deviation_cause,
            b.deviation_description,
            b.corrective_action,
            b.new_deadline,
            b.non_execution_reason,
            b.notes,
            access.can_edit_plan ? b.period : existing.period,
            actor.id,
            itemId,
          ],
        )
      ).rows[0];
      await audit(db, actor.id, 'update', 'activity_plan_items', itemId, {execution_status: b.execution_status, pct_execution: b.pct_execution});
      return normalizeItem(updated);
    });

    return {item, message: 'Atividade atualizada.'};
  });

  app.delete('/api/activity-plan-items/:itemId', async r => {
    const actor = requireUser(r);
    const itemId = idOf(r, 'itemId');
    await transaction(async db => {
      const existing = (
        await db.query(
          `SELECT i.id, p.workspace_code FROM activity_plan_items i
           JOIN activity_plans p ON p.id = i.plan_id
           WHERE i.id = $1`,
          [itemId],
        )
      ).rows[0];
      if (!existing) fail(404, 'Atividade inexistente.');
      const access = await getActivityPlanAccess(db, actor, existing.workspace_code as WorkspaceCode);
      if (!access.can_edit_plan) fail(403, 'Apenas a coordenação da área ou administradores podem eliminar atividades.');
      await db.query('DELETE FROM activity_plan_items WHERE id = $1', [itemId]);
      await audit(db, actor.id, 'delete', 'activity_plan_items', itemId, {});
    });
    return {message: 'Atividade eliminada.'};
  });

  app.post('/api/activity-plans/:id/events', async r => {
    const actor = requireUser(r);
    const planId = idOf(r);
    const b = activityPlanEventSchema.parse(r.body);
    const event = await transaction(async db => {
      const plan = (await db.query('SELECT * FROM activity_plans WHERE id = $1', [planId])).rows[0] as ActivityPlan | undefined;
      if (!plan) fail(404, 'Plano de Atividades inexistente.');
      const access = await getActivityPlanAccess(db, actor, plan.workspace_code as WorkspaceCode);
      if (!access.can_edit_plan) fail(403, 'Apenas a coordenação da área ou administradores podem registar eventos.');
      const created = (
        await db.query(
          `INSERT INTO activity_plan_events(plan_id, title, event_type, period, event_date, participants, notes, created_by)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
          [planId, b.title, b.event_type, b.period, b.event_date, b.participants, b.notes, actor.id],
        )
      ).rows[0] as ActivityPlanEvent;
      await audit(db, actor.id, 'create', 'activity_plan_events', created.id, {plan_id: planId, title: b.title});
      return created;
    });
    return {event, message: 'Evento registado.'};
  });

  app.patch('/api/activity-plan-events/:eventId', async r => {
    const actor = requireUser(r);
    const eventId = idOf(r, 'eventId');
    const b = activityPlanEventSchema.parse(r.body);
    const event = await transaction(async db => {
      const existing = (
        await db.query(
          `SELECT e.id, p.workspace_code FROM activity_plan_events e
           JOIN activity_plans p ON p.id = e.plan_id
           WHERE e.id = $1`,
          [eventId],
        )
      ).rows[0];
      if (!existing) fail(404, 'Evento inexistente.');
      const access = await getActivityPlanAccess(db, actor, existing.workspace_code as WorkspaceCode);
      if (!access.can_edit_plan) fail(403, 'Apenas a coordenação da área ou administradores podem editar eventos.');
      const updated = (
        await db.query(
          `UPDATE activity_plan_events
           SET title=$1, event_type=$2, period=$3, event_date=$4, participants=$5, notes=$6, updated_at=NOW()
           WHERE id=$7 RETURNING *`,
          [b.title, b.event_type, b.period, b.event_date, b.participants, b.notes, eventId],
        )
      ).rows[0] as ActivityPlanEvent;
      await audit(db, actor.id, 'update', 'activity_plan_events', eventId, {title: b.title});
      return updated;
    });
    return {event, message: 'Evento atualizado.'};
  });

  app.delete('/api/activity-plan-events/:eventId', async r => {
    const actor = requireUser(r);
    const eventId = idOf(r, 'eventId');
    await transaction(async db => {
      const existing = (
        await db.query(
          `SELECT e.id, p.workspace_code FROM activity_plan_events e
           JOIN activity_plans p ON p.id = e.plan_id
           WHERE e.id = $1`,
          [eventId],
        )
      ).rows[0];
      if (!existing) fail(404, 'Evento inexistente.');
      const access = await getActivityPlanAccess(db, actor, existing.workspace_code as WorkspaceCode);
      if (!access.can_edit_plan) fail(403, 'Apenas a coordenação da área ou administradores podem eliminar eventos.');
      await db.query('DELETE FROM activity_plan_events WHERE id = $1', [eventId]);
      await audit(db, actor.id, 'delete', 'activity_plan_events', eventId, {});
    });
    return {message: 'Evento eliminado.'};
  });

  app.post('/api/activity-plans/:id/indicators', async r => {
    const actor = requireUser(r);
    const planId = idOf(r);
    const b = activityPlanIndicatorSchema.parse(r.body);
    const indicator = await transaction(async db => {
      const plan = (await db.query('SELECT * FROM activity_plans WHERE id = $1', [planId])).rows[0] as ActivityPlan | undefined;
      if (!plan) fail(404, 'Plano de Atividades inexistente.');
      const access = await getActivityPlanAccess(db, actor, plan.workspace_code as WorkspaceCode);
      if (!access.can_edit_plan) fail(403, 'Apenas a coordenação da área ou administradores podem criar indicadores.');
      const created = (
        await db.query(
          `INSERT INTO activity_plan_indicators(
             plan_id, title, unit, target_annual,
             m1, m2, m3, m4, m5, m6, m7, m8, m9, m10, m11, m12,
             notes, created_by, updated_by
           ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$18)
           RETURNING *`,
          [
            planId, b.title, b.unit, b.target_annual,
            b.m1, b.m2, b.m3, b.m4, b.m5, b.m6,
            b.m7, b.m8, b.m9, b.m10, b.m11, b.m12,
            b.notes, actor.id,
          ],
        )
      ).rows[0];
      await audit(db, actor.id, 'create', 'activity_plan_indicators', created.id, {plan_id: planId, title: b.title});
      return normalizeIndicator(created);
    });
    return {indicator, message: 'Indicador mensal adicionado.'};
  });

  app.patch('/api/activity-plan-indicators/:indicatorId', async r => {
    const actor = requireUser(r);
    const indicatorId = idOf(r, 'indicatorId');
    const b = activityPlanIndicatorSchema.parse(r.body);
    const indicator = await transaction(async db => {
      const existing = (
        await db.query(
          `SELECT ind.id, p.workspace_code FROM activity_plan_indicators ind
           JOIN activity_plans p ON p.id = ind.plan_id
           WHERE ind.id = $1`,
          [indicatorId],
        )
      ).rows[0];
      if (!existing) fail(404, 'Indicador inexistente.');
      const access = await getActivityPlanAccess(db, actor, existing.workspace_code as WorkspaceCode);
      if (!access.can_edit_plan) fail(403, 'Apenas a coordenação da área ou administradores podem editar indicadores.');
      const updated = (
        await db.query(
          `UPDATE activity_plan_indicators
           SET title=$1, unit=$2, target_annual=$3,
               m1=$4, m2=$5, m3=$6, m4=$7, m5=$8, m6=$9,
               m7=$10, m8=$11, m9=$12, m10=$13, m11=$14, m12=$15,
               notes=$16, updated_by=$17, updated_at=NOW()
           WHERE id=$18 RETURNING *`,
          [
            b.title, b.unit, b.target_annual,
            b.m1, b.m2, b.m3, b.m4, b.m5, b.m6,
            b.m7, b.m8, b.m9, b.m10, b.m11, b.m12,
            b.notes, actor.id, indicatorId,
          ],
        )
      ).rows[0];
      await audit(db, actor.id, 'update', 'activity_plan_indicators', indicatorId, {title: b.title});
      return normalizeIndicator(updated);
    });
    return {indicator, message: 'Indicador mensal atualizado.'};
  });

  app.delete('/api/activity-plan-indicators/:indicatorId', async r => {
    const actor = requireUser(r);
    const indicatorId = idOf(r, 'indicatorId');
    await transaction(async db => {
      const existing = (
        await db.query(
          `SELECT ind.id, p.workspace_code FROM activity_plan_indicators ind
           JOIN activity_plans p ON p.id = ind.plan_id
           WHERE ind.id = $1`,
          [indicatorId],
        )
      ).rows[0];
      if (!existing) fail(404, 'Indicador inexistente.');
      const access = await getActivityPlanAccess(db, actor, existing.workspace_code as WorkspaceCode);
      if (!access.can_edit_plan) fail(403, 'Apenas a coordenação da área ou administradores podem eliminar indicadores.');
      await db.query('DELETE FROM activity_plan_indicators WHERE id = $1', [indicatorId]);
      await audit(db, actor.id, 'delete', 'activity_plan_indicators', indicatorId, {});
    });
    return {message: 'Indicador mensal eliminado.'};
  });

  // PDF Oficial — Plano de Atividades
  app.get('/api/activity-plans/:id/plan.pdf', async (r, reply) => {
    const actor = requireUser(r);
    const planId = idOf(r);
    const q = z.object({inline: z.string().optional()}).parse(r.query);
    const plan = (await pool.query('SELECT * FROM activity_plans WHERE id = $1', [planId])).rows[0] as ActivityPlan | undefined;
    if (!plan) fail(404, 'Plano de Atividades inexistente.');
    const access = await getActivityPlanAccess(pool, actor, plan.workspace_code as WorkspaceCode);
    if (!access.can_read) fail(403, 'Sem permissão para exportar este documento.');

    const {items} = await fetchPlanBundle(pool, plan);
    const wsName = workspaceCatalog[plan.workspace_code as WorkspaceCode]?.name || plan.workspace_code;
    const {doc, margin, finish} = createLetterheadPdf({serviceSubtitle: wsName});
    const contentWidth = doc.page.width - margin * 2;

    doc.font('Helvetica-Bold').fontSize(15).fillColor('#0F3A52')
      .text(`PLANO DE ATIVIDADES ${plan.year}`, margin, doc.y, {width: contentWidth, align: 'center'});
    doc.moveDown(0.3).font('Helvetica').fontSize(9.5).fillColor('#475569')
      .text(`${wsName} · Estado: ${activityPlanStatusLabels[plan.status]} · Emitido em ${formatLongDatePt()}`, margin, doc.y, {width: contentWidth, align: 'center'});
    doc.moveDown(1);

    const totalOE = items.reduce((s, i) => s + Number(i.budget_oe || 0), 0);
    const totalMob = items.reduce((s, i) => s + Number(i.budget_to_mobilize || 0), 0);
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a')
      .text(`Resumo: ${items.length} atividade(s) · Orçamento OE: ${fmtMoney(totalOE)} · A mobilizar: ${fmtMoney(totalMob)}`, margin, doc.y, {width: contentWidth});
    doc.moveDown(1.0);

    const grouped = new Map<string, ActivityPlanItem[]>();
    for (const item of items) {
      const key = item.axis?.trim() || 'Sem eixo definido';
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(item);
    }

    if (!grouped.size) {
      doc.font('Helvetica-Oblique').fontSize(9.5).fillColor('#64748b').text('Sem atividades registadas para este ano.', margin, doc.y);
    } else {
      for (const [axis, axisItems] of grouped.entries()) {
        ensureRoom(doc, 72, margin);
        const barY = doc.y;
        doc.rect(margin, barY, contentWidth, 22).fill('#EAF2F7');
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#0F3A52')
          .text(axis, margin + 10, barY + 6, {width: contentWidth - 20});
        doc.y = barY + 30;

        for (const item of axisItems) {
          ensureRoom(doc, 78, margin);
          const startY = doc.y;
          doc.font('Helvetica-Bold').fontSize(9.2).fillColor('#0f172a')
            .text(`${item.activity}${item.is_planned ? '' : ' (Não programada)'}`, margin, startY, {width: contentWidth});
          const metaParts = [
            item.department_unit_name ? `Unidade: ${item.department_unit_name}` : '',
            item.period ? `Período: ${item.period}` : '',
            item.schedule ? `Cronograma: ${item.schedule}` : '',
            item.responsible_name ? `Responsável: ${item.responsible_name}` : '',
          ].filter(Boolean);
          if (metaParts.length) {
            doc.font('Helvetica').fontSize(8).fillColor('#475569').text(metaParts.join(' · '), margin, doc.y + 2, {width: contentWidth});
          }
          if (item.product) {
            doc.font('Helvetica').fontSize(8.2).fillColor('#1e293b').text(`Produto: ${item.product}`, margin, doc.y + 2, {width: contentWidth});
          }
          if (item.indicator) {
            doc.font('Helvetica').fontSize(8.2).fillColor('#1e293b').text(`Indicador: ${item.indicator}`, margin, doc.y + 1, {width: contentWidth});
          }
          if (item.partner || item.budget_oe > 0 || item.budget_to_mobilize > 0) {
            doc.font('Helvetica').fontSize(8).fillColor('#334155').text(
              [
                item.partner ? `Parceiro: ${item.partner}` : '',
                `OE: ${fmtMoney(item.budget_oe)}`,
                `A mobilizar: ${fmtMoney(item.budget_to_mobilize)}`,
              ].filter(Boolean).join(' · '),
              margin,
              doc.y + 1,
              {width: contentWidth},
            );
          }
          doc.moveDown(0.35);
          doc.moveTo(margin, doc.y).lineTo(margin + contentWidth, doc.y).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
          doc.moveDown(0.45);
        }
      }
    }

    const buffer = await finish();
    const disposition = q.inline === '1' ? 'inline' : 'attachment';
    return reply
      .header('Content-Type', 'application/pdf')
      .header('Content-Disposition', `${disposition}; filename="Plano-Atividades-${plan.workspace_code}-${plan.year}.pdf"`)
      .send(buffer);
  });

  // PDF Oficial — Relatório de Atividades & Autoavaliação
  app.get('/api/activity-plans/:id/report.pdf', async (r, reply) => {
    const actor = requireUser(r);
    const planId = idOf(r);
    const q = z.object({
      inline: z.string().optional(),
      period: z.enum(activityPeriods).optional(),
    }).parse(r.query);
    const period: ActivityPeriod = q.period ?? 'Anual';

    const plan = (await pool.query('SELECT * FROM activity_plans WHERE id = $1', [planId])).rows[0] as ActivityPlan | undefined;
    if (!plan) fail(404, 'Plano de Atividades inexistente.');
    const access = await getActivityPlanAccess(pool, actor, plan.workspace_code as WorkspaceCode);
    if (!access.can_read) fail(403, 'Sem permissão para exportar este documento.');

    const {items, events} = await fetchPlanBundle(pool, plan);
    const evalData = computeAutoEvaluation(items, period);
    const scopedEvents = period === 'Anual' ? events : events.filter(e => e.period === period);
    const wsName = workspaceCatalog[plan.workspace_code as WorkspaceCode]?.name || plan.workspace_code;

    const {doc, margin, finish} = createLetterheadPdf({serviceSubtitle: wsName});
    const contentWidth = doc.page.width - margin * 2;

    doc.font('Helvetica-Bold').fontSize(15).fillColor('#0F3A52')
      .text(`RELATÓRIO DE ATIVIDADES ${plan.year}`, margin, doc.y, {width: contentWidth, align: 'center'});
    doc.moveDown(0.3).font('Helvetica').fontSize(9.5).fillColor('#475569')
      .text(`${wsName} · Período: ${activityPeriodLabels[period]} · Emitido em ${formatLongDatePt()}`, margin, doc.y, {width: contentWidth, align: 'center'});
    doc.moveDown(1);

    const writeSection = (title: string, body: string) => {
      ensureRoom(doc, 64, margin);
      doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F3A52').text(title, margin, doc.y, {width: contentWidth});
      doc.moveTo(margin, doc.y + 2).lineTo(margin + contentWidth, doc.y + 2).strokeColor('#cbd5e1').lineWidth(0.6).stroke();
      doc.moveDown(0.45);
      doc.font('Helvetica').fontSize(9.2).fillColor('#1e293b')
        .text(body.trim() || 'Não preenchido.', margin, doc.y, {width: contentWidth, lineGap: 2});
      doc.moveDown(0.8);
    };

    writeSection('1. Contextualização', plan.intro_text);
    writeSection('2. Objetivos Estratégicos', plan.strategic_objectives_text);

    // 3. Autoavaliação
    ensureRoom(doc, 130, margin);
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F3A52').text('3. Autoavaliação e Balanço', margin, doc.y, {width: contentWidth});
    doc.moveTo(margin, doc.y + 2).lineTo(margin + contentWidth, doc.y + 2).strokeColor('#cbd5e1').lineWidth(0.6).stroke();
    doc.moveDown(0.5);

    const rows: Array<[string, string, string]> = [
      ['Realizada (programada)', String(evalData.realizada), `${evalData.realizada_pct}%`],
      ['Em curso', String(evalData.em_curso), `${evalData.em_curso_pct}%`],
      ['Não realizada', String(evalData.nao_realizada), `${evalData.nao_realizada_pct}%`],
      ['Realizada não programada *', String(evalData.realizada_nao_programada), '—'],
      ['Total programado (base de cálculo)', String(evalData.total_planned), `${evalData.pct_global}% realização`],
    ];
    for (const [idx, [label, count, pct]] of rows.entries()) {
      ensureRoom(doc, 22, margin);
      const y = doc.y;
      if (idx === rows.length - 1) doc.rect(margin, y - 2, contentWidth, 18).fill('#EAF2F7');
      else if (idx % 2 === 1) doc.rect(margin, y - 2, contentWidth, 18).fill('#F8FAFC');
      doc.font(idx === rows.length - 1 ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor('#0f172a')
        .text(label, margin + 8, y + 2, {width: contentWidth * 0.6})
        .text(count, margin + contentWidth * 0.62, y + 2, {width: 60, align: 'right'})
        .text(pct, margin + contentWidth * 0.78, y + 2, {width: contentWidth * 0.2, align: 'right'});
      doc.y = y + 18;
    }
    doc.font('Helvetica-Oblique').fontSize(7.8).fillColor('#64748b')
      .text('* As atividades realizadas não programadas não entram no denominador do cálculo percentual.', margin, doc.y + 3, {width: contentWidth});
    doc.moveDown(0.8);

    const writeItemList = (title: string, list: ActivityPlanItem[], showReason = false) => {
      ensureRoom(doc, 48, margin);
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#0F3A52').text(`${title} (${list.length})`, margin, doc.y, {width: contentWidth});
      doc.moveDown(0.25);
      if (!list.length) {
        doc.font('Helvetica-Oblique').fontSize(8.8).fillColor('#64748b').text('Sem registos neste estado.', margin, doc.y);
      } else {
        for (const item of list) {
          ensureRoom(doc, 30, margin);
          const line = `• ${item.product || item.activity}${!item.is_planned ? ' (Não programada)' : ''}`;
          doc.font('Helvetica').fontSize(8.8).fillColor('#1e293b').text(line, margin + 6, doc.y, {width: contentWidth - 6});
          if (showReason && item.non_execution_reason) {
            doc.font('Helvetica-Oblique').fontSize(8).fillColor('#9a3412').text(`  Motivo: ${item.non_execution_reason}`, margin + 12, doc.y, {width: contentWidth - 12});
          } else if (item.indicator_result) {
            doc.font('Helvetica').fontSize(8).fillColor('#475569').text(`  Resultado: ${item.indicator_result}`, margin + 12, doc.y, {width: contentWidth - 12});
          }
          doc.moveDown(0.15);
        }
      }
      doc.moveDown(0.5);
    };

    writeItemList('Produtos realizados', evalData.products_realized);
    writeItemList('Produtos em curso', evalData.products_in_progress);
    writeItemList('Produtos não realizados', evalData.products_not_realized, true);

    // 4. Eventos e capacitações
    ensureRoom(doc, 54, margin);
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#0F3A52').text(`4. Eventos e Capacitações (${scopedEvents.length})`, margin, doc.y, {width: contentWidth});
    doc.moveTo(margin, doc.y + 2).lineTo(margin + contentWidth, doc.y + 2).strokeColor('#cbd5e1').lineWidth(0.6).stroke();
    doc.moveDown(0.4);
    if (!scopedEvents.length) {
      doc.font('Helvetica-Oblique').fontSize(8.8).fillColor('#64748b').text('Sem eventos registados neste período.', margin, doc.y);
    } else {
      for (const ev of scopedEvents) {
        ensureRoom(doc, 26, margin);
        doc.font('Helvetica-Bold').fontSize(8.8).fillColor('#0f172a')
          .text(`• ${ev.title} (${ev.event_type})`, margin + 6, doc.y, {width: contentWidth - 6});
        const evMeta = [
          ev.event_date ? fmtDate(ev.event_date) : '',
          ev.period,
          ev.participants !== null ? `${ev.participants} participantes` : '',
        ].filter(Boolean).join(' · ');
        if (evMeta) doc.font('Helvetica').fontSize(8).fillColor('#475569').text(`  ${evMeta}`, margin + 12, doc.y, {width: contentWidth - 12});
        doc.moveDown(0.15);
      }
    }
    doc.moveDown(0.6);

    writeSection('5. Principais Ganhos', plan.main_gains_text);
    writeSection('6. Considerações Finais', plan.final_considerations_text);

    // Nota de estado
    doc.font('Helvetica-Oblique').fontSize(8).fillColor('#64748b')
      .text(`Estado do plano: ${activityPlanStatusLabels[plan.status]} · Estados de execução: ${Object.values(activityExecutionStatusLabels).join(', ')}.`, margin, doc.y, {width: contentWidth});

    const buffer = await finish();
    const disposition = q.inline === '1' ? 'inline' : 'attachment';
    return reply
      .header('Content-Type', 'application/pdf')
      .header('Content-Disposition', `${disposition}; filename="Relatorio-Atividades-${plan.workspace_code}-${plan.year}-${period}.pdf"`)
      .send(buffer);
  });

  // Exportação Excel (.xlsx) — Plano de Atividades
  app.get('/api/activity-plans/:id/export.xlsx', async (r, reply) => {
    const actor = requireUser(r);
    const planId = idOf(r);
    const plan = (await pool.query('SELECT * FROM activity_plans WHERE id = $1', [planId])).rows[0] as ActivityPlan | undefined;
    if (!plan) fail(404, 'Plano de Atividades inexistente.');
    const access = await getActivityPlanAccess(pool, actor, plan.workspace_code as WorkspaceCode);
    if (!access.can_read) fail(403, 'Sem permissão para exportar este documento.');

    const {items, events, indicators} = await fetchPlanBundle(pool, plan);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Atividades');
    ws.addRow([
      'Responsável', 'Eixo', 'Unidade / Departamento', 'Código PE', 'Atividade', 'Produto',
      'Indicador', 'Período', 'Cronograma', 'Parceiro', 'Prioritária', 'Estado', '% Execução',
      'Data conclusão', 'Evidência', 'Causa desvio', 'Ação corretiva', 'Novo prazo',
      'Orçamento OE (CVE)', 'A mobilizar (CVE)', 'Observações',
    ]);
    ws.getRow(1).font = {bold: true};
    for (const i of items) {
      ws.addRow([
        i.responsible_name || i.responsible_label || '',
        i.axis, i.department_unit_name || '', i.pe_initiative_code || '', i.activity, i.product,
        i.indicator, i.period, i.schedule, i.partner, i.is_priority ? 'Sim' : 'Não',
        activityExecutionStatusLabels[i.execution_status] || i.execution_status,
        Number(i.pct_execution || 0), i.completion_date || '', i.evidence || '',
        i.deviation_cause || '', i.corrective_action || '', i.new_deadline || '',
        Number(i.budget_oe || 0), Number(i.budget_to_mobilize || 0), i.notes || '',
      ]);
    }
    const wsInd = wb.addWorksheet('Indicadores Mensais');
    wsInd.addRow(['Indicador', 'Unidade', 'Meta anual', 'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez', 'Notas']);
    wsInd.getRow(1).font = {bold: true};
    for (const ind of indicators) {
      wsInd.addRow([ind.title, ind.unit, ind.target_annual ?? '', ind.m1, ind.m2, ind.m3, ind.m4, ind.m5, ind.m6, ind.m7, ind.m8, ind.m9, ind.m10, ind.m11, ind.m12, ind.notes]);
    }
    const wsEv = wb.addWorksheet('Eventos');
    wsEv.addRow(['Título', 'Tipo', 'Período', 'Data', 'Participantes', 'Notas']);
    wsEv.getRow(1).font = {bold: true};
    for (const ev of events) {
      wsEv.addRow([ev.title, ev.event_type, ev.period, ev.event_date || '', ev.participants ?? '', ev.notes]);
    }
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    return reply
      .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', `attachment; filename="Plano-Atividades-${plan.workspace_code}-${plan.year}.xlsx"`)
      .send(buf);
  });
}
