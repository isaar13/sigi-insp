-- Ligação entre movimentos de stock e requisições de origem. SP-08.06.
-- Idempotente.
ALTER TABLE stock_movements
  ADD COLUMN IF NOT EXISTS origin_requisition_id INTEGER REFERENCES procurement_requisitions(id);

CREATE INDEX IF NOT EXISTS stock_movements_requisition
  ON stock_movements(origin_requisition_id) WHERE origin_requisition_id IS NOT NULL;
