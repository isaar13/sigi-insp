import {z} from 'zod';

export const cmincMeetingTypes = ['Ordinária', 'Extraordinária', 'Reconvocada (sem quórum)'] as const;
export const cmincAttendanceStatuses = ['P', 'R', 'FJ', 'F'] as const;
export type CmincAttendanceStatus = (typeof cmincAttendanceStatuses)[number];
export const cmincDeliberationStatuses = ['Não iniciada', 'Em curso', 'Concluída', 'Adiada', 'Cancelada'] as const;

export const cmincAttendanceLabels: Record<CmincAttendanceStatus, string> = {
  P: 'Presente (P)',
  R: 'Representado (R)',
  FJ: 'Falta justificada (FJ)',
  F: 'Falta não comunicada (F)',
};

export const cmincDutyLabels = [
  'i. Participa nas reuniões',
  'ii. Representa a CMINC quando solicitado',
  'iii. Plano/relatório de atividades e CNOESP',
  'iv. Mobiliza serviços para vigilância e resposta',
  'v. Propõe técnicos para a ERR',
  'vi. Partilha dados com o Observatório',
  'vii. Integra o Plano Estratégico nos planos operacionais',
  'viii. Cumpre os procedimentos de M&A',
  'ix. Projetos de investigação conjuntos',
  'x. Identifica atividades formativas',
  'xi. Sigilo e ética',
] as const;

export const cmincMeetingSchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100).optional().default(2027),
  code: z.string().trim().min(1).max(30),
  meeting_type: z.enum(cmincMeetingTypes).optional().default('Ordinária'),
  planned_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  held_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  notice_sent_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  agenda_docs_sent: z.boolean().optional().default(false),
  quorum_reached: z.boolean().optional().default(false),
  deliberations_count: z.coerce.number().int().min(0).optional().default(0),
  carried_over_count: z.coerce.number().int().min(0).optional().default(0),
  draft_minutes_sent_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  minutes_approved_signed: z.boolean().optional().default(false),
  minutes_archive_url: z.string().trim().max(1000).optional().default(''),
  notes: z.string().trim().max(2000).optional().default(''),
});

export const cmincAttendanceSchema = z.object({
  meeting_id: z.coerce.number().int().positive(),
  institution_id: z.coerce.number().int().positive(),
  status: z.enum(cmincAttendanceStatuses).nullable(),
});

export const cmincDeliberationSchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100).optional().default(2027),
  code: z.string().trim().min(1).max(40),
  meeting_code: z.string().trim().max(40).optional().default(''),
  description: z.string().trim().min(2).max(2000),
  responsible: z.string().trim().max(240).optional().default(''),
  due_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  status: z.enum(cmincDeliberationStatuses).optional().default('Não iniciada'),
  completion_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().default(null),
  article_ref: z.string().trim().max(160).optional().default(''),
  evidence: z.string().trim().max(1000).optional().default(''),
  notes: z.string().trim().max(2000).optional().default(''),
});

const dutyScore = z.coerce.number().int().min(0).max(2).nullable().optional().default(null);

export const cmincDutySchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100).optional().default(2027),
  institution_id: z.coerce.number().int().positive(),
  d1: dutyScore,
  d2: dutyScore,
  d3: dutyScore,
  d4: dutyScore,
  d5: dutyScore,
  d6: dutyScore,
  d7: dutyScore,
  d8: dutyScore,
  d9: dutyScore,
  d10: dutyScore,
  d11: dutyScore,
  evidence: z.string().trim().max(2000).optional().default(''),
});

export const cmincIndicatorSchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100).optional().default(2027),
  code: z.string().trim().min(1).max(40),
  title: z.string().trim().min(2).max(1000),
  target_value: z.coerce.number().nullable().optional().default(null),
  current_value: z.coerce.number().nullable().optional().default(null),
  dimension: z.string().trim().max(240).optional().default(''),
  article_ref: z.string().trim().max(160).optional().default(''),
  ind_type: z.string().trim().max(80).optional().default('Processo'),
  calc_method: z.string().trim().max(1000).optional().default(''),
  data_source: z.string().trim().max(500).optional().default(''),
  frequency: z.string().trim().max(80).optional().default('Trimestral'),
  responsible: z.string().trim().max(240).optional().default(''),
  baseline: z.string().trim().max(240).optional().default(''),
  notes: z.string().trim().max(2000).optional().default(''),
});

export interface CmincInstitution {
  id: number;
  name: string;
  representative: string;
  sort_order: number;
}

export interface CmincMeeting {
  id: number;
  year: number;
  code: string;
  meeting_type: string;
  planned_date: string | null;
  held_date: string | null;
  notice_sent_date: string | null;
  agenda_docs_sent: boolean;
  quorum_reached: boolean;
  deliberations_count: number;
  carried_over_count: number;
  draft_minutes_sent_date: string | null;
  minutes_approved_signed: boolean;
  minutes_archive_url: string;
  notes: string;
}

export interface CmincAttendanceRow {
  meeting_id: number;
  institution_id: number;
  status: CmincAttendanceStatus;
}

export interface CmincDeliberation {
  id: number;
  year: number;
  code: string;
  meeting_code: string;
  description: string;
  responsible: string;
  due_date: string | null;
  status: string;
  completion_date: string | null;
  article_ref: string;
  evidence: string;
  notes: string;
}

export interface CmincDutyRow {
  id?: number;
  year: number;
  institution_id: number;
  d1: number | null;
  d2: number | null;
  d3: number | null;
  d4: number | null;
  d5: number | null;
  d6: number | null;
  d7: number | null;
  d8: number | null;
  d9: number | null;
  d10: number | null;
  d11: number | null;
  evidence: string;
}

export interface CmincIndicator {
  id: number;
  year: number;
  code: string;
  title: string;
  target_value: number | null;
  current_value: number | null;
  dimension: string;
  article_ref: string;
  ind_type: string;
  calc_method: string;
  data_source: string;
  frequency: string;
  responsible: string;
  baseline: string;
  notes: string;
}

function diffDays(fromIso: string | null, toIso: string | null): number | null {
  if (!fromIso || !toIso) return null;
  const a = new Date(`${fromIso}T00:00:00Z`).getTime();
  const b = new Date(`${toIso}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000);
}

export function computeMeetingMetrics(m: CmincMeeting) {
  const refDate = m.held_date || m.planned_date;
  const noticeLeadDays = diffDays(m.notice_sent_date, refDate);
  const noticeOnTime = noticeLeadDays !== null ? noticeLeadDays >= 8 : null;
  const draftLeadDays = diffDays(m.draft_minutes_sent_date, refDate);
  const draftOnTime = draftLeadDays !== null ? draftLeadDays >= 5 : null;

  const checks: boolean[] = [];
  if (m.held_date) {
    checks.push(noticeOnTime === true);
    checks.push(Boolean(m.agenda_docs_sent));
    checks.push(Boolean(m.quorum_reached));
    checks.push(draftOnTime === true);
    checks.push(Boolean(m.minutes_approved_signed));
  }
  const compliancePct = checks.length > 0 ? Math.round((checks.filter(Boolean).length / checks.length) * 100) : null;
  return {noticeLeadDays, noticeOnTime, draftLeadDays, draftOnTime, compliancePct};
}

export function computeDeliberationStatus(d: CmincDeliberation): {situation: string; daysOverdue: number} {
  if (d.status === 'Cancelada') return {situation: 'Cancelada', daysOverdue: 0};
  if (d.status === 'Concluída') return {situation: 'Concluída', daysOverdue: 0};
  if (!d.due_date) return {situation: d.status === 'Em curso' ? 'Em curso' : 'Sem prazo', daysOverdue: 0};
  const today = new Date().toISOString().slice(0, 10);
  const overdue = diffDays(d.due_date, today) || 0;
  if (overdue > 0) return {situation: 'Em atraso', daysOverdue: overdue};
  return {situation: 'No prazo', daysOverdue: 0};
}

export function computeDutyCompliance(row: CmincDutyRow | undefined): {pct: number | null; label: string} {
  if (!row) return {pct: null, label: 'Sem avaliação'};
  const scores = [row.d1, row.d2, row.d3, row.d4, row.d5, row.d6, row.d7, row.d8, row.d9, row.d10, row.d11].filter(
    (v): v is number => v !== null && v !== undefined,
  );
  if (!scores.length) return {pct: null, label: 'Sem avaliação'};
  const sum = scores.reduce((a, b) => a + b, 0);
  const pct = Math.round((sum / (scores.length * 2)) * 100);
  const label = pct >= 85 ? 'Cumpre' : pct >= 50 ? 'Parcial' : 'Não cumpre';
  return {pct, label};
}

export function computeIndicatorState(ind: CmincIndicator): 'Cumprido' | 'Em progresso' | 'Abaixo da meta' | 'Sem dados' {
  if (ind.target_value === null || ind.current_value === null || ind.target_value <= 0) return 'Sem dados';
  const ratio = Number(ind.current_value) / Number(ind.target_value);
  if (ratio >= 1) return 'Cumprido';
  if (ratio >= 0.7) return 'Em progresso';
  return 'Abaixo da meta';
}
