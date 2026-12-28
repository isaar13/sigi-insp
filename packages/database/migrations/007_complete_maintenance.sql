ALTER TABLE vehicle_blocks ADD COLUMN released_at timestamptz;
ALTER TABLE maintenance_records ADD COLUMN completed_on date;
ALTER TABLE maintenance_records ADD COLUMN completed_at timestamptz;
ALTER TABLE maintenance_records ADD COLUMN completed_by integer REFERENCES users;
ALTER TABLE maintenance_records ADD COLUMN completion_notes text NOT NULL DEFAULT '';
-- Registos sem período de bloqueio representam intervenções já realizadas.
UPDATE maintenance_records SET completed_on=date WHERE block_id IS NULL;
