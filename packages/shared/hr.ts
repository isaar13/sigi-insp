import {z} from 'zod';

export const effectivenessCategories = {
  vacation: 'Férias',
  maternity: 'Licença Maternidade',
  bereavement: 'Nojo',
  sick_leave: 'Baixa Médica',
  authorized: 'Autorizada p/ Sup. Hierárquico',
  unjustified: 'Falta Não Justificada',
} as const;
export type EffectivenessCategory = keyof typeof effectivenessCategories;

export const internshipTypes = {
  curricular: 'Curricular',
  professional: 'Profissional',
  other: 'Outro',
} as const;
export type InternshipType = keyof typeof internshipTypes;

export const internshipStatuses = {
  planned: 'Previsto',
  active: 'Em curso',
  completed: 'Concluído',
  cancelled: 'Cancelado',
} as const;
export type InternshipStatus = keyof typeof internshipStatuses;

export const applicationStatuses = {
  new: 'Nova',
  screening: 'Em triagem',
  interview: 'Entrevista',
  selected: 'Selecionada',
  archived: 'Arquivo',
} as const;
export type ApplicationStatus = keyof typeof applicationStatuses;

export const employeeDocTypes = {
  bi_cc: 'Documento de Identificação (BI / CNI)',
  passport: 'Passaporte',
  foreign_id: 'Identificação de Estrangeiro',
  driving_license: 'Carta de Condução',
  other: 'Outro',
} as const;
export type EmployeeDocType = keyof typeof employeeDocTypes;

export const employmentStatuses = {
  active: 'Ativo',
  inactive: 'Inativo temporariamente',
  leave: 'Licença',
  terminated: 'Cessado',
} as const;
export type EmploymentStatus = keyof typeof employmentStatuses;

export const effectivenessEntrySchema = z.object({
  user_id: z.number().int().positive(),
  year: z.number().int().min(1900).max(2200),
  month: z.number().int().min(1).max(12),
  category: z.enum(['vacation', 'maternity', 'bereavement', 'sick_leave', 'authorized', 'unjustified']),
  days: z.number().positive().max(31),
  note: z.string().trim().max(500).default(''),
});

export const internshipSchema = z.object({
  full_name: z.string().trim().min(2).max(160),
  training_area: z.string().trim().max(160).default(''),
  department_id: z.number().int().positive().nullable().default(null),
  start_date: z.string().date(),
  end_date: z.string().date(),
  duties: z.string().trim().max(1000).default(''),
  internship_type: z.enum(['curricular', 'professional', 'other']).default('curricular'),
  is_iefp: z.boolean().default(false),
  institution: z.string().trim().max(200).default(''),
  status: z.enum(['planned', 'active', 'completed', 'cancelled']).default('active'),
  notes: z.string().trim().max(2000).default(''),
  sicif_record_id: z.number().int().positive().nullable().default(null),
}).refine(v => v.end_date >= v.start_date, {
  message: 'A data de término deve ser igual ou posterior à data de início.',
  path: ['end_date'],
});

export const voluntaryApplicationSchema = z.object({
  year: z.number().int().min(2000).max(2200),
  full_name: z.string().trim().min(2).max(160),
  email: z.string().trim().max(160).default(''),
  nationality: z.string().trim().max(100).default(''),
  phone: z.string().trim().max(50).default(''),
  application_date: z.string().date(),
  education_level: z.string().trim().max(160).default(''),
  desired_position: z.string().trim().max(160).default(''),
  status: z.enum(['new', 'screening', 'interview', 'selected', 'archived']).default('new'),
  notes: z.string().trim().max(2000).default(''),
});

export const employeeProfileSchema = z.object({
  short_name: z.string().trim().max(100).default(''),
  address: z.string().trim().max(250).default(''),
  locality: z.string().trim().max(120).default(''),
  postal_code: z.string().trim().max(30).default(''),
  country: z.string().trim().max(80).default('Cabo Verde'),
  municipality: z.string().trim().max(100).default(''),
  parish: z.string().trim().max(100).default(''),
  nationality: z.string().trim().max(100).default('Cabo-verdiana'),
  birthplace: z.string().trim().max(120).default(''),
  birth_date: z.string().date().nullable().default(null),
  marital_status: z.string().trim().max(50).default(''),
  gender: z.string().trim().max(30).default(''),
  phone: z.string().trim().max(40).default(''),
  mobile: z.string().trim().max(40).default(''),
  extension: z.string().trim().max(20).default(''),
  employee_number: z.string().trim().max(40).default(''),
  job_title: z.string().trim().max(140).default(''),
  profession: z.string().trim().max(140).default(''),
  staff_type: z.string().trim().max(100).default(''),
  establishment: z.string().trim().max(120).default('Sede — Praia'),
  work_regime: z.string().trim().max(100).default(''),
  employment_status: z.enum(['active', 'inactive', 'leave', 'terminated']).default('active'),
  professional_start_date: z.string().date().nullable().default(null),
  notes: z.string().trim().max(2000).default(''),
});

export const employeeDocumentSchema = z.object({
  doc_type: z.enum(['bi_cc', 'passport', 'foreign_id', 'driving_license', 'other']),
  doc_number: z.string().trim().min(1).max(80),
  issuer: z.string().trim().max(140).default(''),
  issue_date: z.string().date().nullable().default(null),
  expiry_date: z.string().date().nullable().default(null),
  notes: z.string().trim().max(500).default(''),
});

export const employeeContractSchema = z.object({
  contract_type: z.string().trim().min(2).max(120),
  employment_bond: z.string().trim().max(120).default(''),
  admission_date: z.string().date(),
  admission_reason: z.string().trim().max(200).default(''),
  probation_days: z.number().int().min(0).max(3650).nullable().default(null),
  duration_months: z.number().int().min(1).max(600).nullable().default(null),
  end_date: z.string().date().nullable().default(null),
  notice_date: z.string().date().nullable().default(null),
  dispatch_date: z.string().date().nullable().default(null),
  official_gazette: z.string().trim().max(120).default(''),
  exit_date: z.string().date().nullable().default(null),
  exit_reason: z.string().trim().max(200).default(''),
  is_current: z.boolean().default(true),
  notes: z.string().trim().max(1000).default(''),
});

export const employeeCareerSchema = z.object({
  category: z.string().trim().min(2).max(140),
  step_level: z.string().trim().max(60).default(''),
  reason: z.string().trim().max(200).default(''),
  start_date: z.string().date(),
  end_date: z.string().date().nullable().default(null),
  points: z.number().min(0).max(99999).nullable().default(null),
  notes: z.string().trim().max(500).default(''),
});

export const employeeQualificationSchema = z.object({
  education_level: z.string().trim().min(2).max(140),
  field_of_study: z.string().trim().max(140).default(''),
  qualification_level: z.string().trim().max(80).default(''),
  institution: z.string().trim().max(200).default(''),
  obtained_date: z.string().date().nullable().default(null),
  notes: z.string().trim().max(500).default(''),
});

export interface EffectivenessRow {
  user_id: number;
  name: string;
  department_id: number | null;
  department: string | null;
  vacation: number;
  maternity: number;
  bereavement: number;
  sick_leave: number;
  authorized: number;
  unjustified: number;
  effective_days: number;
  manual_entries: {id: number; category: EffectivenessCategory; days: number; note: string; created_at: string}[];
}

export interface EffectivenessReport {
  year: number;
  month: number;
  working_days: number;
  deduct_authorized: boolean;
  closed: {working_days: number; deduct_authorized: boolean; note: string; closed_by_name: string; closed_at: string} | null;
  holidays: {date: string; name: string}[];
  rows: EffectivenessRow[];
}

export interface InternshipRecord {
  id: number;
  full_name: string;
  training_area: string;
  department_id: number | null;
  department: string | null;
  start_date: string;
  end_date: string;
  duties: string;
  internship_type: InternshipType;
  is_iefp: boolean;
  institution: string;
  status: InternshipStatus;
  notes: string;
  sicif_record_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface VoluntaryApplicationRecord {
  id: number;
  year: number;
  full_name: string;
  email: string;
  nationality: string;
  phone: string;
  application_date: string;
  education_level: string;
  desired_position: string;
  status: ApplicationStatus;
  notes: string;
  cv_original_name: string | null;
  cv_size: number | null;
  created_at: string;
  updated_at: string;
}

export interface EmployeeSummary {
  user_id: number;
  name: string;
  email: string;
  active: boolean;
  department_id: number | null;
  department: string | null;
  employee_number: string;
  job_title: string;
  employment_status: EmploymentStatus;
  establishment: string;
  admission_date: string | null;
  contract_type: string | null;
  category: string | null;
  education_level: string | null;
  expiring_docs: number;
}
