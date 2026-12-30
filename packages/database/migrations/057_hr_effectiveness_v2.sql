-- Reestruturação do Módulo de Efetividade (DGRH / INSP)
-- Migração 100% aditiva e não-destrutiva: preserva todos os dados de 042_hr_module.sql.

-- 1) Categorias e tipos de ocorrência administráveis
CREATE TABLE IF NOT EXISTS hr_occurrence_types (
  id SERIAL PRIMARY KEY,
  category_group TEXT NOT NULL CHECK (category_group IN (
    'faltas','licencas','saude','ferias','dispensas','servico','horario'
  )),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  maps_to_legacy TEXT NOT NULL DEFAULT 'unjustified' CHECK (maps_to_legacy IN (
    'vacation','maternity','bereavement','sick_leave','authorized','unjustified'
  )),
  deducts_effective_days BOOLEAN NOT NULL DEFAULT true,
  payroll_impact BOOLEAN NOT NULL DEFAULT false,
  requires_document BOOLEAN NOT NULL DEFAULT false,
  is_sensitive BOOLEAN NOT NULL DEFAULT false,
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed idempotente das 7 categorias (A–G) e 26 tipos
INSERT INTO hr_occurrence_types(category_group, code, name, maps_to_legacy, deducts_effective_days, payroll_impact, requires_document, is_sensitive, sort_order) VALUES
  -- A. Faltas
  ('faltas','falta_justificada','Falta justificada','authorized',true,false,true,false,10),
  ('faltas','falta_injustificada','Falta injustificada','unjustified',true,true,false,false,11),
  ('faltas','falta_motivo_pessoal','Falta por motivo pessoal','authorized',true,false,false,false,12),
  ('faltas','falta_assistencia_familia','Falta por assistência à família','authorized',true,false,true,false,13),
  ('faltas','falecimento_familiar','Falecimento de familiar (Nojo)','bereavement',true,false,true,false,14),
  -- B. Licenças
  ('licencas','licenca_maternidade','Licença de maternidade','maternity',true,false,true,true,20),
  ('licencas','licenca_paternidade','Licença de paternidade','maternity',true,false,true,false,21),
  ('licencas','licenca_parental','Licença parental','maternity',true,false,true,false,22),
  ('licencas','licenca_sem_vencimento','Licença sem vencimento','unjustified',true,true,true,false,23),
  ('licencas','outras_licencas','Outras licenças','authorized',true,false,true,false,24),
  -- C. Saúde
  ('saude','baixa_medica','Baixa médica','sick_leave',true,false,true,true,30),
  ('saude','consulta_medica','Consulta médica','sick_leave',true,false,true,true,31),
  ('saude','acidente_trabalho','Acidente de trabalho','sick_leave',true,false,true,true,32),
  ('saude','assistencia_medica','Assistência médica','sick_leave',true,false,true,true,33),
  -- D. Férias
  ('ferias','ferias_anuais','Férias anuais','vacation',true,false,false,false,40),
  ('ferias','ferias_acumuladas','Férias acumuladas','vacation',true,false,false,false,41),
  ('ferias','ferias_antecipadas','Férias antecipadas','vacation',true,false,false,false,42),
  -- E. Dispensas
  ('dispensas','dispensa_autorizada','Dispensa autorizada','authorized',false,false,false,false,50),
  ('dispensas','tolerancia_ponto','Tolerância de ponto','authorized',false,false,false,false,51),
  ('dispensas','dispensa_institucional','Dispensa institucional','authorized',false,false,false,false,52),
  -- F. Serviço
  ('servico','missao_servico','Missão de serviço','authorized',false,false,false,false,60),
  ('servico','formacao_profissional','Formação profissional','authorized',false,false,true,false,61),
  ('servico','trabalho_externo','Trabalho externo','authorized',false,false,false,false,62),
  ('servico','representacao_institucional','Representação institucional','authorized',false,false,false,false,63),
  -- G. Horário
  ('horario','atraso','Atraso','authorized',false,false,false,false,70),
  ('horario','saida_antecipada','Saída antecipada','authorized',false,false,false,false,71),
  ('horario','ausencia_temporaria','Ausência temporária','authorized',false,false,false,false,72)
ON CONFLICT (code) DO NOTHING;

-- 2) Extensão aditiva de hr_effectiveness_entries (preserva todos os registos existentes como 'approved')
ALTER TABLE hr_effectiveness_entries
  ADD COLUMN IF NOT EXISTS occurrence_group TEXT NOT NULL DEFAULT 'faltas',
  ADD COLUMN IF NOT EXISTS occurrence_type TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS start_date DATE,
  ADD COLUMN IF NOT EXISTS end_date DATE,
  ADD COLUMN IF NOT EXISTS period TEXT NOT NULL DEFAULT 'full_day',
  ADD COLUMN IF NOT EXISTS start_time TEXT,
  ADD COLUMN IF NOT EXISTS end_time TEXT,
  ADD COLUMN IF NOT EXISTS hours NUMERIC(6,2),
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'approved',
  ADD COLUMN IF NOT EXISTS approved_by INTEGER REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approval_note TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS cancelled_by INTEGER REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS file_stored_name TEXT,
  ADD COLUMN IF NOT EXISTS file_original_name TEXT,
  ADD COLUMN IF NOT EXISTS file_mime TEXT,
  ADD COLUMN IF NOT EXISTS file_size INTEGER,
  ADD COLUMN IF NOT EXISTS is_sensitive BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE hr_effectiveness_entries DROP CONSTRAINT IF EXISTS hr_effectiveness_entries_status_check;
ALTER TABLE hr_effectiveness_entries
  ADD CONSTRAINT hr_effectiveness_entries_status_check
  CHECK (status IN ('pending','approved','rejected','cancelled'));

ALTER TABLE hr_effectiveness_entries DROP CONSTRAINT IF EXISTS hr_effectiveness_entries_period_check;
ALTER TABLE hr_effectiveness_entries
  ADD CONSTRAINT hr_effectiveness_entries_period_check
  CHECK (period IN ('full_day','half_day_am','half_day_pm','hours'));

-- 3) Histórico de alterações e aprovações das ocorrências
CREATE TABLE IF NOT EXISTS hr_occurrence_history (
  id SERIAL PRIMARY KEY,
  entry_id INTEGER NOT NULL REFERENCES hr_effectiveness_entries(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  actor_id INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_occurrence_history_entry ON hr_occurrence_history(entry_id, created_at DESC);
