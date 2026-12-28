-- Preserva a política atual até o administrador optar pelo modo de aviso.
ALTER TABLE settings ADD COLUMN lead_time_enforced boolean NOT NULL DEFAULT true;
