-- Novas intervenções não recolhem custos; os valores históricos são preservados.
ALTER TABLE maintenance_records ALTER COLUMN cost DROP NOT NULL;
