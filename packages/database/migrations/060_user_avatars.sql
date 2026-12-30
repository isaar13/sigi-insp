-- Fotografia de perfil dos utilizadores do SIGI-INSP
-- Migração 100% aditiva e não-destrutiva.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS avatar_stored_name TEXT,
  ADD COLUMN IF NOT EXISTS avatar_mime TEXT,
  ADD COLUMN IF NOT EXISTS avatar_updated_at TIMESTAMPTZ;
