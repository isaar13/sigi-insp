-- Reestruturação do Módulo de Controlo de Estagiários (DGRH / INSP)
-- Migração 100% aditiva e não-destrutiva: preserva todos os dados de 042_hr_module.sql.

ALTER TABLE hr_internships
  -- Identificação
  ADD COLUMN IF NOT EXISTS id_number TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT '',
  -- Informação académica
  ADD COLUMN IF NOT EXISTS course TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS academic_level TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS study_year TEXT NOT NULL DEFAULT '',
  -- Informação do estágio
  ADD COLUMN IF NOT EXISTS modality TEXT NOT NULL DEFAULT 'presencial',
  ADD COLUMN IF NOT EXISTS internal_supervisor TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS external_supervisor TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS weekly_hours NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS schedule TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS internship_plan TEXT NOT NULL DEFAULT '',
  -- Informação financeira (visível apenas para utilizadores autorizados)
  ADD COLUMN IF NOT EXISTS stipend_amount NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS funding_entity TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS funding_start_date DATE,
  ADD COLUMN IF NOT EXISTS funding_end_date DATE,
  ADD COLUMN IF NOT EXISTS financial_notes TEXT NOT NULL DEFAULT '';

-- Permitir estado 'suspended' (Suspenso) preservando todos os existentes
ALTER TABLE hr_internships DROP CONSTRAINT IF EXISTS hr_internships_status_check;
ALTER TABLE hr_internships
  ADD CONSTRAINT hr_internships_status_check
  CHECK (status IN ('planned','active','suspended','completed','cancelled'));

ALTER TABLE hr_internships DROP CONSTRAINT IF EXISTS hr_internships_modality_check;
ALTER TABLE hr_internships
  ADD CONSTRAINT hr_internships_modality_check
  CHECK (modality IN ('presencial','hibrido','remoto'));

-- Documentação privada do estagiário
CREATE TABLE IF NOT EXISTS hr_internship_documents (
  id SERIAL PRIMARY KEY,
  internship_id INTEGER NOT NULL REFERENCES hr_internships(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL CHECK (doc_type IN (
    'cv','id_doc','hab_cert','school_decl','protocol','contract',
    'plan','responsibility_term','final_eval','completion_cert','other'
  )),
  title TEXT NOT NULL DEFAULT '',
  file_stored_name TEXT NOT NULL UNIQUE,
  file_original_name TEXT NOT NULL,
  file_mime TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size BETWEEN 1 AND 8388608),
  version INTEGER NOT NULL DEFAULT 1,
  uploaded_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_internship_documents_internship ON hr_internship_documents(internship_id, created_at DESC);
