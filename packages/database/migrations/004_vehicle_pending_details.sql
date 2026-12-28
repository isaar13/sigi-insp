-- Quilometragem desconhecida não representa zero quilómetros.
ALTER TABLE vehicles ALTER COLUMN odometer DROP NOT NULL;
ALTER TABLE vehicles ADD CONSTRAINT vehicles_pending_details_inactive
  CHECK ((odometer IS NOT NULL AND fuel <> 'Por confirmar') OR status = 'inactive');
