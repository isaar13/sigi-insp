-- Os locais anteriores passam a ser locais principais, mantendo os seus identificadores e saldos.
ALTER TABLE stock_locations ADD COLUMN parent_id integer REFERENCES stock_locations;
ALTER TABLE stock_locations ADD COLUMN kind text NOT NULL DEFAULT 'location'
 CHECK(kind IN ('location','room','cabinet','shelf','fridge','compartment','other'));
ALTER TABLE stock_locations ADD CONSTRAINT stock_location_not_self CHECK(parent_id IS NULL OR parent_id<>id);
ALTER TABLE stock_locations DROP CONSTRAINT stock_locations_name_key;
CREATE UNIQUE INDEX stock_location_sibling_name ON stock_locations(coalesce(parent_id,0),lower(btrim(name)));
CREATE INDEX stock_location_parent ON stock_locations(parent_id);

-- A reorganização ou renomeação de um local não reescreve a origem/destino do histórico.
ALTER TABLE stock_movements ADD COLUMN source_location_path text;
ALTER TABLE stock_movements ADD COLUMN destination_location_path text;
UPDATE stock_movements m SET
 source_location_path=(SELECT l.name FROM stock_batches b JOIN stock_locations l ON l.id=b.location_id WHERE b.id=m.source_batch_id),
 destination_location_path=(SELECT l.name FROM stock_batches b JOIN stock_locations l ON l.id=b.location_id WHERE b.id=m.destination_batch_id);
