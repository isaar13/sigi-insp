ALTER TABLE drivers ALTER COLUMN phone DROP NOT NULL;
ALTER TABLE drivers ALTER COLUMN license_number DROP NOT NULL;
ALTER TABLE drivers ALTER COLUMN license_expiry DROP NOT NULL;
-- Só ativar depois de identificar a carta e confirmar a validade.
ALTER TABLE drivers ADD CONSTRAINT drivers_pending_details_inactive
  CHECK (status = 'inactive' OR (license_number IS NOT NULL AND license_expiry IS NOT NULL));
