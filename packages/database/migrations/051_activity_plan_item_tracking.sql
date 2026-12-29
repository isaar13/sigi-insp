-- 051_activity_plan_item_tracking.sql
-- Fase A: Campos de execução, evidência, desvios, prioridade e responsável textual
-- no Plano de Atividades, alinhados com a planilha INC v2 e Excel SVS 2027.

ALTER TABLE activity_plan_items
  ADD COLUMN IF NOT EXISTS pe_initiative_code VARCHAR(40) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pct_execution SMALLINT NOT NULL DEFAULT 0
    CHECK (pct_execution IN (0, 25, 50, 75, 100)),
  ADD COLUMN IF NOT EXISTS completion_date DATE,
  ADD COLUMN IF NOT EXISTS evidence TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS deviation_cause VARCHAR(160) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS deviation_description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS corrective_action TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS new_deadline VARCHAR(120) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_priority BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS responsible_label VARCHAR(160) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT '';
