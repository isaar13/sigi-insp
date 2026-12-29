import {z} from 'zod';

export const incActivityStatuses = [
  'Não iniciada',
  'Em curso',
  'Concluída',
  'Adiada',
  'Cancelada',
] as const;

export const incDeviationCauses = [
  'Falta de financiamento',
  'Falta de recursos humanos',
  'Dependência de outra atividade',
  'Dependência de parceiro externo',
  'Procedimentos administrativos / aquisições',
  'Prioridade alterada (emergência sanitária)',
  'Atividade mal definida / a reformular',
  'Outra',
] as const;

export const incChangeTypes = [
  'Alteração de prazo',
  'Alteração de conteúdo',
  'Alteração de responsável',
  'Alteração de indicador',
  'Alteração orçamental',
  'Cancelamento / Suspensão',
  'Outro',
] as const;

export const incRefYears = [2023, 2024, 2025, 2026, 2027] as const;
export type IncRefYear = (typeof incRefYears)[number];

export const incActivitySchema = z.object({
  code: z.string().trim().min(1).max(40),
  area: z.string().trim().max(180).optional().default(''),
  oe_code: z.string().trim().max(40).optional().default(''),
  strategic_objective: z.string().trim().max(2000).optional().default(''),
  specific_objective: z.string().trim().max(2000).optional().default(''),
  activity_type: z.string().trim().max(40).optional().default(''),
  activity_text: z.string().trim().min(2).max(4000),
  plan_responsible_partners: z.string().trim().max(500).optional().default(''),
  lead_entity: z.string().trim().max(240).optional().default(''),
  focal_point: z.string().trim().max(240).optional().default(''),
  resources_needed: z.string().trim().max(2000).optional().default(''),
  plan_deadline_text: z.string().trim().max(240).optional().default(''),
  start_month: z.coerce.number().int().min(1).max(120).nullable().optional().default(null),
  end_month: z.coerce.number().int().min(1).max(120).nullable().optional().default(null),
  nature: z.string().trim().max(60).optional().default('Pontual'),
  planned_start_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  planned_end_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  status: z.string().trim().max(60).optional().default('Não iniciada'),
  pct_execution: z.coerce.number().int().min(0).max(100).optional().default(0),
  completion_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  evidence: z.string().trim().max(2000).optional().default(''),
  deviation_cause: z.string().trim().max(180).optional().default(''),
  deviation_description: z.string().trim().max(2000).optional().default(''),
  corrective_action: z.string().trim().max(2000).optional().default(''),
  new_deadline_month: z.string().trim().max(120).optional().default(''),
  reprogramming_approved: z.string().trim().max(60).optional().default(''),
  is_priority: z.boolean().optional().default(false),
  budget_planned: z.coerce.number().min(0).optional().default(0),
  funding_source: z.string().trim().max(240).optional().default(''),
  amount_mobilized: z.coerce.number().min(0).optional().default(0),
  amount_executed: z.coerce.number().min(0).optional().default(0),
  related_activities: z.string().trim().max(500).optional().default(''),
  ma_alert: z.string().trim().max(1000).optional().default(''),
  notes: z.string().trim().max(4000).optional().default(''),
});

export const incIndicatorSchema = z.object({
  code: z.string().trim().min(1).max(40),
  area: z.string().trim().max(180).optional().default(''),
  oe_code: z.string().trim().max(40).optional().default(''),
  title: z.string().trim().min(2).max(2000),
  original_title: z.string().trim().max(2000).optional().default(''),
  origin: z.string().trim().max(80).optional().default('Plano'),
  level: z.string().trim().max(80).optional().default('Processo'),
  measure_type: z.string().trim().max(80).optional().default('Número'),
  numerator_def: z.string().trim().max(2000).optional().default(''),
  denominator_def: z.string().trim().max(2000).optional().default(''),
  target_final_text: z.string().trim().max(500).optional().default(''),
  target_final_value: z.coerce.number().nullable().optional().default(null),
  baseline_value: z.coerce.number().nullable().optional().default(null),
  baseline_year: z.coerce.number().int().min(1990).max(2100).nullable().optional().default(null),
  target_2023: z.coerce.number().nullable().optional().default(null),
  target_2024: z.coerce.number().nullable().optional().default(null),
  target_2025: z.coerce.number().nullable().optional().default(null),
  target_2026: z.coerce.number().nullable().optional().default(null),
  target_2027: z.coerce.number().nullable().optional().default(null),
  actual_2023: z.coerce.number().nullable().optional().default(null),
  actual_2024: z.coerce.number().nullable().optional().default(null),
  actual_2025: z.coerce.number().nullable().optional().default(null),
  actual_2026: z.coerce.number().nullable().optional().default(null),
  actual_2027: z.coerce.number().nullable().optional().default(null),
  responsible: z.string().trim().max(240).optional().default(''),
  data_source: z.string().trim().max(500).optional().default(''),
  frequency: z.string().trim().max(80).optional().default('Anual'),
  disaggregation: z.string().trim().max(500).optional().default(''),
  related_activity_codes: z.string().trim().max(500).optional().default(''),
  original_issues: z.string().trim().max(2000).optional().default(''),
  period_analysis: z.string().trim().max(4000).optional().default(''),
  actions_to_reach_target: z.string().trim().max(4000).optional().default(''),
});

export const incChangeLogSchema = z.object({
  change_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  item_code: z.string().trim().min(1).max(60),
  change_type: z.string().trim().min(2).max(120).optional().default('Alteração de prazo'),
  previous_state: z.string().trim().max(2000).optional().default(''),
  new_state: z.string().trim().max(2000).optional().default(''),
  justification: z.string().trim().max(2000).optional().default(''),
  approved_in: z.string().trim().max(240).optional().default(''),
  recorded_by: z.string().trim().max(160).optional().default(''),
});

export interface IncActivity {
  id: number;
  code: string;
  area: string;
  oe_code: string;
  strategic_objective: string;
  specific_objective: string;
  activity_type: string;
  activity_text: string;
  plan_responsible_partners: string;
  lead_entity: string;
  focal_point: string;
  resources_needed: string;
  plan_deadline_text: string;
  start_month: number | null;
  end_month: number | null;
  nature: string;
  planned_start_date: string | null;
  planned_end_date: string | null;
  status: string;
  pct_execution: number;
  completion_date: string | null;
  evidence: string;
  deviation_cause: string;
  deviation_description: string;
  corrective_action: string;
  new_deadline_month: string;
  reprogramming_approved: string;
  is_priority: boolean;
  budget_planned: number;
  funding_source: string;
  amount_mobilized: number;
  amount_executed: number;
  related_activities: string;
  ma_alert: string;
  notes: string;
  updated_at: string;
}

export interface IncIndicator {
  id: number;
  code: string;
  area: string;
  oe_code: string;
  title: string;
  original_title: string;
  origin: string;
  level: string;
  measure_type: string;
  numerator_def: string;
  denominator_def: string;
  target_final_text: string;
  target_final_value: number | null;
  baseline_value: number | null;
  baseline_year: number | null;
  target_2023: number | null;
  target_2024: number | null;
  target_2025: number | null;
  target_2026: number | null;
  target_2027: number | null;
  actual_2023: number | null;
  actual_2024: number | null;
  actual_2025: number | null;
  actual_2026: number | null;
  actual_2027: number | null;
  responsible: string;
  data_source: string;
  frequency: string;
  disaggregation: string;
  related_activity_codes: string;
  original_issues: string;
  period_analysis: string;
  actions_to_reach_target: string;
  updated_at: string;
}

export interface IncChangeLog {
  id: number;
  change_date: string;
  item_code: string;
  change_type: string;
  previous_state: string;
  new_state: string;
  justification: string;
  approved_in: string;
  recorded_by: string;
  created_at: string;
}

export type IncDeadlineStatus =
  | 'Concluída'
  | 'Concluída (indicar data)'
  | 'Atrasada'
  | 'Em dia'
  | 'A vencer'
  | 'Por iniciar'
  | 'Contínua'
  | 'Cancelada';

export function computeDeadlineStatus(act: Pick<IncActivity, 'status' | 'completion_date' | 'planned_end_date' | 'nature'>): IncDeadlineStatus {
  const st = (act.status || '').trim();
  if (st === 'Cancelada') return 'Cancelada';
  if (st === 'Concluída') return act.completion_date ? 'Concluída' : 'Concluída (indicar data)';
  if ((act.nature || '').toLowerCase().includes('contínu')) return 'Contínua';
  if (!act.planned_end_date) return st === 'Em curso' ? 'Em dia' : 'Por iniciar';
  const today = new Date().toISOString().slice(0, 10);
  if (act.planned_end_date < today) return 'Atrasada';
  const endMs = new Date(`${act.planned_end_date}T00:00:00Z`).getTime();
  const todayMs = new Date(`${today}T00:00:00Z`).getTime();
  const diffDays = Math.round((endMs - todayMs) / 86400000);
  if (diffDays <= 60) return 'A vencer';
  return st === 'Em curso' ? 'Em dia' : 'Por iniciar';
}

export type IncSemaphore = 'Verde' | 'Amarelo' | 'Vermelho' | 'Sem dados';

export function computeIndicatorSemaphore(
  ind: IncIndicator,
  refYear: IncRefYear = 2026,
): {pct: number | null; semaphore: IncSemaphore; target: number | null; actual: number | null} {
  const target = ind[`target_${refYear}` as keyof IncIndicator] as number | null;
  const actual = ind[`actual_${refYear}` as keyof IncIndicator] as number | null;
  if (target === null || target === undefined || actual === null || actual === undefined || Number(target) <= 0) {
    return {pct: null, semaphore: 'Sem dados', target: target ?? null, actual: actual ?? null};
  }
  const pct = Math.round((Number(actual) / Number(target)) * 1000) / 10;
  const semaphore: IncSemaphore = pct >= 100 ? 'Verde' : pct >= 70 ? 'Amarelo' : 'Vermelho';
  return {pct, semaphore, target: Number(target), actual: Number(actual)};
}

export interface IncAreaSummary {
  area: string;
  total: number;
  completed: number;
  in_progress: number;
  delayed: number;
  priorities: number;
  avg_pct: number;
  budget_planned: number;
  amount_mobilized: number;
  amount_executed: number;
}

export function computeAreaSummary(activities: IncActivity[]): IncAreaSummary[] {
  const map = new Map<string, IncActivity[]>();
  for (const act of activities) {
    const key = act.area.trim() || 'Sem área';
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(act);
  }
  const rows: IncAreaSummary[] = [];
  for (const [area, list] of map.entries()) {
    const total = list.length;
    rows.push({
      area,
      total,
      completed: list.filter(a => a.status === 'Concluída').length,
      in_progress: list.filter(a => a.status === 'Em curso').length,
      delayed: list.filter(a => computeDeadlineStatus(a) === 'Atrasada').length,
      priorities: list.filter(a => a.is_priority).length,
      avg_pct: total > 0 ? Math.round(list.reduce((s, a) => s + Number(a.pct_execution || 0), 0) / total) : 0,
      budget_planned: list.reduce((s, a) => s + Number(a.budget_planned || 0), 0),
      amount_mobilized: list.reduce((s, a) => s + Number(a.amount_mobilized || 0), 0),
      amount_executed: list.reduce((s, a) => s + Number(a.amount_executed || 0), 0),
    });
  }
  return rows.sort((a, b) => a.area.localeCompare(b.area, 'pt'));
}
