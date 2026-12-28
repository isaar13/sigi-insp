-- Versão para recusar gravações e arquivos sobre leituras desatualizadas.
-- Preserva conteúdo, identidade e histórico dos registos existentes.
ALTER TABLE institutional_area_records
 ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK(version>0);
