-- A eliminação preserva as referências usadas pelo histórico e pela auditoria.
ALTER TABLE users ADD COLUMN deleted_at timestamptz;
ALTER TABLE vehicles ADD COLUMN deleted_at timestamptz;
-- As contas existentes mantêm o acesso atual; apenas credenciais temporárias são marcadas.
ALTER TABLE users ADD COLUMN must_change_password boolean NOT NULL DEFAULT false;
