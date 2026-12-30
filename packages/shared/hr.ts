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
  suspended: 'Suspenso',
  leave: 'Licença',
  inactive: 'Inativo',
  retired: 'Reformado',
  terminated: 'Cessado',
} as const;
export type EmploymentStatus = keyof typeof employmentStatuses;

export const documentCategories = {
  personal_id: 'A. Identificação pessoal',
  academic: 'B. Académicos e formação',
  professional: 'C. Profissionais',
  contractual: 'D. Contratuais e administrativos',
  occupational_health: 'E. Saúde ocupacional',
  other: 'F. Outros documentos',
} as const;
export type DocumentCategory = keyof typeof documentCategories;

export const lookupCatalogLabels = {
  professions: 'Profissões',
  job_titles: 'Cargos',
  categories: 'Categorias profissionais',
  staff_types: 'Tipos de pessoal',
  establishments: 'Estabelecimentos',
  work_regimes: 'Regimes de trabalho',
  employee_statuses: 'Estados do colaborador',
} as const;
export type LookupCatalogKey = keyof typeof lookupCatalogLabels;

export const careerEventTypes = {
  admissao: 'Admissão',
  cargo: 'Alteração de cargo',
  departamento: 'Mudança de departamento',
  promocao: 'Promoção',
  progressao: 'Progressão',
  categoria: 'Mudança de categoria',
  mobilidade: 'Mobilidade interna',
  nomeacao: 'Nomeação',
  avaliacao: 'Avaliação de desempenho',
  formacao: 'Formação profissional',
} as const;

export const genderOptions = ['Masculino', 'Feminino', 'Outro', 'Não indicado'] as const;
export const maritalStatusOptions = ['Solteiro', 'Casado', 'União de facto', 'Divorciado', 'Viúvo'] as const;

export const docStatusInfo = (expiryDate: string | null | undefined, hasFile = true): {key: 'valid' | 'expiring' | 'expired' | 'missing'; label: string} => {
  if (!hasFile) return {key: 'missing', label: 'Em falta'};
  if (!expiryDate) return {key: 'valid', label: 'Válido'};
  const today = new Date().toISOString().slice(0, 10);
  const d = String(expiryDate).slice(0, 10);
  if (d < today) return {key: 'expired', label: 'Expirado'};
  const diffDays = Math.ceil((new Date(`${d}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86400000);
  if (diffDays <= 30) return {key: 'expiring', label: `A expirar (${diffDays}d)`};
  return {key: 'valid', label: 'Válido'};
};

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

const optionalEmail = z.string().trim().max(160).default('').refine(v => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {message: 'Formato de email inválido.'});
const optionalPhone = z.string().trim().max(40).default('').refine(v => !v || /^[+\d\s\-().]{6,25}$/.test(v), {message: 'Formato de telefone inválido.'});

export const employeeProfileSchema = z.object({
  short_name: z.string().trim().max(100).default(''),
  nif: z.string().trim().max(20).default('').refine(v => !v || /^[0-9]{9}$/.test(v.replace(/\s+/g, '')), {message: 'O NIF deve conter 9 dígitos numéricos.'}),
  bi_cni: z.string().trim().max(40).default('').refine(v => !v || /^[A-Za-z0-9\-\/]{5,30}$/.test(v), {message: 'Formato de BI/CNI inválido.'}),
  address: z.string().trim().max(250).default(''),
  locality: z.string().trim().max(120).default(''),
  postal_code: z.string().trim().max(30).default(''),
  country: z.string().trim().max(80).default('Cabo Verde'),
  island: z.string().trim().max(100).default(''),
  municipality: z.string().trim().max(100).default(''),
  parish: z.string().trim().max(100).default(''),
  nationality: z.string().trim().max(100).default('Cabo-verdiana'),
  birthplace: z.string().trim().max(120).default(''),
  birth_country: z.string().trim().max(80).default('Cabo Verde'),
  birth_island: z.string().trim().max(100).default(''),
  birth_municipality: z.string().trim().max(100).default(''),
  birth_parish: z.string().trim().max(100).default(''),
  birth_date: z.string().date().nullable().default(null),
  marital_status: z.string().trim().max(50).default(''),
  gender: z.string().trim().max(30).default(''),
  phone: optionalPhone,
  mobile: optionalPhone,
  extension: z.string().trim().max(20).default(''),
  personal_email: optionalEmail,
  emergency_contact_name: z.string().trim().max(120).default(''),
  emergency_contact_phone: optionalPhone,
  emergency_contact_relation: z.string().trim().max(80).default(''),
  employee_number: z.string().trim().max(40).default(''),
  job_title: z.string().trim().max(140).default(''),
  profession: z.string().trim().max(140).default(''),
  category: z.string().trim().max(140).default(''),
  staff_type: z.string().trim().max(100).default(''),
  establishment: z.string().trim().max(120).default('Sede — Praia'),
  work_regime: z.string().trim().max(100).default(''),
  employment_status: z.enum(['active', 'suspended', 'leave', 'inactive', 'retired', 'terminated']).default('active'),
  professional_start_date: z.string().date().nullable().default(null),
  notes: z.string().trim().max(2000).default(''),
}).superRefine((val, ctx) => {
  const today = new Date().toISOString().slice(0, 10);
  if (val.birth_date && val.birth_date > today) {
    ctx.addIssue({code: 'custom', path: ['birth_date'], message: 'A data de nascimento não pode ser futura.'});
  }
  if (val.birth_date && val.professional_start_date && val.professional_start_date <= val.birth_date) {
    ctx.addIssue({code: 'custom', path: ['professional_start_date'], message: 'O início de funções deve ser posterior à data de nascimento.'});
  }
});

export const employeeDocumentSchema = z.object({
  category: z.enum(['personal_id', 'academic', 'professional', 'contractual', 'occupational_health', 'other']).default('personal_id'),
  doc_type: z.string().trim().min(1).max(80),
  doc_type_id: z.number().int().positive().nullable().default(null),
  contract_id: z.number().int().positive().nullable().default(null),
  doc_number: z.string().trim().min(1).max(80),
  issuer: z.string().trim().max(140).default(''),
  issue_date: z.string().date().nullable().default(null),
  expiry_date: z.string().date().nullable().default(null),
  is_sensitive: z.boolean().default(false),
  notes: z.string().trim().max(500).default(''),
}).refine(v => !(v.issue_date && v.expiry_date && v.expiry_date < v.issue_date), {
  message: 'A data de validade não pode ser anterior à data de emissão.',
  path: ['expiry_date'],
});

export const employeeContractSchema = z.object({
  contract_type: z.string().trim().min(2).max(120),
  contract_number: z.string().trim().max(80).default(''),
  employment_bond: z.string().trim().max(120).default(''),
  signed_date: z.string().date().nullable().default(null),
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
  job_title: z.string().trim().max(140).default(''),
  department_id: z.number().int().positive().nullable().default(null),
  remuneration: z.number().min(0).max(99999999).nullable().default(null),
  work_regime: z.string().trim().max(100).default(''),
  status: z.enum(['active', 'renewed', 'suspended', 'ended', 'cancelled']).default('active'),
  parent_contract_id: z.number().int().positive().nullable().default(null),
  is_current: z.boolean().default(true),
  notes: z.string().trim().max(1000).default(''),
}).refine(v => !(v.end_date && v.end_date < v.admission_date), {
  message: 'A data de término não pode ser anterior à data de início.',
  path: ['end_date'],
});

export const employeeCareerSchema = z.object({
  event_type: z.string().trim().min(1).max(60).default('cargo'),
  category: z.string().trim().min(2).max(140),
  job_title: z.string().trim().max(140).default(''),
  department_id: z.number().int().positive().nullable().default(null),
  step_level: z.string().trim().max(60).default(''),
  reason: z.string().trim().max(200).default(''),
  start_date: z.string().date(),
  end_date: z.string().date().nullable().default(null),
  points: z.number().min(0).max(99999).nullable().default(null),
  notes: z.string().trim().max(500).default(''),
});

export const employeeQualificationSchema = z.object({
  education_level: z.string().trim().min(2).max(140),
  course: z.string().trim().max(160).default(''),
  field_of_study: z.string().trim().max(140).default(''),
  qualification_level: z.string().trim().max(80).default(''),
  academic_degree: z.string().trim().max(100).default(''),
  institution: z.string().trim().max(200).default(''),
  country: z.string().trim().max(80).default('Cabo Verde'),
  completion_year: z.number().int().min(1940).max(2100).nullable().default(null),
  classification: z.string().trim().max(60).default(''),
  obtained_date: z.string().date().nullable().default(null),
  notes: z.string().trim().max(500).default(''),
});

export interface EffectivenessMissionSummary {
  process_id: number;
  reference: string;
  destination: string;
  start_date: string;
  end_date: string;
  status: string;
}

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
  mission_days?: number;
  active_missions?: EffectivenessMissionSummary[];
  effective_days: number;
  manual_entries: {id: number; category: EffectivenessCategory; days: number; note: string; created_at: string}[];
}

export interface HrMissionRecord {
  process_id: number;
  reference: string;
  user_id: number;
  employee_name: string;
  employee_number: string | null;
  department_id: number | null;
  department: string | null;
  start_date: string;
  end_date: string;
  destination: string;
  purpose: string;
  mission_status: string;
  mission_status_label: string;
  role_in_mission: 'lead' | 'participant';
  has_overlap: boolean;
  overlap_detail: string | null;
}

export interface AvailabilityCalendarEvent {
  kind: 'leave' | 'absence' | 'sick_leave' | 'mission';
  label: string;
  reference: string;
  start_date: string;
  end_date: string;
  status: string;
  detail: string;
}

export interface AvailabilityCalendarRow {
  user_id: number;
  name: string;
  employee_number: string | null;
  department_id: number | null;
  department: string | null;
  events: AvailabilityCalendarEvent[];
  overlap_dates: string[];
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
