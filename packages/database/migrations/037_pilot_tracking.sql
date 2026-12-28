-- Rastreamento do piloto e pontos focais. SP-20.04/20.06.
-- Idempotente.
CREATE TABLE IF NOT EXISTS pilot_focal_points (
  id          SERIAL PRIMARY KEY,
  workspace_code TEXT NOT NULL CHECK(workspace_code IN ('conselho','saf','investigacao','laboratorios','observatorio','cooperacao')),
  user_id     INTEGER NOT NULL REFERENCES users(id),
  role        TEXT NOT NULL DEFAULT 'focal_point' CHECK(role IN ('focal_point','validator','observer')),
  notes       TEXT NOT NULL DEFAULT '',
  registered_by INTEGER NOT NULL REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(workspace_code,user_id)
);

CREATE TABLE IF NOT EXISTS pilot_checklist (
  id          SERIAL PRIMARY KEY,
  scenario_id TEXT NOT NULL,  -- ex: 'P01', 'P02', …, 'P12'
  workspace_code TEXT,
  description TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','in_progress','passed','failed','skipped')),
  evidence    TEXT NOT NULL DEFAULT '',
  executed_by INTEGER REFERENCES users(id),
  executed_at TIMESTAMPTZ,
  notes       TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS pilot_checklist_scenario ON pilot_checklist(scenario_id);

-- Inserir cenários P01–P12 do roteiro (idempotente)
INSERT INTO pilot_checklist(scenario_id,description) VALUES
  ('P01','Autenticação e acesso por perfil'),
  ('P02','Vínculo institucional e revogação'),
  ('P03','Delegação de função e acesso por substituto'),
  ('P04','Requisição de bens — fluxo completo Laboratórios → SAF → decisor → receção'),
  ('P05','Verificação de stock e movimento com origem em requisição'),
  ('P06','Expediente — processo com etapas e documentação'),
  ('P07','Férias e ausências — submissão e aprovação'),
  ('P08','Transporte — pedido, aprovação, saída e regresso'),
  ('P09','Registo de área — criar, editar, arquivar com versionamento'),
  ('P10','Painel executivo e analytics por área'),
  ('P11','Exportação de dados (CSV/JSON) e auditoria'),
  ('P12','Recuperação — aplicar backup e verificar dados anteriores')
ON CONFLICT(scenario_id) DO NOTHING;
