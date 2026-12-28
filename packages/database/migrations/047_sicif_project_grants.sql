-- Perfis de acesso à Gestão de Projetos de Investigação (SICIF / INSP Monitor)
-- Espelha exatamente os 3 perfis do insp-monitor original:
--   admin       -> vê e gere todos os projetos de todos os departamentos
--   coordinator -> vê, cria, edita e apaga apenas projetos do seu departamento
--   viewer      -> consulta todos os projetos (sem criar/editar/apagar)

CREATE TABLE IF NOT EXISTS sicif_project_grants (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin','coordinator','viewer')),
  department TEXT,
  justification TEXT NOT NULL CHECK (length(trim(justification)) BETWEEN 5 AND 1000),
  granted_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (role <> 'coordinator' OR (department IS NOT NULL AND trim(department) <> ''))
);
CREATE INDEX IF NOT EXISTS idx_sicif_grants_user ON sicif_project_grants(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sicif_grants_unique
  ON sicif_project_grants(user_id, role, coalesce(department, ''));
