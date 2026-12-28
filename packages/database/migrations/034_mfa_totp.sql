-- MFA TOTP por utilizador. SP-02.09.
-- Idempotente.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS totp_secret TEXT,
  ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS totp_enabled_at TIMESTAMPTZ;

-- Desafios MFA intermédios (criados após palavra-passe válida, antes de sessão)
CREATE TABLE IF NOT EXISTS mfa_challenges (
  token_hash  TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '5 minutes'
);
CREATE INDEX IF NOT EXISTS mfa_challenges_expires ON mfa_challenges(expires_at);
