-- Recursos Humanos (DGRH / SGRH): Efetividade Mensal, Estagiários,
-- Candidaturas Voluntárias e Ficha Administrativa do Colaborador.
-- Baseado no levantamento de Dados.zip (folhas de efetividade, estágios,
-- candidaturas e subconjunto não salarial do Primavera Public Sector v10).

-- 1) Tipos de ausência em falta para o Mapa de Efetividade Mensal
INSERT INTO process_types(key, name, "group", confidentiality, workflow, validation_reference) VALUES
  ('bereavement', 'Comunicação de ausência por nojo (luto)', 'absence', 'personal', '[{"label":"Conferência pelos Recursos Humanos","role":"hr","department_id":null}]', 'DGRH-EFETIVIDADE-2026'),
  ('authorized_absence', 'Ausência autorizada pelo superior hierárquico', 'absence', 'personal', '[{"label":"Validação pelo superior hierárquico","role":"manager","department_id":null},{"label":"Conferência pelos Recursos Humanos","role":"hr","department_id":null}]', 'DGRH-EFETIVIDADE-2026')
ON CONFLICT (key) DO NOTHING;

-- 2) Lançamentos manuais de efetividade (ex.: falta não justificada ou ajuste pelo RH)
CREATE TABLE IF NOT EXISTS hr_effectiveness_entries (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  department_id INTEGER REFERENCES departments(id),
  year INTEGER NOT NULL CHECK (year BETWEEN 1900 AND 2200),
  month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  category TEXT NOT NULL CHECK (category IN ('vacation','maternity','bereavement','sick_leave','authorized','unjustified')),
  days NUMERIC(5,2) NOT NULL CHECK (days > 0 AND days <= 31),
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_effectiveness_entries_period ON hr_effectiveness_entries(year, month, user_id);

CREATE TABLE IF NOT EXISTS hr_effectiveness_closes (
  year INTEGER NOT NULL CHECK (year BETWEEN 1900 AND 2200),
  month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  working_days INTEGER NOT NULL CHECK (working_days BETWEEN 1 AND 31),
  deduct_authorized BOOLEAN NOT NULL DEFAULT false,
  note TEXT NOT NULL DEFAULT '',
  closed_by INTEGER NOT NULL REFERENCES users(id),
  closed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (year, month)
);

-- 3) Controlo de Estagiários (registo único por estágio, filtrável por mês)
CREATE TABLE IF NOT EXISTS hr_internships (
  id SERIAL PRIMARY KEY,
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 160),
  training_area TEXT NOT NULL DEFAULT '',
  department_id INTEGER REFERENCES departments(id),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  duties TEXT NOT NULL DEFAULT '',
  internship_type TEXT NOT NULL DEFAULT 'curricular' CHECK (internship_type IN ('curricular','professional','other')),
  is_iefp BOOLEAN NOT NULL DEFAULT false,
  institution TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('planned','active','completed','cancelled')),
  notes TEXT NOT NULL DEFAULT '',
  sicif_record_id INTEGER REFERENCES institutional_area_records(id) ON DELETE SET NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  updated_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS hr_internships_dates ON hr_internships(start_date, end_date, status);
CREATE INDEX IF NOT EXISTS hr_internships_dept ON hr_internships(department_id);

-- 4) Candidaturas Voluntárias (pipeline de triagem + CV privado opcional)
CREATE TABLE IF NOT EXISTS hr_voluntary_applications (
  id SERIAL PRIMARY KEY,
  year INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 2200),
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 160),
  email TEXT NOT NULL DEFAULT '',
  nationality TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  application_date DATE NOT NULL,
  education_level TEXT NOT NULL DEFAULT '',
  desired_position TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','screening','interview','selected','archived')),
  notes TEXT NOT NULL DEFAULT '',
  cv_stored_name TEXT UNIQUE,
  cv_original_name TEXT,
  cv_mime TEXT,
  cv_size INTEGER CHECK (cv_size IS NULL OR cv_size BETWEEN 1 AND 8388608),
  created_by INTEGER NOT NULL REFERENCES users(id),
  updated_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_voluntary_applications_year_status ON hr_voluntary_applications(year, status);

-- 5) Ficha Administrativa do Colaborador (1:1 com users, subconjunto não salarial)
CREATE TABLE IF NOT EXISTS hr_employee_profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  short_name TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  locality TEXT NOT NULL DEFAULT '',
  postal_code TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT 'Cabo Verde',
  municipality TEXT NOT NULL DEFAULT '',
  parish TEXT NOT NULL DEFAULT '',
  nationality TEXT NOT NULL DEFAULT 'Cabo-verdiana',
  birthplace TEXT NOT NULL DEFAULT '',
  birth_date DATE,
  marital_status TEXT NOT NULL DEFAULT '',
  gender TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  mobile TEXT NOT NULL DEFAULT '',
  extension TEXT NOT NULL DEFAULT '',
  employee_number TEXT NOT NULL DEFAULT '',
  job_title TEXT NOT NULL DEFAULT '',
  profession TEXT NOT NULL DEFAULT '',
  staff_type TEXT NOT NULL DEFAULT '',
  establishment TEXT NOT NULL DEFAULT 'Sede — Praia',
  work_regime TEXT NOT NULL DEFAULT '',
  employment_status TEXT NOT NULL DEFAULT 'active' CHECK (employment_status IN ('active','inactive','leave','terminated')),
  professional_start_date DATE,
  notes TEXT NOT NULL DEFAULT '',
  updated_by INTEGER REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hr_employee_documents (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('bi_cc','passport','foreign_id','driving_license','other')),
  doc_number TEXT NOT NULL,
  issuer TEXT NOT NULL DEFAULT '',
  issue_date DATE,
  expiry_date DATE,
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_employee_documents_user ON hr_employee_documents(user_id);
CREATE INDEX IF NOT EXISTS hr_employee_documents_expiry ON hr_employee_documents(expiry_date) WHERE expiry_date IS NOT NULL;

CREATE TABLE IF NOT EXISTS hr_employee_contracts (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contract_type TEXT NOT NULL,
  employment_bond TEXT NOT NULL DEFAULT '',
  admission_date DATE NOT NULL,
  admission_reason TEXT NOT NULL DEFAULT '',
  probation_days INTEGER CHECK (probation_days IS NULL OR probation_days BETWEEN 0 AND 3650),
  duration_months INTEGER CHECK (duration_months IS NULL OR duration_months BETWEEN 1 AND 600),
  end_date DATE,
  notice_date DATE,
  dispatch_date DATE,
  official_gazette TEXT NOT NULL DEFAULT '',
  exit_date DATE,
  exit_reason TEXT NOT NULL DEFAULT '',
  is_current BOOLEAN NOT NULL DEFAULT true,
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_employee_contracts_user ON hr_employee_contracts(user_id, is_current);

CREATE TABLE IF NOT EXISTS hr_employee_career_events (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  step_level TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  start_date DATE NOT NULL,
  end_date DATE,
  points NUMERIC(8,2),
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_employee_career_events_user ON hr_employee_career_events(user_id, start_date DESC);

CREATE TABLE IF NOT EXISTS hr_employee_qualifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  education_level TEXT NOT NULL,
  field_of_study TEXT NOT NULL DEFAULT '',
  qualification_level TEXT NOT NULL DEFAULT '',
  institution TEXT NOT NULL DEFAULT '',
  obtained_date DATE,
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_employee_qualifications_user ON hr_employee_qualifications(user_id);
