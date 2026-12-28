-- Não infere a origem de pedidos antigos nem altera permissões existentes.
ALTER TABLE procurement_requisitions
 ADD COLUMN origin_unit_id integer REFERENCES task_units,
 ADD COLUMN origin_unit_name text,
 ADD CONSTRAINT procurement_origin_snapshot CHECK (
  (origin_unit_id IS NULL AND origin_unit_name IS NULL) OR
  (origin_unit_id IS NOT NULL AND origin_unit_name IS NOT NULL AND length(origin_unit_name) BETWEEN 2 AND 140)
 );
CREATE INDEX procurement_requisitions_origin ON procurement_requisitions(origin_unit_id,status) WHERE origin_unit_id IS NOT NULL;
