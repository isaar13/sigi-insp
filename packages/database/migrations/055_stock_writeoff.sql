-- Nova permissão dedicada para abate de lotes expirados (não altera registos existentes).
ALTER TABLE users ADD COLUMN IF NOT EXISTS can_writeoff_stock boolean NOT NULL DEFAULT false;

-- Permitir movimentos de tipo 'writeoff' (Abate de lote expirado).
ALTER TABLE stock_movements DROP CONSTRAINT IF EXISTS stock_movements_kind_check;
ALTER TABLE stock_movements ADD CONSTRAINT stock_movements_kind_check
  CHECK (kind IN ('entry', 'exit', 'transfer', 'adjustment', 'writeoff'));

ALTER TABLE stock_movements DROP CONSTRAINT IF EXISTS stock_movements_check;
ALTER TABLE stock_movements ADD CONSTRAINT stock_movements_check CHECK (
  (kind = 'entry' AND source_batch_id IS NULL AND destination_batch_id IS NOT NULL) OR
  (kind = 'exit' AND source_batch_id IS NOT NULL AND destination_batch_id IS NULL) OR
  (kind = 'writeoff' AND source_batch_id IS NOT NULL AND destination_batch_id IS NULL) OR
  (kind = 'transfer' AND source_batch_id IS NOT NULL AND destination_batch_id IS NOT NULL AND source_batch_id <> destination_batch_id) OR
  (kind = 'adjustment' AND source_batch_id IS NOT NULL AND destination_batch_id IS NULL AND before_quantity IS NOT NULL AND after_quantity IS NOT NULL)
);
