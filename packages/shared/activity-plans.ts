import {z} from 'zod';

export const activityPlanStatuses = ['draft', 'submitted', 'approved'] as const;
export type ActivityPlanStatus = (typeof activityPlanStatuses)[number];

export const activityPlanStatusLabels: Record<ActivityPlanStatus, string> = {
  draft: 'Rascunho',
  submitted: 'Submetido',
  approved: 'Aprovado',
};

export const activityExecutionStatuses = ['realizada', 'em_curso', 'nao_realizada'] as const;
export type ActivityExecutionStatus = (typeof activityExecutionStatuses)[number];

export const activityExecutionStatusLabels: Record<ActivityExecutionStatus, string> = {
  realizada: 'Realizada',
  em_curso: 'Em curso',
  nao_realizada: 'Não realizada',
};

export const activityPeriods = ['Q1', 'Q2', 'Q3', 'Anual'] as const;
export type ActivityPeriod = (typeof activityPeriods)[number];

export const activityPeriodLabels: Record<ActivityPeriod, string> = {
  Q1: '1.º Quadrimestre (Q1)',
  Q2: '2.º Quadrimestre (Q2)',
  Q3: '3.º Quadrimestre (Q3)',
  Anual: 'Anual',
};

export const activityPctOptions = [0, 25, 50, 75, 100] as const;

export const activityDeviationCauses = [
  'Falta de financiamento',
  'Falta de recursos humanos',
  'Dependência de outra atividade',
  'Dependência de parceiro externo',
  'Procedimentos administrativos / aquisições',
  'Prioridade alterada (emergência sanitária)',
  'Atividade mal definida / a reformular',
  'Outra',
] as const;

export const activityEventTypes = [
  'Formação',
  'Workshop',
  'Seminário',
  'Conferência',
  'Reunião Técnica',
  'Campanha',
  'Estágio',
  'Outro',
] as const;

export const activityPlanNarrativeSchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100).optional(),
  intro_text: z.string().max(12000).optional().default(''),
  strategic_objectives_text: z.string().max(12000).optional().default(''),
  main_gains_text: z.string().max(12000).optional().default(''),
  final_considerations_text: z.string().max(12000).optional().default(''),
  status: z.enum(activityPlanStatuses).optional(),
});

export const activityPlanItemSchema = z.object({
  axis: z.string().trim().max(160).optional().default(''),
  general_objective: z.string().trim().max(2000).optional().default(''),
  department_unit_id: z.coerce.number().int().positive().nullable().optional().default(null),
  pe_initiative_code: z.string().trim().max(40).optional().default(''),
  pe_objective: z.string().trim().max(2000).optional().default(''),
  activity: z.string().trim().min(2).max(2000),
  product: z.string().trim().max(2000).optional().default(''),
  indicator: z.string().trim().max(2000).optional().default(''),
  schedule: z.string().trim().max(120).optional().default(''),
  responsible_id: z.coerce.number().int().positive().nullable().optional().default(null),
  responsible_label: z.string().trim().max(160).optional().default(''),
  partner: z.string().trim().max(240).optional().default(''),
  budget_oe: z.coerce.number().min(0).optional().default(0),
  budget_to_mobilize: z.coerce.number().min(0).optional().default(0),
  is_planned: z.boolean().optional().default(true),
  is_priority: z.boolean().optional().default(false),
  execution_status: z.enum(activityExecutionStatuses).optional().default('nao_realizada'),
  pct_execution: z.coerce.number().int().refine(v => [0, 25, 50, 75, 100].includes(v), {
    message: 'Percentagem deve ser 0, 25, 50, 75 ou 100.',
  }).optional().default(0),
  completion_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  evidence: z.string().trim().max(2000).optional().default(''),
  indicator_result: z.string().trim().max(2000).optional().default(''),
  deviation_cause: z.string().trim().max(160).optional().default(''),
  deviation_description: z.string().trim().max(2000).optional().default(''),
  corrective_action: z.string().trim().max(2000).optional().default(''),
  new_deadline: z.string().trim().max(120).optional().default(''),
  non_execution_reason: z.string().trim().max(2000).optional().default(''),
  notes: z.string().trim().max(4000).optional().default(''),
  period: z.enum(activityPeriods).optional().default('Anual'),
});

export const activityPlanEventSchema = z.object({
  title: z.string().trim().min(2).max(240),
  event_type: z.string().trim().min(2).max(80).optional().default('Evento'),
  period: z.enum(activityPeriods).optional().default('Anual'),
  event_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  participants: z.coerce.number().int().min(0).nullable().optional().default(null),
  notes: z.string().trim().max(4000).optional().default(''),
});

export interface ActivityPlan {
  id: number;
  workspace_code: string;
  year: number;
  status: ActivityPlanStatus;
  intro_text: string;
  strategic_objectives_text: string;
  main_gains_text: string;
  final_considerations_text: string;
  created_by: number | null;
  updated_by: number | null;
  approved_by: number | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActivityPlanItem {
  id: number;
  plan_id: number;
  axis: string;
  general_objective: string;
  department_unit_id: number | null;
  department_unit_name?: string | null;
  pe_initiative_code: string;
  pe_objective: string;
  activity: string;
  product: string;
  indicator: string;
  schedule: string;
  responsible_id: number | null;
  responsible_name?: string | null;
  responsible_label: string;
  partner: string;
  budget_oe: number;
  budget_to_mobilize: number;
  is_planned: boolean;
  is_priority: boolean;
  execution_status: ActivityExecutionStatus;
  pct_execution: number;
  completion_date: string | null;
  evidence: string;
  indicator_result: string;
  deviation_cause: string;
  deviation_description: string;
  corrective_action: string;
  new_deadline: string;
  non_execution_reason: string;
  notes: string;
  period: ActivityPeriod;
  created_at: string;
  updated_at: string;
}

export interface ActivityPlanEvent {
  id: number;
  plan_id: number;
  title: string;
  event_type: string;
  period: ActivityPeriod;
  event_date: string | null;
  participants: number | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ActivityPlanAccess {
  can_read: boolean;
  can_edit_plan: boolean;
  can_approve: boolean;
  can_update_own_items: boolean;
}

export interface ActivityPlanAutoEvaluation {
  period: ActivityPeriod;
  realizada: number;
  realizada_pct: number;
  em_curso: number;
  em_curso_pct: number;
  nao_realizada: number;
  nao_realizada_pct: number;
  realizada_nao_programada: number;
  total_planned: number;
  pct_global: number;
  products_realized: ActivityPlanItem[];
  products_in_progress: ActivityPlanItem[];
  products_not_realized: ActivityPlanItem[];
}

export const monthLabelsPt = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'] as const;

export const activityPlanIndicatorSchema = z.object({
  title: z.string().trim().min(2).max(200),
  unit: z.string().trim().max(60).optional().default(''),
  target_annual: z.coerce.number().min(0).nullable().optional().default(null),
  m1: z.coerce.number().min(0).optional().default(0),
  m2: z.coerce.number().min(0).optional().default(0),
  m3: z.coerce.number().min(0).optional().default(0),
  m4: z.coerce.number().min(0).optional().default(0),
  m5: z.coerce.number().min(0).optional().default(0),
  m6: z.coerce.number().min(0).optional().default(0),
  m7: z.coerce.number().min(0).optional().default(0),
  m8: z.coerce.number().min(0).optional().default(0),
  m9: z.coerce.number().min(0).optional().default(0),
  m10: z.coerce.number().min(0).optional().default(0),
  m11: z.coerce.number().min(0).optional().default(0),
  m12: z.coerce.number().min(0).optional().default(0),
  notes: z.string().trim().max(2000).optional().default(''),
});

export interface ActivityPlanIndicator {
  id: number;
  plan_id: number;
  title: string;
  unit: string;
  target_annual: number | null;
  m1: number;
  m2: number;
  m3: number;
  m4: number;
  m5: number;
  m6: number;
  m7: number;
  m8: number;
  m9: number;
  m10: number;
  m11: number;
  m12: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

export function indicatorMonths(ind: ActivityPlanIndicator): number[] {
  return [
    ind.m1, ind.m2, ind.m3, ind.m4, ind.m5, ind.m6,
    ind.m7, ind.m8, ind.m9, ind.m10, ind.m11, ind.m12,
  ].map(v => Number(v || 0));
}

export function sumIndicatorMonths(ind: ActivityPlanIndicator): number {
  return indicatorMonths(ind).reduce((a, b) => a + b, 0);
}

export interface ActivityPlanConsolidatedRow {
  workspace_code: string;
  workspace_name: string;
  plan_id: number | null;
  status: ActivityPlanStatus | null;
  realizada: number;
  em_curso: number;
  nao_realizada: number;
  realizada_nao_programada: number;
  total_planned: number;
  pct_global: number;
  budget_oe: number;
  budget_to_mobilize: number;
  events_count: number;
  indicators_count: number;
}

export interface ActivityPlanResponsibleSummary {
  responsible: string;
  total: number;
  completed: number;
  in_progress: number;
  priorities: number;
  missing_schedule: number;
  missing_indicator: number;
  missing_partner: number;
  avg_pct: number;
}

export function computeByResponsible(items: ActivityPlanItem[]): ActivityPlanResponsibleSummary[] {
  const map = new Map<string, ActivityPlanItem[]>();
  for (const item of items) {
    const label = (item.responsible_name || item.responsible_label || '').trim() || 'Sem responsável indicado';
    if (!map.has(label)) map.set(label, []);
    map.get(label)!.push(item);
  }
  const rows: ActivityPlanResponsibleSummary[] = [];
  for (const [responsible, group] of map.entries()) {
    const total = group.length;
    rows.push({
      responsible,
      total,
      completed: group.filter(i => i.execution_status === 'realizada').length,
      in_progress: group.filter(i => i.execution_status === 'em_curso').length,
      priorities: group.filter(i => i.is_priority).length,
      missing_schedule: group.filter(i => !i.schedule.trim()).length,
      missing_indicator: group.filter(i => !i.indicator.trim()).length,
      missing_partner: group.filter(i => !i.partner.trim()).length,
      avg_pct: total > 0 ? Math.round(group.reduce((s, i) => s + Number(i.pct_execution || 0), 0) / total) : 0,
    });
  }
  return rows.sort((a, b) => {
    if (a.responsible === 'Sem responsável indicado') return 1;
    if (b.responsible === 'Sem responsável indicado') return -1;
    return b.total - a.total || a.responsible.localeCompare(b.responsible, 'pt');
  });
}

export function computeAutoEvaluation(items: ActivityPlanItem[], period: ActivityPeriod): ActivityPlanAutoEvaluation {
  const scoped = period === 'Anual' ? items : items.filter(item => item.period === period);
  const planned = scoped.filter(item => item.is_planned);
  const unplannedRealized = scoped.filter(item => !item.is_planned && item.execution_status === 'realizada');

  const realizedPlanned = planned.filter(item => item.execution_status === 'realizada');
  const inProgress = planned.filter(item => item.execution_status === 'em_curso');
  const notRealized = planned.filter(item => item.execution_status === 'nao_realizada');

  const totalPlanned = planned.length;
  const pct = (count: number) => (totalPlanned > 0 ? Math.round((count / totalPlanned) * 1000) / 10 : 0);

  return {
    period,
    realizada: realizedPlanned.length,
    realizada_pct: pct(realizedPlanned.length),
    em_curso: inProgress.length,
    em_curso_pct: pct(inProgress.length),
    nao_realizada: notRealized.length,
    nao_realizada_pct: pct(notRealized.length),
    realizada_nao_programada: unplannedRealized.length,
    total_planned: totalPlanned,
    pct_global: pct(realizedPlanned.length),
    products_realized: [...realizedPlanned, ...unplannedRealized],
    products_in_progress: inProgress,
    products_not_realized: notRealized,
  };
}
