-- Integração Missões de Serviço ↔ Recursos Humanos / Efetividade
-- Migração aditiva: não altera nem duplica processos ou colaboradores existentes.

CREATE TABLE IF NOT EXISTS service_mission_participants (
  process_id INTEGER NOT NULL REFERENCES service_missions(process_id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  role_in_mission TEXT NOT NULL DEFAULT 'participant' CHECK (role_in_mission IN ('lead', 'participant')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (process_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_service_mission_participants_user
  ON service_mission_participants(user_id);

-- Associa automaticamente o colaborador responsável das missões já existentes
INSERT INTO service_mission_participants (process_id, user_id, role_in_mission)
SELECT sm.process_id, p.owner_id, 'lead'
FROM service_missions sm
JOIN administrative_processes p ON p.id = sm.process_id
ON CONFLICT (process_id, user_id) DO NOTHING;
