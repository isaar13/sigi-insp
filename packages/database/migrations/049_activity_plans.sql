-- 049_activity_plans.sql
-- Módulo de Plano de Atividades, Autoavaliação/Balanço e Relatório de Atividades (Fase 1)
-- Integrado dentro de cada Hub de Serviço/Departamento (/areas/:codigo/plano-atividades)

CREATE TABLE IF NOT EXISTS activity_plans (
  id SERIAL PRIMARY KEY,
  workspace_code VARCHAR(60) NOT NULL REFERENCES institutional_workspaces(code) ON DELETE RESTRICT,
  year INTEGER NOT NULL CHECK (year >= 2020 AND year <= 2100),
  status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved')),
  intro_text TEXT NOT NULL DEFAULT '',
  strategic_objectives_text TEXT NOT NULL DEFAULT '',
  main_gains_text TEXT NOT NULL DEFAULT '',
  final_considerations_text TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workspace_code, year)
);

CREATE TABLE IF NOT EXISTS activity_plan_items (
  id SERIAL PRIMARY KEY,
  plan_id INTEGER NOT NULL REFERENCES activity_plans(id) ON DELETE CASCADE,
  axis VARCHAR(160) NOT NULL DEFAULT '',
  general_objective TEXT NOT NULL DEFAULT '',
  department_unit_id INTEGER REFERENCES task_units(id) ON DELETE SET NULL,
  pe_objective TEXT NOT NULL DEFAULT '',
  activity TEXT NOT NULL,
  product TEXT NOT NULL DEFAULT '',
  indicator TEXT NOT NULL DEFAULT '',
  schedule VARCHAR(120) NOT NULL DEFAULT '',
  responsible_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  partner VARCHAR(240) NOT NULL DEFAULT '',
  budget_oe NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (budget_oe >= 0),
  budget_to_mobilize NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (budget_to_mobilize >= 0),
  is_planned BOOLEAN NOT NULL DEFAULT TRUE,
  execution_status VARCHAR(24) NOT NULL DEFAULT 'nao_realizada'
    CHECK (execution_status IN ('realizada', 'em_curso', 'nao_realizada')),
  indicator_result TEXT NOT NULL DEFAULT '',
  non_execution_reason TEXT NOT NULL DEFAULT '',
  period VARCHAR(16) NOT NULL DEFAULT 'Anual'
    CHECK (period IN ('Q1', 'Q2', 'Q3', 'Anual')),
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS activity_plan_events (
  id SERIAL PRIMARY KEY,
  plan_id INTEGER NOT NULL REFERENCES activity_plans(id) ON DELETE CASCADE,
  title VARCHAR(240) NOT NULL,
  event_type VARCHAR(80) NOT NULL DEFAULT 'Evento',
  period VARCHAR(16) NOT NULL DEFAULT 'Anual'
    CHECK (period IN ('Q1', 'Q2', 'Q3', 'Anual')),
  event_date DATE,
  participants INTEGER CHECK (participants IS NULL OR participants >= 0),
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_plans_workspace_year ON activity_plans(workspace_code, year DESC);
CREATE INDEX IF NOT EXISTS idx_activity_plan_items_plan ON activity_plan_items(plan_id, period);
CREATE INDEX IF NOT EXISTS idx_activity_plan_events_plan ON activity_plan_events(plan_id, period);
