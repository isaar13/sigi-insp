import type {FastifyInstance} from 'fastify';
import ExcelJS from 'exceljs';
import {pool} from '../../../packages/database/index.js';
import {
  computeAreaSummary,
  computeDeadlineStatus,
  computeIndicatorSemaphore,
  incActivitySchema,
  incChangeLogSchema,
  incIndicatorSchema,
  type IncActivity,
  type IncIndicator,
  type IncRefYear,
} from '../../../packages/shared/inc-strategic.js';
import {createLetterheadPdf} from './pdf-letterhead.js';

const fmtMoney = (v: number) => `${Math.round(Number(v || 0)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} CVE`;

const toIsoDate = (val: unknown): string | null => {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  if (!s) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const pt = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (pt) return `${pt[3]}-${pt[2].padStart(2, '0')}-${pt[1].padStart(2, '0')}`;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return null;
};

const toNum = (val: unknown): number | null => {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'object' && val && 'result' in val) {
    return toNum((val as {result: unknown}).result);
  }
  const cleaned = String(val).trim().replace(/\s/g, '').replace('%', '').replace(',', '.');
  if (!cleaned || cleaned === '—' || cleaned === '-') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
};

const cellStr = (cell: ExcelJS.Cell): string => {
  const v = cell.value;
  if (v === null || v === undefined) return '';
  if (typeof v === 'object' && 'result' in v) {
    return v.result === null || v.result === undefined ? '' : String(v.result).trim();
  }
  if (typeof v === 'object' && 'richText' in v && Array.isArray(v.richText)) {
    return v.richText.map(r => r.text).join('').trim();
  }
  return String(cell.text || '').trim();
};

const cellDate = (cell: ExcelJS.Cell): string | null => {
  const v = cell.value;
  if (v instanceof Date) return toIsoDate(v);
  if (typeof v === 'object' && v && 'result' in v) return toIsoDate((v as {result: unknown}).result);
  return toIsoDate(cell.text);
};

const cellNum = (cell: ExcelJS.Cell): number | null => {
  const v = cell.value;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'object' && v && 'result' in v) return toNum((v as {result: unknown}).result);
  return toNum(cell.text);
};

function normalizeActivity(row: Record<string, any>): IncActivity {
  return {
    ...row,
    start_month: row.start_month === null ? null : Number(row.start_month),
    end_month: row.end_month === null ? null : Number(row.end_month),
    planned_start_date: row.planned_start_date ? String(row.planned_start_date).slice(0, 10) : null,
    planned_end_date: row.planned_end_date ? String(row.planned_end_date).slice(0, 10) : null,
    completion_date: row.completion_date ? String(row.completion_date).slice(0, 10) : null,
    pct_execution: Number(row.pct_execution || 0),
    is_priority: Boolean(row.is_priority),
    budget_planned: Number(row.budget_planned || 0),
    amount_mobilized: Number(row.amount_mobilized || 0),
    amount_executed: Number(row.amount_executed || 0),
  } as IncActivity;
}

function normalizeIndicator(row: Record<string, any>): IncIndicator {
  const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    ...row,
    target_final_value: numOrNull(row.target_final_value),
    baseline_value: numOrNull(row.baseline_value),
    baseline_year: numOrNull(row.baseline_year),
    target_2023: numOrNull(row.target_2023),
    target_2024: numOrNull(row.target_2024),
    target_2025: numOrNull(row.target_2025),
    target_2026: numOrNull(row.target_2026),
    target_2027: numOrNull(row.target_2027),
    actual_2023: numOrNull(row.actual_2023),
    actual_2024: numOrNull(row.actual_2024),
    actual_2025: numOrNull(row.actual_2025),
    actual_2026: numOrNull(row.actual_2026),
    actual_2027: numOrNull(row.actual_2027),
  } as IncIndicator;
}

function canWriteInc(user: any): boolean {
  if (!user) return false;
  if (user.roles?.includes('admin')) return true;
  if (user.roles?.includes('manager')) return true;
  return Boolean(user.workspace_codes?.includes('vigilancia') || user.workspace_codes?.includes('conselho'));
}

export async function importIncWorkbook(wb: ExcelJS.Workbook, userId: number | null) {
  let activitiesImported = 0;
  let indicatorsImported = 0;
  let changesImported = 0;

  const matriz = wb.getWorksheet('Matriz_Atividades');
  if (matriz) {
    for (let r = 5; r <= matriz.rowCount; r++) {
      const row = matriz.getRow(r);
      const code = cellStr(row.getCell(1));
      const activityText = cellStr(row.getCell(7));
      if (!code || !activityText) continue;

      const rawPct = cellNum(row.getCell(19));
      let pct = 0;
      if (rawPct !== null) {
        pct = rawPct <= 1 && rawPct > 0 ? Math.round(rawPct * 100) : Math.round(rawPct);
        pct = Math.max(0, Math.min(100, pct));
      }
      const rawStatus = cellStr(row.getCell(18));
      const status = rawStatus || (pct >= 100 ? 'Concluída' : pct > 0 ? 'Em curso' : 'Não iniciada');
      const prioStr = cellStr(row.getCell(28)).toLowerCase();
      const isPriority = prioStr === 'sim' || prioStr === 's' || prioStr === 'true' || prioStr === '1';

      await pool.query(
        `INSERT INTO inc_activities (
          code, area, oe_code, strategic_objective, specific_objective, activity_type,
          activity_text, plan_responsible_partners, lead_entity, focal_point, resources_needed,
          plan_deadline_text, start_month, end_month, nature, planned_start_date, planned_end_date,
          status, pct_execution, completion_date, evidence, deviation_cause, deviation_description,
          corrective_action, new_deadline_month, reprogramming_approved, is_priority,
          budget_planned, funding_source, amount_mobilized, amount_executed,
          related_activities, ma_alert, notes, updated_by, updated_at
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,now()
        )
        ON CONFLICT (code) DO UPDATE SET
          area=EXCLUDED.area, oe_code=EXCLUDED.oe_code, strategic_objective=EXCLUDED.strategic_objective,
          specific_objective=EXCLUDED.specific_objective, activity_type=EXCLUDED.activity_type,
          activity_text=EXCLUDED.activity_text, plan_responsible_partners=EXCLUDED.plan_responsible_partners,
          lead_entity=EXCLUDED.lead_entity, focal_point=EXCLUDED.focal_point, resources_needed=EXCLUDED.resources_needed,
          plan_deadline_text=EXCLUDED.plan_deadline_text, start_month=EXCLUDED.start_month, end_month=EXCLUDED.end_month,
          nature=EXCLUDED.nature, planned_start_date=EXCLUDED.planned_start_date, planned_end_date=EXCLUDED.planned_end_date,
          status=EXCLUDED.status, pct_execution=EXCLUDED.pct_execution, completion_date=EXCLUDED.completion_date,
          evidence=EXCLUDED.evidence, deviation_cause=EXCLUDED.deviation_cause,
          deviation_description=EXCLUDED.deviation_description, corrective_action=EXCLUDED.corrective_action,
          new_deadline_month=EXCLUDED.new_deadline_month, reprogramming_approved=EXCLUDED.reprogramming_approved,
          is_priority=EXCLUDED.is_priority, budget_planned=EXCLUDED.budget_planned,
          funding_source=EXCLUDED.funding_source, amount_mobilized=EXCLUDED.amount_mobilized,
          amount_executed=EXCLUDED.amount_executed, related_activities=EXCLUDED.related_activities,
          ma_alert=EXCLUDED.ma_alert, notes=EXCLUDED.notes, updated_by=EXCLUDED.updated_by, updated_at=now()`,
        [
          code.slice(0, 40),
          cellStr(row.getCell(2)),
          cellStr(row.getCell(3)),
          cellStr(row.getCell(4)),
          cellStr(row.getCell(5)),
          cellStr(row.getCell(6)),
          activityText,
          cellStr(row.getCell(8)),
          cellStr(row.getCell(9)),
          cellStr(row.getCell(10)),
          cellStr(row.getCell(11)),
          cellStr(row.getCell(12)),
          cellNum(row.getCell(13)) ? Math.round(cellNum(row.getCell(13))!) : null,
          cellNum(row.getCell(14)) ? Math.round(cellNum(row.getCell(14))!) : null,
          cellStr(row.getCell(15)) || 'Pontual',
          cellDate(row.getCell(16)),
          cellDate(row.getCell(17)),
          status,
          pct,
          cellDate(row.getCell(20)),
          cellStr(row.getCell(21)),
          cellStr(row.getCell(23)),
          cellStr(row.getCell(24)),
          cellStr(row.getCell(25)),
          cellStr(row.getCell(26)),
          cellStr(row.getCell(27)),
          isPriority,
          Math.max(0, cellNum(row.getCell(29)) || 0),
          cellStr(row.getCell(30)),
          Math.max(0, cellNum(row.getCell(31)) || 0),
          Math.max(0, cellNum(row.getCell(32)) || 0),
          cellStr(row.getCell(34)),
          cellStr(row.getCell(35)),
          cellStr(row.getCell(36)),
          userId,
        ],
      );
      activitiesImported++;
    }
  }

  const ficha = wb.getWorksheet('Ficha_Indicadores');
  if (ficha) {
    for (let r = 5; r <= ficha.rowCount; r++) {
      const row = ficha.getRow(r);
      const code = cellStr(row.getCell(1));
      const title = cellStr(row.getCell(4)) || cellStr(row.getCell(5));
      if (!code || !title) continue;

      await pool.query(
        `INSERT INTO inc_indicators (
          code, area, oe_code, title, original_title, origin, level, measure_type,
          numerator_def, denominator_def, target_final_text, target_final_value,
          baseline_value, baseline_year,
          target_2023, target_2024, target_2025, target_2026, target_2027,
          actual_2023, actual_2024, actual_2025, actual_2026, actual_2027,
          responsible, data_source, frequency, disaggregation, related_activity_codes,
          original_issues, period_analysis, actions_to_reach_target, updated_by, updated_at
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,now()
        )
        ON CONFLICT (code) DO UPDATE SET
          area=EXCLUDED.area, oe_code=EXCLUDED.oe_code, title=EXCLUDED.title,
          original_title=EXCLUDED.original_title, origin=EXCLUDED.origin, level=EXCLUDED.level,
          measure_type=EXCLUDED.measure_type, numerator_def=EXCLUDED.numerator_def,
          denominator_def=EXCLUDED.denominator_def, target_final_text=EXCLUDED.target_final_text,
          target_final_value=EXCLUDED.target_final_value, baseline_value=EXCLUDED.baseline_value,
          baseline_year=EXCLUDED.baseline_year,
          target_2023=EXCLUDED.target_2023, target_2024=EXCLUDED.target_2024,
          target_2025=EXCLUDED.target_2025, target_2026=EXCLUDED.target_2026, target_2027=EXCLUDED.target_2027,
          actual_2023=EXCLUDED.actual_2023, actual_2024=EXCLUDED.actual_2024,
          actual_2025=EXCLUDED.actual_2025, actual_2026=EXCLUDED.actual_2026, actual_2027=EXCLUDED.actual_2027,
          responsible=EXCLUDED.responsible, data_source=EXCLUDED.data_source,
          frequency=EXCLUDED.frequency, disaggregation=EXCLUDED.disaggregation,
          related_activity_codes=EXCLUDED.related_activity_codes, original_issues=EXCLUDED.original_issues,
          period_analysis=EXCLUDED.period_analysis, actions_to_reach_target=EXCLUDED.actions_to_reach_target,
          updated_by=EXCLUDED.updated_by, updated_at=now()`,
        [
          code.slice(0, 40),
          cellStr(row.getCell(2)),
          cellStr(row.getCell(3)),
          title,
          cellStr(row.getCell(5)),
          cellStr(row.getCell(6)) || 'Plano',
          cellStr(row.getCell(7)) || 'Processo',
          cellStr(row.getCell(8)) || 'Número',
          cellStr(row.getCell(9)),
          cellStr(row.getCell(10)),
          cellStr(row.getCell(11)),
          cellNum(row.getCell(12)),
          cellNum(row.getCell(13)),
          cellNum(row.getCell(14)) ? Math.round(cellNum(row.getCell(14))!) : null,
          cellNum(row.getCell(15)),
          cellNum(row.getCell(16)),
          cellNum(row.getCell(17)),
          cellNum(row.getCell(18)),
          cellNum(row.getCell(19)),
          cellNum(row.getCell(20)),
          cellNum(row.getCell(21)),
          cellNum(row.getCell(22)),
          cellNum(row.getCell(23)),
          cellNum(row.getCell(24)),
          cellStr(row.getCell(27)),
          cellStr(row.getCell(28)),
          cellStr(row.getCell(29)) || 'Anual',
          cellStr(row.getCell(30)),
          cellStr(row.getCell(31)),
          cellStr(row.getCell(32)),
          cellStr(row.getCell(33)),
          cellStr(row.getCell(34)),
          userId,
        ],
      );
      indicatorsImported++;
    }
  }

  const reg = wb.getWorksheet('Registo_Alteracoes');
  if (reg) {
    for (let r = 5; r <= reg.rowCount; r++) {
      const row = reg.getRow(r);
      const itemCode = cellStr(row.getCell(3));
      const changeType = cellStr(row.getCell(4));
      if (!itemCode && !changeType) continue;
      await pool.query(
        `INSERT INTO inc_change_log (change_date, item_code, change_type, previous_state, new_state, justification, approved_in, recorded_by, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          cellDate(row.getCell(2)) || new Date().toISOString().slice(0, 10),
          itemCode || 'Geral',
          changeType || 'Alteração',
          cellStr(row.getCell(5)),
          cellStr(row.getCell(6)),
          cellStr(row.getCell(7)),
          cellStr(row.getCell(8)),
          cellStr(row.getCell(9)),
          userId,
        ],
      );
      changesImported++;
    }
  }

  return {activitiesImported, indicatorsImported, changesImported};
}

export async function incStrategicRoutes(app: FastifyInstance) {
  app.get('/api/inc/dashboard', async (request, reply) => {
    const user = (request as any).user;
    if (!user) return reply.code(401).send({message: 'Sessão necessária.'});
    const refYearRaw = Number((request.query as any)?.ref_year || 2026);
    const refYear = ([2023, 2024, 2025, 2026, 2027].includes(refYearRaw) ? refYearRaw : 2026) as IncRefYear;

    const [actRes, indRes, chgRes] = await Promise.all([
      pool.query('SELECT * FROM inc_activities ORDER BY code ASC'),
      pool.query('SELECT * FROM inc_indicators ORDER BY code ASC'),
      pool.query('SELECT * FROM inc_change_log ORDER BY change_date DESC, id DESC'),
    ]);

    const activities = actRes.rows.map(normalizeActivity);
    const indicators = indRes.rows.map(normalizeIndicator);
    const changes = chgRes.rows.map(r => ({
      ...r,
      change_date: r.change_date ? String(r.change_date).slice(0, 10) : '',
    }));

    const areaSummary = computeAreaSummary(activities);
    const semCounts = {Verde: 0, Amarelo: 0, Vermelho: 0, 'Sem dados': 0};
    for (const ind of indicators) {
      semCounts[computeIndicatorSemaphore(ind, refYear).semaphore]++;
    }

    const totalBudget = activities.reduce((s, a) => s + a.budget_planned, 0);
    const totalMobilized = activities.reduce((s, a) => s + a.amount_mobilized, 0);
    const totalExecuted = activities.reduce((s, a) => s + a.amount_executed, 0);

    return {
      ref_year: refYear,
      can_edit: canWriteInc(user),
      kpis: {
        total_activities: activities.length,
        completed: activities.filter(a => a.status === 'Concluída').length,
        in_progress: activities.filter(a => a.status === 'Em curso').length,
        delayed: activities.filter(a => computeDeadlineStatus(a) === 'Atrasada').length,
        priorities: activities.filter(a => a.is_priority).length,
        avg_pct: activities.length > 0 ? Math.round(activities.reduce((s, a) => s + a.pct_execution, 0) / activities.length) : 0,
        budget_planned: totalBudget,
        amount_mobilized: totalMobilized,
        amount_executed: totalExecuted,
        total_indicators: indicators.length,
        semaphores: semCounts,
      },
      areas: areaSummary,
      activities,
      indicators,
      changes,
    };
  });

  app.post('/api/inc/activities', async (request, reply) => {
    const user = (request as any).user;
    if (!canWriteInc(user)) return reply.code(403).send({message: 'Sem permissão para editar o Plano INC.'});
    const d = incActivitySchema.parse(request.body);
    const {rows} = await pool.query(
      `INSERT INTO inc_activities (
        code, area, oe_code, strategic_objective, specific_objective, activity_type,
        activity_text, plan_responsible_partners, lead_entity, focal_point, resources_needed,
        plan_deadline_text, start_month, end_month, nature, planned_start_date, planned_end_date,
        status, pct_execution, completion_date, evidence, deviation_cause, deviation_description,
        corrective_action, new_deadline_month, reprogramming_approved, is_priority,
        budget_planned, funding_source, amount_mobilized, amount_executed,
        related_activities, ma_alert, notes, updated_by
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35
      ) RETURNING *`,
      [
        d.code, d.area, d.oe_code, d.strategic_objective, d.specific_objective, d.activity_type,
        d.activity_text, d.plan_responsible_partners, d.lead_entity, d.focal_point, d.resources_needed,
        d.plan_deadline_text, d.start_month, d.end_month, d.nature, d.planned_start_date, d.planned_end_date,
        d.status, d.pct_execution, d.completion_date, d.evidence, d.deviation_cause, d.deviation_description,
        d.corrective_action, d.new_deadline_month, d.reprogramming_approved, d.is_priority,
        d.budget_planned, d.funding_source, d.amount_mobilized, d.amount_executed,
        d.related_activities, d.ma_alert, d.notes, user.id,
      ],
    );
    return {activity: normalizeActivity(rows[0]), message: 'Atividade INC criada com sucesso.'};
  });

  app.patch('/api/inc/activities/:id', async (request, reply) => {
    const user = (request as any).user;
    if (!canWriteInc(user)) return reply.code(403).send({message: 'Sem permissão para editar o Plano INC.'});
    const id = Number((request.params as any).id);
    const d = incActivitySchema.partial().parse(request.body);
    const fields: string[] = [];
    const values: unknown[] = [];
    let idx = 1;
    for (const [k, v] of Object.entries(d)) {
      if (v === undefined) continue;
      fields.push(`${k}=$${idx++}`);
      values.push(v);
    }
    if (!fields.length) return {message: 'Sem alterações.'};
    fields.push(`updated_by=$${idx++}`, `updated_at=now()`);
    values.push(user.id, id);
    const {rows} = await pool.query(`UPDATE inc_activities SET ${fields.join(', ')} WHERE id=$${idx} RETURNING *`, values);
    if (!rows.length) return reply.code(404).send({message: 'Atividade não encontrada.'});
    return {activity: normalizeActivity(rows[0]), message: 'Atividade INC atualizada.'};
  });

  app.delete('/api/inc/activities/:id', async (request, reply) => {
    const user = (request as any).user;
    if (!canWriteInc(user)) return reply.code(403).send({message: 'Sem permissão para eliminar.'});
    const id = Number((request.params as any).id);
    await pool.query('DELETE FROM inc_activities WHERE id=$1', [id]);
    return {message: 'Atividade INC eliminada.'};
  });

  app.post('/api/inc/indicators', async (request, reply) => {
    const user = (request as any).user;
    if (!canWriteInc(user)) return reply.code(403).send({message: 'Sem permissão para editar indicadores INC.'});
    const d = incIndicatorSchema.parse(request.body);
    const {rows} = await pool.query(
      `INSERT INTO inc_indicators (
        code, area, oe_code, title, original_title, origin, level, measure_type,
        numerator_def, denominator_def, target_final_text, target_final_value,
        baseline_value, baseline_year,
        target_2023, target_2024, target_2025, target_2026, target_2027,
        actual_2023, actual_2024, actual_2025, actual_2026, actual_2027,
        responsible, data_source, frequency, disaggregation, related_activity_codes,
        original_issues, period_analysis, actions_to_reach_target, updated_by
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33
      ) RETURNING *`,
      [
        d.code, d.area, d.oe_code, d.title, d.original_title, d.origin, d.level, d.measure_type,
        d.numerator_def, d.denominator_def, d.target_final_text, d.target_final_value,
        d.baseline_value, d.baseline_year,
        d.target_2023, d.target_2024, d.target_2025, d.target_2026, d.target_2027,
        d.actual_2023, d.actual_2024, d.actual_2025, d.actual_2026, d.actual_2027,
        d.responsible, d.data_source, d.frequency, d.disaggregation, d.related_activity_codes,
        d.original_issues, d.period_analysis, d.actions_to_reach_target, user.id,
      ],
    );
    return {indicator: normalizeIndicator(rows[0]), message: 'Indicador INC criado com sucesso.'};
  });

  app.patch('/api/inc/indicators/:id', async (request, reply) => {
    const user = (request as any).user;
    if (!canWriteInc(user)) return reply.code(403).send({message: 'Sem permissão para editar indicadores INC.'});
    const id = Number((request.params as any).id);
    const d = incIndicatorSchema.partial().parse(request.body);
    const fields: string[] = [];
    const values: unknown[] = [];
    let idx = 1;
    for (const [k, v] of Object.entries(d)) {
      if (v === undefined) continue;
      fields.push(`${k}=$${idx++}`);
      values.push(v);
    }
    if (!fields.length) return {message: 'Sem alterações.'};
    fields.push(`updated_by=$${idx++}`, `updated_at=now()`);
    values.push(user.id, id);
    const {rows} = await pool.query(`UPDATE inc_indicators SET ${fields.join(', ')} WHERE id=$${idx} RETURNING *`, values);
    if (!rows.length) return reply.code(404).send({message: 'Indicador não encontrado.'});
    return {indicator: normalizeIndicator(rows[0]), message: 'Indicador INC atualizado.'};
  });

  app.delete('/api/inc/indicators/:id', async (request, reply) => {
    const user = (request as any).user;
    if (!canWriteInc(user)) return reply.code(403).send({message: 'Sem permissão para eliminar.'});
    const id = Number((request.params as any).id);
    await pool.query('DELETE FROM inc_indicators WHERE id=$1', [id]);
    return {message: 'Indicador INC eliminado.'};
  });

  app.post('/api/inc/changes', async (request, reply) => {
    const user = (request as any).user;
    if (!canWriteInc(user)) return reply.code(403).send({message: 'Sem permissão para registar alterações.'});
    const d = incChangeLogSchema.parse(request.body);
    const {rows} = await pool.query(
      `INSERT INTO inc_change_log (change_date, item_code, change_type, previous_state, new_state, justification, approved_in, recorded_by, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        d.change_date || new Date().toISOString().slice(0, 10),
        d.item_code, d.change_type, d.previous_state, d.new_state,
        d.justification, d.approved_in, d.recorded_by || user.name || '', user.id,
      ],
    );
    return {change: rows[0], message: 'Alteração registada no histórico INC.'};
  });

  app.delete('/api/inc/changes/:id', async (request, reply) => {
    const user = (request as any).user;
    if (!canWriteInc(user)) return reply.code(403).send({message: 'Sem permissão para eliminar.'});
    await pool.query('DELETE FROM inc_change_log WHERE id=$1', [Number((request.params as any).id)]);
    return {message: 'Registo eliminado.'};
  });

  app.post('/api/inc/import-excel', async (request, reply) => {
    const user = (request as any).user;
    if (!canWriteInc(user)) return reply.code(403).send({message: 'Sem permissão para importar.'});
    const file = await request.file();
    if (!file) return reply.code(400).send({message: 'Envie um ficheiro Excel (.xlsx).'});
    const buf = await file.toBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const res = await importIncWorkbook(wb, user.id);
    return {
      ...res,
      message: `Importação concluída: ${res.activitiesImported} atividades, ${res.indicatorsImported} indicadores e ${res.changesImported} alterações.`,
    };
  });

  app.get('/api/inc/report.pdf', async (request, reply) => {
    const user = (request as any).user;
    if (!user) return reply.code(401).send({message: 'Sessão necessária.'});
    const query = (request.query as Record<string, string>) || {};
    const areaFilter = (query.area || '').trim();
    const refYearRaw = Number(query.ref_year || 2026);
    const refYear = ([2023, 2024, 2025, 2026, 2027].includes(refYearRaw) ? refYearRaw : 2026) as IncRefYear;
    const inline = query.inline === '1';

    const [actRes, indRes] = await Promise.all([
      areaFilter
        ? pool.query('SELECT * FROM inc_activities WHERE area=$1 ORDER BY code ASC', [areaFilter])
        : pool.query('SELECT * FROM inc_activities ORDER BY code ASC'),
      areaFilter
        ? pool.query('SELECT * FROM inc_indicators WHERE area=$1 ORDER BY code ASC', [areaFilter])
        : pool.query('SELECT * FROM inc_indicators ORDER BY code ASC'),
    ]);

    const activities = actRes.rows.map(normalizeActivity);
    const indicators = indRes.rows.map(normalizeIndicator);
    const areas = computeAreaSummary(activities);

    const {doc, margin: left, finish} = createLetterheadPdf({serviceSubtitle: 'Plano Estratégico da INC · Abordagem Uma Só Saúde'});
    const width = doc.page.width - left * 2;

    doc.font('Helvetica-Bold').fontSize(15).fillColor('#0F3A52')
      .text(areaFilter ? `Relatório INC — ${areaFilter}` : 'Relatório de Seguimento — Plano Estratégico INC', left, doc.y, {width, align: 'center'});
    doc.moveDown(0.2);
    doc.font('Helvetica').fontSize(9).fillColor('#475569')
      .text(`Ano de referência dos indicadores: ${refYear} · Emitido em ${new Date().toLocaleDateString('pt-PT')}`, left, doc.y, {width, align: 'center'});
    doc.moveDown(0.9);

    const totalBudget = activities.reduce((s, a) => s + a.budget_planned, 0);
    const totalExec = activities.reduce((s, a) => s + a.amount_executed, 0);
    const delayedCount = activities.filter(a => computeDeadlineStatus(a) === 'Atrasada').length;
    const completedCount = activities.filter(a => a.status === 'Concluída').length;

    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a').text(
      `Resumo: ${activities.length} atividade(s) · Concluídas: ${completedCount} · Atrasadas: ${delayedCount} · Orçamento previsto: ${fmtMoney(totalBudget)} · Executado: ${fmtMoney(totalExec)}`,
      left, doc.y, {width},
    );
    doc.moveDown(0.8);

    if (areas.length) {
      const barY = doc.y;
      doc.rect(left, barY, width, 20).fill('#0F3A52');
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#ffffff').text('Execução por Área Estratégica', left + 8, barY + 5, {width: width - 16});
      doc.y = barY + 26;

      for (const a of areas) {
        if (doc.y > doc.page.height - 95) {
          doc.addPage();
        }
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text(a.area, left, doc.y, {width});
        doc.font('Helvetica').fontSize(8.5).fillColor('#334155').text(
          `Atividades: ${a.total} · Concluídas: ${a.completed} · Em curso: ${a.in_progress} · Atrasadas: ${a.delayed} · Execução média: ${a.avg_pct}% · Previsto: ${fmtMoney(a.budget_planned)}`,
          left, doc.y, {width},
        );
        doc.moveDown(0.35);
      }
      doc.moveDown(0.5);
    }

    if (indicators.length) {
      if (doc.y > doc.page.height - 130) {
        doc.addPage();
      }
      const barY = doc.y;
      doc.rect(left, barY, width, 20).fill('#0F3A52');
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#ffffff').text(`Indicadores (${refYear}) — ${indicators.length}`, left + 8, barY + 5, {width: width - 16});
      doc.y = barY + 26;

      for (const ind of indicators) {
        if (doc.y > doc.page.height - 90) {
          doc.addPage();
        }
        const sem = computeIndicatorSemaphore(ind, refYear);
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f172a').text(`${ind.code} · ${ind.title}`, left, doc.y, {width});
        doc.font('Helvetica').fontSize(8).fillColor('#475569').text(
          `Meta ${refYear}: ${sem.target ?? '—'} · Realizado: ${sem.actual ?? '—'} · Alcance: ${sem.pct !== null ? `${sem.pct}%` : '—'} · Semáforo: ${sem.semaphore}`,
          left, doc.y, {width},
        );
        doc.moveDown(0.3);
      }
    }

    const pdf = await finish();
    reply
      .type('application/pdf')
      .header('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="Relatorio-INC-${refYear}.pdf"`)
      .send(pdf);
  });

  app.get('/api/inc/export.xlsx', async (request, reply) => {
    const user = (request as any).user;
    if (!user) return reply.code(401).send({message: 'Sessão necessária.'});
    const refYearRaw = Number((request.query as any)?.ref_year || 2026);
    const refYear = ([2023, 2024, 2025, 2026, 2027].includes(refYearRaw) ? refYearRaw : 2026) as IncRefYear;
    const [actRes, indRes, chgRes] = await Promise.all([
      pool.query('SELECT * FROM inc_activities ORDER BY code ASC'),
      pool.query('SELECT * FROM inc_indicators ORDER BY code ASC'),
      pool.query('SELECT * FROM inc_change_log ORDER BY change_date DESC, id DESC'),
    ]);
    const wb = new ExcelJS.Workbook();
    const wsA = wb.addWorksheet('Matriz_Atividades');
    wsA.addRow([
      'ID', 'Área', 'OE', 'Tipo', 'Atividade', 'Entidade líder', 'Ponto focal', 'Natureza',
      'Início previsto', 'Fim previsto', 'Estado', '% Execução', 'Situação prazo', 'Data conclusão',
      'Evidência', 'Prioritária', 'Causa desvio', 'Ação corretiva', 'Orçamento previsto (CVE)',
      'Mobilizado (CVE)', 'Executado (CVE)', 'Fonte financiamento', 'Notas',
    ]);
    wsA.getRow(1).font = {bold: true};
    for (const r of actRes.rows) {
      const a = normalizeActivity(r);
      wsA.addRow([
        a.code, a.area, a.oe_code, a.activity_type, a.activity_text, a.lead_entity, a.focal_point, a.nature,
        a.planned_start_date || '', a.planned_end_date || '', a.status, a.pct_execution,
        computeDeadlineStatus(a), a.completion_date || '', a.evidence, a.is_priority ? 'Sim' : 'Não',
        a.deviation_cause, a.corrective_action, a.budget_planned, a.amount_mobilized, a.amount_executed,
        a.funding_source, a.notes,
      ]);
    }
    const wsI = wb.addWorksheet('Ficha_Indicadores');
    wsI.addRow(['Código', 'Área', 'OE', 'Indicador', 'Responsável', `Meta ${refYear}`, `Realizado ${refYear}`, 'Alcance %', 'Semáforo', 'Meta final', 'Análise']);
    wsI.getRow(1).font = {bold: true};
    for (const r of indRes.rows) {
      const ind = normalizeIndicator(r);
      const sem = computeIndicatorSemaphore(ind, refYear);
      wsI.addRow([ind.code, ind.area, ind.oe_code, ind.title, ind.responsible, sem.target ?? '', sem.actual ?? '', sem.pct ?? '', sem.semaphore, ind.target_final_text, ind.period_analysis]);
    }
    const wsC = wb.addWorksheet('Registo_Alteracoes');
    wsC.addRow(['Data', 'ID', 'Tipo', 'Situação anterior', 'Nova situação', 'Justificação', 'Aprovado em', 'Registado por']);
    wsC.getRow(1).font = {bold: true};
    for (const c of chgRes.rows) {
      wsC.addRow([c.change_date ? String(c.change_date).slice(0, 10) : '', c.item_code, c.change_type, c.previous_state, c.new_state, c.justification, c.approved_in, c.recorded_by]);
    }
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    return reply
      .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', `attachment; filename="Plano-Estrategico-INC-${refYear}.xlsx"`)
      .send(buf);
  });
}
