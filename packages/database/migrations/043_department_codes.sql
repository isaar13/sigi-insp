-- Código/sigla canónica por departamento para reconciliação com folhas
-- externas (ex.: RELATÓRIO DE EFETIVIDADE) e futuras importações do Primavera.
-- Variantes históricas encontradas no Excel a reconciliar manualmente antes de importar:
--   SGAFP / SDAFP / SGFAP / SAGAP -> DGAFP (ou sigla oficial aprovada pelo INSP)
--   LVSV / LVS -> LVSV
--   SGRH -> DGRH

ALTER TABLE departments
  ADD COLUMN IF NOT EXISTS code TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS departments_code_unique_idx
  ON departments (upper(trim(code)))
  WHERE code IS NOT NULL AND trim(code) <> '';

COMMENT ON COLUMN departments.code IS 'Sigla canónica oficial da unidade/departamento (única quando preenchida).';
