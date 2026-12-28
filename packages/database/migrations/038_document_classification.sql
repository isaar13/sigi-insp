-- Classificação documental transversal. SP-11.04.
-- Adiciona metadados de classificação aos anexos de processos.
-- Idempotente.
ALTER TABLE process_documents
  ADD COLUMN IF NOT EXISTS classification TEXT NOT NULL DEFAULT 'institutional'
    CHECK(classification IN ('public','institutional','restricted','confidential')),
  ADD COLUMN IF NOT EXISTS retention_years INTEGER
    CHECK(retention_years IS NULL OR retention_years BETWEEN 1 AND 100),
  ADD COLUMN IF NOT EXISTS owner_id INTEGER REFERENCES users(id);

-- Classificação padrão: médico → confidencial, outros → institucional
UPDATE process_documents
  SET classification = CASE WHEN medical THEN 'confidential' ELSE 'institutional' END
  WHERE classification = 'institutional';

COMMENT ON COLUMN process_documents.classification IS 'public=público, institutional=uso interno, restricted=restrito a perfil, confidential=confidencial (médico/jurídico)';
COMMENT ON COLUMN process_documents.retention_years IS 'Anos de retenção obrigatória; NULL=indefinido';
