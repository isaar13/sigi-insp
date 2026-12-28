-- Unificação do Sistema de Gestão de Projetos de Investigação (insp-monitor)
-- no departamento SICIF · Investigação (/areas/investigacao).

CREATE SEQUENCE IF NOT EXISTS sicif_project_id_seq START 1;

CREATE TABLE IF NOT EXISTS sicif_projects (
  id VARCHAR(12) PRIMARY KEY,
  nome TEXT NOT NULL CHECK (length(trim(nome)) BETWEEN 2 AND 500),
  departamento TEXT NOT NULL DEFAULT '',
  pilar_estrategico TEXT NOT NULL DEFAULT '',
  linha_pesquisa_insp TEXT NOT NULL DEFAULT '',
  eixo_anis TEXT NOT NULL DEFAULT '',
  linha_investigacao_anis TEXT NOT NULL DEFAULT '',
  investigadores_principais TEXT[] NOT NULL DEFAULT '{}',
  localidade_implementacao TEXT NOT NULL DEFAULT '',
  duracao_projeto TEXT NOT NULL DEFAULT '',
  data_inicio DATE,
  data_termino DATE,
  parceiros TEXT[] NOT NULL DEFAULT '{}',
  fontes_financiamento TEXT[] NOT NULL DEFAULT '{}',
  orcamento NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (orcamento >= 0),
  estado_execucao TEXT NOT NULL DEFAULT 'Não Iniciado' CHECK (estado_execucao IN ('Não Iniciado','Iniciado','Em Andamento','Concluído','Suspenso','Cancelado')),
  percentagem_execucao_fisica INTEGER NOT NULL DEFAULT 0 CHECK (percentagem_execucao_fisica BETWEEN 0 AND 100),
  percentagem_execucao_financeira INTEGER NOT NULL DEFAULT 0 CHECK (percentagem_execucao_financeira BETWEEN 0 AND 100),
  observacoes TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  updated_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sicif_projects_estado ON sicif_projects(estado_execucao);
CREATE INDEX IF NOT EXISTS idx_sicif_projects_pilar ON sicif_projects(pilar_estrategico);
CREATE INDEX IF NOT EXISTS idx_sicif_projects_eixo ON sicif_projects(eixo_anis);

CREATE TABLE IF NOT EXISTS sicif_project_products (
  id SERIAL PRIMARY KEY,
  project_id VARCHAR(12) NOT NULL REFERENCES sicif_projects(id) ON DELETE CASCADE,
  tipo_resultado TEXT NOT NULL,
  nome_produto TEXT NOT NULL CHECK (length(trim(nome_produto)) BETWEEN 2 AND 500),
  data_entrega DATE,
  estado_produto TEXT NOT NULL DEFAULT 'Planeado' CHECK (estado_produto IN ('Planeado','Em Elaboração','Submetido','Em Revisão','Publicado/Entregue')),
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sicif_products_project ON sicif_project_products(project_id);
CREATE INDEX IF NOT EXISTS idx_sicif_products_estado ON sicif_project_products(estado_produto);
