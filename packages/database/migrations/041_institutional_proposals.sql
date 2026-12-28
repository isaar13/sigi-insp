-- Propostas para teste e recolha de feedback institucional:
-- 1. Regras de alçada e segregação de funções em Requisições (SP-04.07)
-- 2. Reservas de stock ligadas a requisições (SP-04.09 / SP-08.06)
-- 3. Mandatos funcionais de consulta e auditoria (SP-11.05)
-- 4. Alçada em delegações (SP-02.08)
-- 5. Novos tipos de processo para todos os departamentos do organograma (SP-06.05)

CREATE TABLE IF NOT EXISTS procurement_governance_rules (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK(id = true),
  enforce_segregation BOOLEAN NOT NULL DEFAULT true,
  department_manager_limit NUMERIC(14,2) DEFAULT 100000,
  authorizer_limit NUMERIC(14,2) DEFAULT 500000,
  board_escalation_threshold NUMERIC(14,2) DEFAULT 500000,
  require_stock_check_for_goods BOOLEAN NOT NULL DEFAULT true,
  allow_same_user_override_in_test BOOLEAN NOT NULL DEFAULT false,
  proposal_reference TEXT NOT NULL DEFAULT 'Proposta técnica para validação institucional',
  updated_by INTEGER REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO procurement_governance_rules(id) VALUES(true) ON CONFLICT(id) DO NOTHING;

CREATE TABLE IF NOT EXISTS stock_reservations (
  id SERIAL PRIMARY KEY,
  requisition_id INTEGER NOT NULL REFERENCES procurement_requisitions(id) ON DELETE CASCADE,
  batch_id INTEGER NOT NULL REFERENCES stock_batches(id),
  quantity NUMERIC(12,3) NOT NULL CHECK(quantity > 0),
  status TEXT NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','consumed','released')),
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by INTEGER REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stock_reservations_req ON stock_reservations(requisition_id, status);
CREATE INDEX IF NOT EXISTS stock_reservations_batch ON stock_reservations(batch_id, status);

CREATE TABLE IF NOT EXISTS institutional_mandates (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  mandate_type TEXT NOT NULL CHECK(mandate_type IN ('auditoria_funcional','consulta_conselho','fiscal_unico','supervisao_area')),
  scope_code TEXT,
  justification TEXT NOT NULL CHECK(length(justification) BETWEEN 10 AND 1000),
  valid_from DATE NOT NULL DEFAULT CURRENT_DATE,
  valid_until DATE,
  granted_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  revoked_by INTEGER REFERENCES users(id),
  revocation_reason TEXT,
  CHECK(valid_until IS NULL OR valid_until >= valid_from)
);
CREATE INDEX IF NOT EXISTS institutional_mandates_active ON institutional_mandates(user_id, mandate_type) WHERE revoked_at IS NULL;

ALTER TABLE delegations
  ADD COLUMN IF NOT EXISTS max_value_cve NUMERIC(14,2),
  ADD COLUMN IF NOT EXISTS allow_financial_approval BOOLEAN NOT NULL DEFAULT false;

-- Novos tipos de processo representativos dos departamentos/laboratórios (propostos para ensaio)
INSERT INTO process_types(key,name,"group",confidentiality,workflow,validation_reference) VALUES
  ('ethics_scientific_opinion','Parecer Científico / Ética em Investigação','general','institutional','[{"label":"Secretariado e triagem","role":"protocol","department_id":null},{"label":"Análise pelo Conselho Científico / Direção","role":"authority","department_id":null}]','PROPOSTA-ENSAIO-2026'),
  ('training_internship','Pedido de Formação, Capacitação ou Estágio','general','personal','[{"label":"Análise pelo serviço de Formação","role":"manager","department_id":null},{"label":"Conferência pelos Recursos Humanos","role":"hr","department_id":null}]','PROPOSTA-ENSAIO-2026'),
  ('lab_environmental_inspection','Inspeção Ambiental / Gestão de Resíduos Hospitalares','general','institutional','[{"label":"Registo e validação técnica SVS","role":"manager","department_id":null},{"label":"Parecer da Direção de Serviço","role":"service_director","department_id":null}]','PROPOSTA-ENSAIO-2026'),
  ('public_health_lab_request','Solicitação de Ensaio Laboratorial / Controlo Sanitário','general','institutional','[{"label":"Receção e triagem laboratorial SLSP","role":"manager","department_id":null},{"label":"Validação técnica do Laboratório","role":"service_director","department_id":null}]','PROPOSTA-ENSAIO-2026'),
  ('asset_transfer_disposal','Transferência ou Abate de Património (Snipe-IT)','general','institutional','[{"label":"Verificação patrimonial SAF","role":"process_staff","department_id":null},{"label":"Autorização pelo Conselho Diretivo","role":"authority","department_id":null}]','PROPOSTA-ENSAIO-2026'),
  ('risk_communication_approval','Aprovação de Comunicado / Campanha de Saúde Pública','general','institutional','[{"label":"Validação técnica SPSCR","role":"manager","department_id":null},{"label":"Aprovação da Presidência / Conselho","role":"authority","department_id":null}]','PROPOSTA-ENSAIO-2026')
ON CONFLICT(key) DO NOTHING;
