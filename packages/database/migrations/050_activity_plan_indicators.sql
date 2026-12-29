-- 050_activity_plan_indicators.sql
-- Fase 2: Séries de indicadores mensais para gráficos de acompanhamento e balanço

CREATE TABLE IF NOT EXISTS activity_plan_indicators (
  id SERIAL PRIMARY KEY,
  plan_id INTEGER NOT NULL REFERENCES activity_plans(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  unit VARCHAR(60) NOT NULL DEFAULT '',
  target_annual NUMERIC(14, 2) CHECK (target_annual IS NULL OR target_annual >= 0),
  m1 NUMERIC(14, 2) NOT NULL DEFAULT 0,
  m2 NUMERIC(14, 2) NOT NULL DEFAULT 0,
  m3 NUMERIC(14, 2) NOT NULL DEFAULT 0,
  m4 NUMERIC(14, 2) NOT NULL DEFAULT 0,
  m5 NUMERIC(14, 2) NOT NULL DEFAULT 0,
  m6 NUMERIC(14, 2) NOT NULL DEFAULT 0,
  m7 NUMERIC(14, 2) NOT NULL DEFAULT 0,
  m8 NUMERIC(14, 2) NOT NULL DEFAULT 0,
  m9 NUMERIC(14, 2) NOT NULL DEFAULT 0,
  m10 NUMERIC(14, 2) NOT NULL DEFAULT 0,
  m11 NUMERIC(14, 2) NOT NULL DEFAULT 0,
  m12 NUMERIC(14, 2) NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_plan_indicators_plan ON activity_plan_indicators(plan_id);
