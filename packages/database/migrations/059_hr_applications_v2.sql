-- Reestruturação do Módulo de Candidaturas Voluntárias e Banco de Talentos (DGRH / INSP)
-- Migração 100% aditiva e não-destrutiva: preserva todos os registos e CVs de 042_hr_module.sql.

ALTER TABLE hr_voluntary_applications
  ADD COLUMN IF NOT EXISTS birth_date DATE,
  ADD COLUMN IF NOT EXISTS locality TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS course TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS institution TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS training_area TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS specialization TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS completion_year INTEGER,
  ADD COLUMN IF NOT EXISTS experience_summary TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS years_experience NUMERIC(4,1),
  ADD COLUMN IF NOT EXISTS skills TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS interest_area TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS availability TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS evaluation_notes TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS evaluation_score NUMERIC(4,1),
  ADD COLUMN IF NOT EXISTS decision_note TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS internal_notes TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS retention_until DATE;

-- Ampliar estados permitidos preservando os existentes ('new','screening','interview','selected','archived')
ALTER TABLE hr_voluntary_applications DROP CONSTRAINT IF EXISTS hr_voluntary_applications_status_check;
ALTER TABLE hr_voluntary_applications
  ADD CONSTRAINT hr_voluntary_applications_status_check
  CHECK (status IN ('new','screening','shortlisted','interview','selected','rejected','talent_pool','archived'));

-- Documentação privada da candidatura (além do CV legado em hr_voluntary_applications)
CREATE TABLE IF NOT EXISTS hr_application_documents (
  id SERIAL PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES hr_voluntary_applications(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('cv','hab_cert','training_cert','cover_letter','other')),
  title TEXT NOT NULL DEFAULT '',
  file_stored_name TEXT NOT NULL UNIQUE,
  file_original_name TEXT NOT NULL,
  file_mime TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size BETWEEN 1 AND 8388608),
  uploaded_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_application_documents_app ON hr_application_documents(application_id, created_at DESC);

-- Gestão de entrevistas
CREATE TABLE IF NOT EXISTS hr_application_interviews (
  id SERIAL PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES hr_voluntary_applications(id) ON DELETE CASCADE,
  scheduled_at TIMESTAMPTZ NOT NULL,
  interviewers TEXT NOT NULL DEFAULT '',
  modality TEXT NOT NULL DEFAULT 'presencial' CHECK (modality IN ('presencial','online','telefone')),
  notes TEXT NOT NULL DEFAULT '',
  result TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed','cancelled')),
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_application_interviews_app ON hr_application_interviews(application_id, scheduled_at DESC);

-- Histórico automático de alterações e estados
CREATE TABLE IF NOT EXISTS hr_application_history (
  id SERIAL PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES hr_voluntary_applications(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  note TEXT NOT NULL DEFAULT '',
  actor_id INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_application_history_app ON hr_application_history(application_id, created_at DESC);
