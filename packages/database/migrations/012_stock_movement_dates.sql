-- Data efetiva separada do instante de registo. Os movimentos anteriores ficam intactos;
-- a consulta identifica explicitamente quando só se conhece a data do registo.
ALTER TABLE stock_movements ADD COLUMN movement_date date;
CREATE INDEX stock_movements_effective_date ON stock_movements(movement_date DESC,created_at DESC,id DESC);
