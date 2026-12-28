-- Registo de execuções do worker para monitorização de disponibilidade. SP-19.08.
-- Idempotente.
CREATE TABLE IF NOT EXISTS health_checks (
  id          SERIAL PRIMARY KEY,
  checked_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  component   TEXT NOT NULL,          -- 'worker', 'database', 'email_queue'
  status      TEXT NOT NULL,          -- 'ok', 'warning', 'error'
  latency_ms  INTEGER,                -- latência medida em ms (opcional)
  detail      TEXT                    -- mensagem opcional
);
CREATE INDEX IF NOT EXISTS health_checks_component_at ON health_checks(component, checked_at DESC);

-- Manter apenas os últimos 7 dias de registos (limpeza feita pelo worker)
