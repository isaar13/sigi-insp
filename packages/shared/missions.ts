import {z} from 'zod';

export const MISSION_TIMEZONE = 'Atlantic/Cape_Verde';

export const missionStatuses = [
  'draft',
  'communicated',
  'authorized',
  'completed_mission',
  'report_submitted',
  'returned',
  'supervisor_acknowledged',
  'sent_to_cabinet',
  'cancelled',
] as const;
export type MissionStatus = (typeof missionStatuses)[number];

export const missionStatusLabels: Record<MissionStatus, string> = {
  draft: 'Rascunho',
  communicated: 'Comunicada ao Gabinete',
  authorized: 'Concertada / Autorizada',
  completed_mission: 'Realizada',
  report_submitted: 'Relatório submetido',
  returned: 'Devolvida para correção',
  supervisor_acknowledged: 'Conhecimento do superior',
  sent_to_cabinet: 'Enviado ao Gabinete (Concluída)',
  cancelled: 'Cancelada',
};

export const missionCountingModes = ['calendar', 'working'] as const;
export type MissionCountingMode = (typeof missionCountingModes)[number];

export const missionCountingLabels: Record<MissionCountingMode, string> = {
  calendar: 'Dias seguidos (calendário)',
  working: 'Dias úteis (excluindo fins de semana e feriados)',
};

export const missionSettingsSchema = z.object({
  report_deadline_days: z.coerce.number().int().min(1).max(60).default(5),
  counting_mode: z.enum(missionCountingModes).default('calendar'),
  block_overdue_missions: z.boolean().default(false),
});

export const missionDraftSchema = z.object({
  subject: z.string().trim().min(3).max(180),
  start_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  location: z.string().trim().min(2).max(200),
  organizer_entity: z.string().trim().max(240).optional().default(''),
  represented_institution: z.string().trim().max(240).optional().default('Instituto Nacional de Saúde Pública (INSP)'),
  participants: z.string().trim().max(1000).optional().default(''),
  funding_context: z.string().trim().max(1000).optional().default(''),
  description: z.string().trim().max(4000).optional().default(''),
  vehicle_request_id: z.coerce.number().int().positive().nullable().optional().default(null),
}).refine(v => v.end_date >= v.start_date, {
  message: 'A data de fim deve ser igual ou posterior à data de início.',
  path: ['end_date'],
});

export const missionCommunicateSchema = z.object({
  cabinet_comm_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  cabinet_comm_document_id: z.coerce.number().int().positive(),
  note: z.string().trim().max(1000).optional().default(''),
});

export const missionAuthorizeSchema = z.object({
  cabinet_response_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  cabinet_response_document_id: z.coerce.number().int().positive(),
  cabinet_response_note: z.string().trim().max(1000).optional().default(''),
});

export const missionReportSchema = z.object({
  context_text: z.string().trim().max(8000).optional().default(''),
  objective_text: z.string().trim().min(3, 'Indique o objetivo da missão.').max(8000),
  activities_text: z.string().trim().min(3, 'Indique as atividades desenvolvidas.').max(12000),
  results_text: z.string().trim().min(3, 'Indique os resultados alcançados.').max(12000),
  constraints_text: z.string().trim().min(2, 'Indique os constrangimentos ou escreva "Não houve".').max(8000),
  recommendations_text: z.string().trim().min(2, 'Indique as recomendações.').max(8000),
  next_steps_text: z.string().trim().max(8000).optional().default(''),
  observations_text: z.string().trim().min(2, 'Indique as observações ou escreva "Sem observações".').max(8000),
  submit: z.boolean().optional().default(false),
});

export const missionReturnSchema = z.object({
  reason: z.string().trim().min(3, 'Indique o motivo da devolução.').max(2000),
});

export const missionCancelSchema = z.object({
  reason: z.string().trim().min(3, 'Indique o motivo do cancelamento.').max(2000),
});

export const missionAckSchema = z.object({
  note: z.string().trim().max(2000).optional().default(''),
});

export const missionSendCabinetSchema = z.object({
  cabinet_sent_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  cabinet_sent_document_id: z.coerce.number().int().positive(),
  cabinet_sent_reference: z.string().trim().max(240).optional().default(''),
});

export interface MissionSettings {
  report_deadline_days: number;
  counting_mode: MissionCountingMode;
  block_overdue_missions: boolean;
  updated_at?: string;
}

export interface MissionReportVersion {
  id: number;
  process_id: number;
  version_number: number;
  is_submitted: boolean;
  context_text: string;
  objective_text: string;
  activities_text: string;
  results_text: string;
  constraints_text: string;
  recommendations_text: string;
  next_steps_text: string;
  observations_text: string;
  created_by: number;
  created_by_name?: string;
  submitted_at: string | null;
  created_at: string;
}

export interface ServiceMissionSummary {
  process_id: number;
  code: string;
  subject: string;
  owner_id: number;
  owner_name: string;
  department_id: number | null;
  department_name: string | null;
  start_date: string;
  end_date: string;
  mission_status: MissionStatus;
  location: string;
  organizer_entity: string;
  represented_institution: string;
  participants: string;
  funding_context: string;
  vehicle_request_id: number | null;
  report_due_date: string | null;
  cabinet_comm_date: string | null;
  cabinet_comm_by: number | null;
  cabinet_comm_by_name?: string | null;
  cabinet_comm_document_id: number | null;
  cabinet_response_date: string | null;
  cabinet_response_by: number | null;
  cabinet_response_by_name?: string | null;
  cabinet_response_document_id: number | null;
  cabinet_response_note: string;
  supervisor_ack_by: number | null;
  supervisor_ack_by_name?: string | null;
  supervisor_ack_at: string | null;
  supervisor_ack_note: string;
  cabinet_sent_date: string | null;
  cabinet_sent_by: number | null;
  cabinet_sent_by_name?: string | null;
  cabinet_sent_document_id: number | null;
  cabinet_sent_reference: string;
  return_reason: string;
  cancel_reason: string;
  latest_report_version: number;
  deadline_info: MissionDeadlineInfo;
}

export type MissionAlertLevel = 'none' | 'day3' | 'day5' | 'overdue';

export interface MissionDeadlineInfo {
  elapsed_days: number;
  remaining_days: number | null;
  overdue_days: number;
  alert_level: MissionAlertLevel;
  is_overdue: boolean;
}

/** Data local de hoje (YYYY-MM-DD) no fuso Atlantic/Cape_Verde. */
export function todayInCapeVerde(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: MISSION_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * Calcula a data-limite para entrega do relatório após `endDate`,
 * em dias seguidos (`calendar`) ou dias úteis (`working`, excluindo sábado/domingo e feriados).
 */
export function computeMissionReportDueDate(
  endDate: string,
  days: number = 5,
  mode: MissionCountingMode = 'calendar',
  holidays: string[] = [],
): string {
  const excluded = new Set(holidays.map(h => h.slice(0, 10)));
  const cursor = new Date(`${endDate.slice(0, 10)}T12:00:00Z`);
  let added = 0;
  let guard = 0;
  while (added < days) {
    if (++guard > 366) break;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const iso = cursor.toISOString().slice(0, 10);
    const weekday = cursor.getUTCDay(); // 0=Sun, 6=Sat
    if (mode === 'calendar' || (weekday !== 0 && weekday !== 6 && !excluded.has(iso))) {
      added++;
    }
  }
  return cursor.toISOString().slice(0, 10);
}

/** Conta os dias decorridos entre duas datas YYYY-MM-DD (exclusivo da primeira, inclusivo da segunda). */
export function countElapsedDays(
  fromDate: string,
  toDate: string,
  mode: MissionCountingMode = 'calendar',
  holidays: string[] = [],
): number {
  const start = new Date(`${fromDate.slice(0, 10)}T12:00:00Z`);
  const end = new Date(`${toDate.slice(0, 10)}T12:00:00Z`);
  if (end <= start) return 0;
  const excluded = new Set(holidays.map(h => h.slice(0, 10)));
  let count = 0;
  const cursor = new Date(start);
  let guard = 0;
  while (cursor < end) {
    if (++guard > 3660) break;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const iso = cursor.toISOString().slice(0, 10);
    const weekday = cursor.getUTCDay();
    if (mode === 'calendar' || (weekday !== 0 && weekday !== 6 && !excluded.has(iso))) {
      count++;
    }
  }
  return count;
}

/** Avalia o prazo e o nível de alerta (3.º dia, 5.º dia, Em atraso) em Atlantic/Cape_Verde. */
export function evaluateMissionDeadline(
  params: {
    end_date: string;
    report_due_date: string | null;
    mission_status: MissionStatus;
  },
  settings: Pick<MissionSettings, 'report_deadline_days' | 'counting_mode'>,
  holidays: string[] = [],
  now: Date = new Date(),
): MissionDeadlineInfo {
  const activeForReport = ['completed_mission', 'returned'].includes(params.mission_status);
  const due = params.report_due_date || computeMissionReportDueDate(params.end_date, settings.report_deadline_days, settings.counting_mode, holidays);
  const today = todayInCapeVerde(now);

  if (!activeForReport) {
    return {elapsed_days: 0, remaining_days: null, overdue_days: 0, alert_level: 'none', is_overdue: false};
  }

  const elapsed = countElapsedDays(params.end_date, today, settings.counting_mode, holidays);
  const remaining = today <= due ? countElapsedDays(today, due, settings.counting_mode, holidays) : 0;
  const overdue = today > due ? countElapsedDays(due, today, settings.counting_mode, holidays) : 0;

  let alert_level: MissionAlertLevel = 'none';
  if (overdue > 0) alert_level = 'overdue';
  else if (elapsed >= settings.report_deadline_days) alert_level = 'day5';
  else if (elapsed >= 3) alert_level = 'day3';

  return {
    elapsed_days: elapsed,
    remaining_days: remaining,
    overdue_days: overdue,
    alert_level,
    is_overdue: overdue > 0,
  };
}
