-- Política de retenção e guarda documental por tipo de processo. SP-06.06.
-- Define retention_years por tipo de processo no cadastro existente.
-- Idempotente.
CREATE TABLE IF NOT EXISTS document_retention_policy (
  id              SERIAL PRIMARY KEY,
  process_type_id INTEGER REFERENCES process_types(id) ON DELETE CASCADE,
  classification  TEXT NOT NULL CHECK(classification IN ('public','institutional','restricted','confidential')),
  retention_years INTEGER NOT NULL CHECK(retention_years BETWEEN 1 AND 100),
  legal_basis     TEXT NOT NULL DEFAULT '',  -- fundamento legal/regulatório
  notes           TEXT NOT NULL DEFAULT '',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(process_type_id, classification)
);

-- Política padrão para documentos confidenciais (médicos): 10 anos mínimo
-- Política para documentos institucionais: 5 anos
-- Estes valores são propostas; requerem validação institucional (SP-06.06)
INSERT INTO document_retention_policy(process_type_id, classification, retention_years, legal_basis, notes)
SELECT null, 'confidential', 10, 'Proposta técnica — validação institucional pendente', 'Documentação médica e clínica'
WHERE NOT EXISTS (SELECT 1 FROM document_retention_policy WHERE process_type_id IS NULL AND classification='confidential');

INSERT INTO document_retention_policy(process_type_id, classification, retention_years, legal_basis, notes)
SELECT null, 'institutional', 5, 'Proposta técnica — validação institucional pendente', 'Expediente e processos administrativos'
WHERE NOT EXISTS (SELECT 1 FROM document_retention_policy WHERE process_type_id IS NULL AND classification='institutional');

INSERT INTO document_retention_policy(process_type_id, classification, retention_years, legal_basis, notes)
SELECT null, 'restricted', 7, 'Proposta técnica — validação institucional pendente', 'Documentos de acesso restrito'
WHERE NOT EXISTS (SELECT 1 FROM document_retention_policy WHERE process_type_id IS NULL AND classification='restricted');

INSERT INTO document_retention_policy(process_type_id, classification, retention_years, legal_basis, notes)
SELECT null, 'public', 3, 'Proposta técnica — validação institucional pendente', 'Documentos públicos'
WHERE NOT EXISTS (SELECT 1 FROM document_retention_policy WHERE process_type_id IS NULL AND classification='public');
