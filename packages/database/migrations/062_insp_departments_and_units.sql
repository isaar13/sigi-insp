-- Estrutura organizacional oficial do INSP (departamentos e unidades hierárquicas)
-- Migração 100% idempotente: não apaga nem duplica registos existentes.
-- Exclui 3 variantes duplicadas sem registos associadas encontradas localmente (ids 28, 29 e 30).

-- 1. Departamentos (27 registos canónicos)
INSERT INTO departments (name) VALUES
  ('Administração'),
  ('Vigilância Epidemiológica'),
  ('Laboratório Nacional'),
  ('Promoção da Saúde'),
  ('Serviço de Investigação, Ciência, Inovação e Formação'),
  ('Departamento de Desenvolvimento da Investigação, Ciência e Inovação'),
  ('Departamento de Desenvolvimento e Formação e Capacitação em Saúde Pública'),
  ('Serviço de Promoção da Saúde e Comunicação de Risco'),
  ('Departamento de Governação, Literacia em Saúde e Promoção da Saúde'),
  ('Departamento de Prevenção e Comunicação de Risco'),
  ('Serviço de Vigilância em Saúde'),
  ('Departamento de Vigilância e Saúde dos Determinantes e Riscos da Saúde'),
  ('Centro de Operações de Emergências em Saúde Pública'),
  ('Gestão dos Resíduos Hospitalares e Segurança Ambiental'),
  ('Observatório Nacional de Saúde'),
  ('Serviço de Laboratórios de Saúde Pública'),
  ('Laboratório de Entomologia Médica e Ambiental'),
  ('Laboratório de Controlo de Qualidade de Água e Alimentos'),
  ('Laboratório de Virologia'),
  ('Laboratório de Parasitologia'),
  ('Laboratório de Microbiologia'),
  ('Laboratório de Sequenciação Genómica e Bioinformática'),
  ('Serviço de Administração e Finanças'),
  ('Departamento de Gestão dos Recursos Humanos'),
  ('Departamento de Gestão Administrativa, Financeira e Patrimonial'),
  ('Gabinete de Cooperação e Desenvolvimento Institucional'),
  ('Gabinete de Secretariado e Assessoria')
ON CONFLICT (name) DO NOTHING;

-- 2. Unidades de topo (sem parent_id)
INSERT INTO task_units (name, kind, active, parent_id, department_id)
SELECT v.name, v.kind, v.active, NULL, d.id
FROM (VALUES
  ('Administração', 'other', true, 'Administração'),
  ('Vigilância Epidemiológica', 'other', true, 'Vigilância Epidemiológica'),
  ('Laboratório Nacional', 'other', true, 'Laboratório Nacional'),
  ('Promoção da Saúde', 'other', true, 'Promoção da Saúde'),
  ('Serviço de Investigação, Ciência, Inovação e Formação', 'service', true, 'Serviço de Investigação, Ciência, Inovação e Formação'),
  ('Serviço de Promoção da Saúde e Comunicação de Risco', 'service', true, 'Serviço de Promoção da Saúde e Comunicação de Risco'),
  ('Serviço de Vigilância em Saúde', 'service', true, 'Serviço de Vigilância em Saúde'),
  ('Serviço de Laboratórios de Saúde Pública', 'service', true, 'Serviço de Laboratórios de Saúde Pública'),
  ('Serviço de Administração e Finanças', 'service', true, 'Serviço de Administração e Finanças'),
  ('Gabinete de Cooperação e Desenvolvimento Institucional', 'office', true, 'Gabinete de Cooperação e Desenvolvimento Institucional'),
  ('Gabinete de Secretariado e Assessoria', 'office', true, 'Gabinete de Secretariado e Assessoria'),
  ('Conselho Diretivo', 'board', true, NULL)
) AS v(name, kind, active, dept_name)
LEFT JOIN departments d ON d.name = v.dept_name
WHERE NOT EXISTS (
  SELECT 1 FROM task_units existing
  WHERE existing.name = v.name
     OR (d.id IS NOT NULL AND existing.department_id = d.id)
);

-- 3. Unidades subordinadas (com parent_id resolvido por nome)
INSERT INTO task_units (name, kind, active, parent_id, department_id)
SELECT v.name, v.kind, v.active, p.id, d.id
FROM (VALUES
  ('Departamento de Desenvolvimento da Investigação, Ciência e Inovação', 'department', true, 'Serviço de Investigação, Ciência, Inovação e Formação', 'Departamento de Desenvolvimento da Investigação, Ciência e Inovação'),
  ('Departamento de Desenvolvimento e Formação e Capacitação em Saúde Pública', 'department', true, 'Serviço de Investigação, Ciência, Inovação e Formação', 'Departamento de Desenvolvimento e Formação e Capacitação em Saúde Pública'),
  ('Departamento de Governação, Literacia em Saúde e Promoção da Saúde', 'department', true, 'Serviço de Promoção da Saúde e Comunicação de Risco', 'Departamento de Governação, Literacia em Saúde e Promoção da Saúde'),
  ('Departamento de Prevenção e Comunicação de Risco', 'department', true, 'Serviço de Promoção da Saúde e Comunicação de Risco', 'Departamento de Prevenção e Comunicação de Risco'),
  ('Departamento de Vigilância e Saúde dos Determinantes e Riscos da Saúde', 'department', true, 'Serviço de Vigilância em Saúde', 'Departamento de Vigilância e Saúde dos Determinantes e Riscos da Saúde'),
  ('Centro de Operações de Emergências em Saúde Pública', 'other', true, 'Serviço de Vigilância em Saúde', 'Centro de Operações de Emergências em Saúde Pública'),
  ('Gestão dos Resíduos Hospitalares e Segurança Ambiental', 'other', true, 'Serviço de Vigilância em Saúde', 'Gestão dos Resíduos Hospitalares e Segurança Ambiental'),
  ('Observatório Nacional de Saúde', 'other', true, 'Serviço de Vigilância em Saúde', 'Observatório Nacional de Saúde'),
  ('Laboratório de Entomologia Médica e Ambiental', 'laboratory', true, 'Serviço de Laboratórios de Saúde Pública', 'Laboratório de Entomologia Médica e Ambiental'),
  ('Laboratório de Controlo de Qualidade de Água e Alimentos', 'laboratory', true, 'Serviço de Laboratórios de Saúde Pública', 'Laboratório de Controlo de Qualidade de Água e Alimentos'),
  ('Laboratório de Virologia', 'laboratory', true, 'Serviço de Laboratórios de Saúde Pública', 'Laboratório de Virologia'),
  ('Laboratório de Parasitologia', 'laboratory', true, 'Serviço de Laboratórios de Saúde Pública', 'Laboratório de Parasitologia'),
  ('Laboratório de Microbiologia', 'laboratory', true, 'Serviço de Laboratórios de Saúde Pública', 'Laboratório de Microbiologia'),
  ('Laboratório de Sequenciação Genómica e Bioinformática', 'laboratory', true, 'Serviço de Laboratórios de Saúde Pública', 'Laboratório de Sequenciação Genómica e Bioinformática'),
  ('Departamento de Gestão dos Recursos Humanos', 'department', true, 'Serviço de Administração e Finanças', 'Departamento de Gestão dos Recursos Humanos'),
  ('Departamento de Gestão Administrativa, Financeira e Patrimonial', 'department', true, 'Serviço de Administração e Finanças', 'Departamento de Gestão Administrativa, Financeira e Patrimonial'),
  ('Conselho Consultivo', 'board', false, 'Conselho Diretivo', NULL),
  ('Conselho Científico', 'board', false, 'Conselho Diretivo', NULL),
  ('Fiscal Único', 'board', false, 'Conselho Diretivo', NULL)
) AS v(name, kind, active, parent_name, dept_name)
LEFT JOIN task_units p ON p.name = v.parent_name
LEFT JOIN departments d ON d.name = v.dept_name
WHERE NOT EXISTS (
  SELECT 1 FROM task_units existing
  WHERE existing.name = v.name
     OR (d.id IS NOT NULL AND existing.department_id = d.id)
);
