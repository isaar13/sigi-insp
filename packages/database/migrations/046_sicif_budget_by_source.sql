-- Adiciona suporte a orçamento por fonte de financiamento (fidelidade ao insp-monitor)
ALTER TABLE sicif_projects
  ADD COLUMN IF NOT EXISTS orcamento_por_fonte JSONB NOT NULL DEFAULT '{}'::jsonb;
