-- Atualização e melhoria do Módulo de Recursos Humanos — Ficha Individual do Colaborador
-- Migração 100% aditiva e não-destrutiva: preserva todos os dados e tabelas existentes de 042_hr_module.sql.

-- 1) Tabelas auxiliares geográficas (País -> Ilha -> Concelho -> Freguesia)
CREATE TABLE IF NOT EXISTS hr_countries (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  nationality TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hr_islands (
  id SERIAL PRIMARY KEY,
  country_id INTEGER NOT NULL REFERENCES hr_countries(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  UNIQUE(country_id, name)
);

CREATE TABLE IF NOT EXISTS hr_municipalities (
  id SERIAL PRIMARY KEY,
  island_id INTEGER NOT NULL REFERENCES hr_islands(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  UNIQUE(island_id, name)
);

CREATE TABLE IF NOT EXISTS hr_parishes (
  id SERIAL PRIMARY KEY,
  municipality_id INTEGER NOT NULL REFERENCES hr_municipalities(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  UNIQUE(municipality_id, name)
);

-- 2) Tabelas auxiliares genéricas administráveis (profissões, cargos, categorias, tipos de pessoal, estabelecimentos, regimes, estados)
CREATE TABLE IF NOT EXISTS hr_lookup_items (
  id SERIAL PRIMARY KEY,
  catalog TEXT NOT NULL CHECK (catalog IN (
    'professions',
    'job_titles',
    'categories',
    'staff_types',
    'establishments',
    'work_regimes',
    'employee_statuses'
  )),
  code TEXT,
  label TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(catalog, label)
);

-- 3) Tipos de documentos administráveis (6 categorias A–F)
CREATE TABLE IF NOT EXISTS hr_document_types (
  id SERIAL PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN (
    'personal_id',
    'academic',
    'professional',
    'contractual',
    'occupational_health',
    'other'
  )),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  requires_expiry BOOLEAN NOT NULL DEFAULT false,
  is_sensitive BOOLEAN NOT NULL DEFAULT false,
  link_to_contract BOOLEAN NOT NULL DEFAULT false,
  is_required BOOLEAN NOT NULL DEFAULT false,
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4) Extensão não-destrutiva de hr_employee_profiles
ALTER TABLE hr_employee_profiles
  ADD COLUMN IF NOT EXISTS nif TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS bi_cni TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS island TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS birth_country TEXT NOT NULL DEFAULT 'Cabo Verde',
  ADD COLUMN IF NOT EXISTS birth_island TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS birth_municipality TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS birth_parish TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS personal_email TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS emergency_contact_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS emergency_contact_phone TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS emergency_contact_relation TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT '';

-- Ampliar valores permitidos em employment_status preservando dados existentes
ALTER TABLE hr_employee_profiles DROP CONSTRAINT IF EXISTS hr_employee_profiles_employment_status_check;
ALTER TABLE hr_employee_profiles
  ADD CONSTRAINT hr_employee_profiles_employment_status_check
  CHECK (employment_status IN ('active','suspended','leave','inactive','retired','terminated'));

-- 5) Extensão não-destrutiva de hr_employee_documents + histórico
ALTER TABLE hr_employee_documents
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'personal_id',
  ADD COLUMN IF NOT EXISTS doc_type_id INTEGER REFERENCES hr_document_types(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS contract_id INTEGER REFERENCES hr_employee_contracts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS file_stored_name TEXT,
  ADD COLUMN IF NOT EXISTS file_original_name TEXT,
  ADD COLUMN IF NOT EXISTS file_mime TEXT,
  ADD COLUMN IF NOT EXISTS file_size INTEGER,
  ADD COLUMN IF NOT EXISTS is_sensitive BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS updated_by INTEGER REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Ampliar doc_type para aceitar qualquer código das tabelas auxiliares
ALTER TABLE hr_employee_documents DROP CONSTRAINT IF EXISTS hr_employee_documents_doc_type_check;

CREATE TABLE IF NOT EXISTS hr_employee_document_history (
  id SERIAL PRIMARY KEY,
  document_id INTEGER NOT NULL REFERENCES hr_employee_documents(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  doc_number TEXT NOT NULL DEFAULT '',
  file_original_name TEXT,
  note TEXT NOT NULL DEFAULT '',
  actor_id INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_employee_document_history_doc ON hr_employee_document_history(document_id, created_at DESC);

-- 6) Extensão não-destrutiva de hr_employee_contracts
ALTER TABLE hr_employee_contracts
  ADD COLUMN IF NOT EXISTS contract_number TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS signed_date DATE,
  ADD COLUMN IF NOT EXISTS job_title TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS remuneration NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS work_regime TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS file_stored_name TEXT,
  ADD COLUMN IF NOT EXISTS file_original_name TEXT,
  ADD COLUMN IF NOT EXISTS file_mime TEXT,
  ADD COLUMN IF NOT EXISTS file_size INTEGER,
  ADD COLUMN IF NOT EXISTS parent_contract_id INTEGER REFERENCES hr_employee_contracts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_by INTEGER REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- 7) Extensão não-destrutiva de hr_employee_career_events
ALTER TABLE hr_employee_career_events
  ADD COLUMN IF NOT EXISTS event_type TEXT NOT NULL DEFAULT 'cargo',
  ADD COLUMN IF NOT EXISTS job_title TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS file_stored_name TEXT,
  ADD COLUMN IF NOT EXISTS file_original_name TEXT,
  ADD COLUMN IF NOT EXISTS file_mime TEXT,
  ADD COLUMN IF NOT EXISTS file_size INTEGER;

-- 8) Extensão não-destrutiva de hr_employee_qualifications
ALTER TABLE hr_employee_qualifications
  ADD COLUMN IF NOT EXISTS course TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS country TEXT NOT NULL DEFAULT 'Cabo Verde',
  ADD COLUMN IF NOT EXISTS completion_year INTEGER,
  ADD COLUMN IF NOT EXISTS classification TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS academic_degree TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS file_stored_name TEXT,
  ADD COLUMN IF NOT EXISTS file_original_name TEXT,
  ADD COLUMN IF NOT EXISTS file_mime TEXT,
  ADD COLUMN IF NOT EXISTS file_size INTEGER;

-- 9) Seed idempotente: Países (Cabo Verde em primeiro + países CPLP/comuns)
INSERT INTO hr_countries(code, name, nationality, sort_order) VALUES
  ('CV','Cabo Verde','Cabo-verdiana',1),
  ('PT','Portugal','Portuguesa',2),
  ('BR','Brasil','Brasileira',3),
  ('AO','Angola','Angolana',4),
  ('MZ','Moçambique','Moçambicana',5),
  ('GW','Guiné-Bissau','Guineense',6),
  ('ST','São Tomé e Príncipe','São-tomense',7),
  ('TL','Timor-Leste','Timorense',8),
  ('FR','França','Francesa',10),
  ('ES','Espanha','Espanhola',11),
  ('IT','Itália','Italiana',12),
  ('DE','Alemanha','Alemã',13),
  ('GB','Reino Unido','Britânica',14),
  ('US','Estados Unidos','Norte-americana',15),
  ('SN','Senegal','Senegalesa',16),
  ('NL','Países Baixos','Neerlandesa',17),
  ('LU','Luxemburgo','Luxemburguesa',18),
  ('CH','Suíça','Suíça',19),
  ('BE','Bélgica','Belga',20),
  ('CA','Canadá','Canadiana',21),
  ('CU','Cuba','Cubana',22),
  ('CN','China','Chinesa',23),
  ('MA','Marrocos','Marroquina',24),
  ('ZA','África do Sul','Sul-africana',25),
  ('NG','Nigéria','Nigeriana',26),
  ('GH','Gana','Ganesa',27),
  ('GM','Gâmbia','Gambiana',28),
  ('GN','Guiné','Guineense',29),
  ('CI','Costa do Marfim','Marfinense',30),
  ('KE','Quénia','Queniana',31),
  ('ET','Etiópia','Etíope',32),
  ('EG','Egito','Egípcia',33),
  ('JP','Japão','Japonesa',34),
  ('IN','Índia','Indiana',35),
  ('RU','Rússia','Russa',36),
  ('SE','Suécia','Sueca',37),
  ('NO','Noruega','Norueguesa',38),
  ('DK','Dinamarca','Dinamarquesa',39),
  ('FI','Finlândia','Finlandesa',40),
  ('IE','Irlanda','Irlandesa',41),
  ('AT','Áustria','Austríaca',42),
  ('PL','Polónia','Polaca',43),
  ('AR','Argentina','Argentina',44),
  ('CL','Chile','Chilena',45),
  ('CO','Colômbia','Colombiana',46),
  ('MX','México','Mexicana',47),
  ('AU','Austrália','Australiana',48),
  ('OTHER','Outro','Outra',999)
ON CONFLICT (code) DO NOTHING;

-- 10) Seed idempotente: 9 ilhas habitadas de Cabo Verde
INSERT INTO hr_islands(country_id, name)
SELECT c.id, i.name
FROM hr_countries c
CROSS JOIN (VALUES
  ('Santiago'),('São Vicente'),('Santo Antão'),('São Nicolau'),
  ('Sal'),('Boa Vista'),('Maio'),('Fogo'),('Brava')
) AS i(name)
WHERE c.code = 'CV'
ON CONFLICT (country_id, name) DO NOTHING;

-- 11) Seed idempotente: 22 concelhos de Cabo Verde
INSERT INTO hr_municipalities(island_id, name)
SELECT i.id, m.name
FROM hr_islands i
JOIN hr_countries c ON c.id = i.country_id AND c.code = 'CV'
JOIN (VALUES
  ('Santiago','Praia'),('Santiago','Ribeira Grande de Santiago'),('Santiago','São Domingos'),
  ('Santiago','São Lourenço dos Órgãos'),('Santiago','São Salvador do Mundo'),
  ('Santiago','Santa Cruz'),('Santiago','Santa Catarina'),('Santiago','São Miguel'),('Santiago','Tarrafal'),
  ('São Vicente','São Vicente'),
  ('Santo Antão','Ribeira Grande'),('Santo Antão','Paul'),('Santo Antão','Porto Novo'),
  ('São Nicolau','Ribeira Brava'),('São Nicolau','Tarrafal de São Nicolau'),
  ('Sal','Sal'),
  ('Boa Vista','Boa Vista'),
  ('Maio','Maio'),
  ('Fogo','São Filipe'),('Fogo','Mosteiros'),('Fogo','Santa Catarina do Fogo'),
  ('Brava','Brava')
) AS m(island_name, name) ON m.island_name = i.name
ON CONFLICT (island_id, name) DO NOTHING;

-- 12) Seed idempotente: Freguesias de Cabo Verde
INSERT INTO hr_parishes(municipality_id, name)
SELECT mu.id, p.name
FROM hr_municipalities mu
JOIN (VALUES
  ('Praia','Nossa Senhora da Graça'),
  ('Ribeira Grande de Santiago','Santíssimo Nome de Jesus'),
  ('Ribeira Grande de Santiago','São João Baptista'),
  ('São Domingos','São Nicolau Tolentino'),
  ('São Domingos','Nossa Senhora da Luz'),
  ('São Lourenço dos Órgãos','São Lourenço dos Órgãos'),
  ('São Salvador do Mundo','São Salvador do Mundo'),
  ('Santa Cruz','Santiago Maior'),
  ('Santa Catarina','Santa Catarina'),
  ('São Miguel','São Miguel Arcanjo'),
  ('Tarrafal','Santo Amaro Abade'),
  ('São Vicente','Nossa Senhora da Luz'),
  ('Ribeira Grande','Nossa Senhora do Rosário'),
  ('Ribeira Grande','Nossa Senhora do Livramento'),
  ('Ribeira Grande','Santo Crucifixo'),
  ('Ribeira Grande','São Pedro Apóstolo'),
  ('Paul','Santo António das Pombas'),
  ('Porto Novo','São João Baptista'),
  ('Porto Novo','Santo André'),
  ('Ribeira Brava','Nossa Senhora da Lapa'),
  ('Ribeira Brava','Nossa Senhora do Rosário'),
  ('Tarrafal de São Nicolau','São Francisco de Assis'),
  ('Sal','Nossa Senhora das Dores'),
  ('Boa Vista','Santa Isabel'),
  ('Boa Vista','São João Baptista'),
  ('Maio','Nossa Senhora da Luz'),
  ('São Filipe','São Lourenço'),
  ('São Filipe','Nossa Senhora da Conceição'),
  ('Mosteiros','Nossa Senhora da Ajuda'),
  ('Santa Catarina do Fogo','Santa Catarina do Fogo'),
  ('Brava','São João Baptista'),
  ('Brava','Nossa Senhora do Monte')
) AS p(mun_name, name) ON p.mun_name = mu.name
ON CONFLICT (municipality_id, name) DO NOTHING;

-- 13) Seed idempotente: Listas auxiliares institucionais
INSERT INTO hr_lookup_items(catalog, code, label, sort_order) VALUES
  ('employee_statuses','active','Ativo',1),
  ('employee_statuses','suspended','Suspenso',2),
  ('employee_statuses','leave','Licença',3),
  ('employee_statuses','inactive','Inativo',4),
  ('employee_statuses','retired','Reformado',5),

  ('work_regimes','permanent','Contrato sem termo',1),
  ('work_regimes','fixed_term','Contrato a termo',2),
  ('work_regimes','commission','Comissão de serviço',3),
  ('work_regimes','internship','Estágio',4),
  ('work_regimes','other','Outro',5),

  ('staff_types','quadro','Quadro permanente',1),
  ('staff_types','contratado','Contratado',2),
  ('staff_types','comissao','Comissão de serviço',3),
  ('staff_types','bolseiro','Bolseiro / Projeto',4),
  ('staff_types','estagiario','Estagiário',5),

  ('establishments','praia_sede','Sede — Praia',1),
  ('establishments','mindelo','Delegação — São Vicente',2),
  ('establishments','outro','Outro estabelecimento',3),

  ('job_titles','tecnico_superior','Técnico Superior',1),
  ('job_titles','investigador','Investigador(a)',2),
  ('job_titles','tecnico_laboratorio','Técnico de Laboratório',3),
  ('job_titles','tecnico_administrativo','Técnico Administrativo',4),
  ('job_titles','diretor_servico','Diretor(a) de Serviço',5),
  ('job_titles','coordenador','Coordenador(a)',6),
  ('job_titles','motorista','Motorista',7),
  ('job_titles','assistente_operacional','Assistente Operacional',8),
  ('job_titles','tecnico_ti','Técnico de TI',9),

  ('professions','saude_publica','Saúde Pública',1),
  ('professions','biomedicina','Biomedicina / Laboratório',2),
  ('professions','epidemiologia','Epidemiologia',3),
  ('professions','enfermagem','Enfermagem',4),
  ('professions','medicina','Medicina',5),
  ('professions','gestao_adm','Gestão e Administração',6),
  ('professions','informatica','Informática / Sistemas',7),
  ('professions','comunicacao','Comunicação e Promoção da Saúde',8),
  ('professions','recursos_humanos','Recursos Humanos',9),
  ('professions','contabilidade','Contabilidade e Finanças',10),

  ('categories','ts_nivel_1','Técnico Superior · Nível I',1),
  ('categories','ts_nivel_2','Técnico Superior · Nível II',2),
  ('categories','ts_assessor','Técnico Superior · Assessor',3),
  ('categories','tecnico_1','Técnico · Nível I',4),
  ('categories','tecnico_2','Técnico · Nível II',5),
  ('categories','assistente_1','Assistente Administrativo · Nível I',6),
  ('categories','condutor','Condutor / Apoio Operacional',7)
ON CONFLICT (catalog, label) DO NOTHING;

-- 14) Seed idempotente: Tipos de documentos (Categorias A–F)
INSERT INTO hr_document_types(category, code, name, requires_expiry, is_sensitive, link_to_contract, is_required, sort_order) VALUES
  -- A. Identificação pessoal
  ('personal_id','bi_cc','BI / CNI',true,false,false,true,1),
  ('personal_id','passport','Passaporte',true,false,false,false,2),
  ('personal_id','residence_permit','Título de residência',true,false,false,false,3),
  ('personal_id','foreign_id','Identificação de estrangeiro',true,false,false,false,4),
  ('personal_id','nif_doc','NIF',false,false,false,true,5),
  ('personal_id','birth_cert','Certidão de nascimento',false,false,false,false,6),
  ('personal_id','marriage_cert','Certidão de casamento',false,false,false,false,7),
  ('personal_id','residence_cert','Atestado de residência',true,false,false,false,8),
  -- B. Académicos e formação
  ('academic','hab_cert','Certificado de habilitações',false,false,false,true,10),
  ('academic','bachelor_diploma','Diploma de licenciatura',false,false,false,false,11),
  ('academic','master_cert','Certificado de mestrado',false,false,false,false,12),
  ('academic','phd_cert','Certificado de doutoramento',false,false,false,false,13),
  ('academic','postgrad_cert','Pós-graduação',false,false,false,false,14),
  ('academic','training_cert','Certificados de formação profissional',false,false,false,false,15),
  ('academic','specialization_cert','Certificados de especialização',false,false,false,false,16),
  ('academic','attendance_decl','Declarações de frequência',false,false,false,false,17),
  ('academic','other_academic_cert','Outros certificados académicos',false,false,false,false,18),
  -- C. Profissionais
  ('professional','cv','Curriculum Vitae',false,false,false,true,20),
  ('professional','experience_decl','Declarações de experiência profissional',false,false,false,false,21),
  ('professional','service_decl','Declarações de serviço',false,false,false,false,22),
  ('professional','recommendation','Cartas de recomendação',false,false,false,false,23),
  ('professional','professional_card','Carteira profissional',true,false,false,false,24),
  ('professional','tech_competence_cert','Certificados de competências técnicas',false,false,false,false,25),
  -- D. Contratuais e administrativos
  ('contractual','employment_contract','Contrato de trabalho',true,false,true,true,30),
  ('contractual','contract_addendum','Adendas ao contrato',false,false,true,false,31),
  ('contractual','oath_term','Termo de posse',false,false,true,false,32),
  ('contractual','appointment_dispatch','Despacho de nomeação',false,false,true,false,33),
  ('contractual','mobility_dispatch','Despacho de mobilidade',false,false,true,false,34),
  ('contractual','effectiveness_decl','Declaração de efetividade',false,false,false,false,35),
  ('contractual','employment_bond_decl','Declaração de vínculo laboral',false,false,false,false,36),
  ('contractual','performance_eval','Avaliação de desempenho',false,false,false,false,37),
  ('contractual','responsibility_term','Termo de responsabilidade',false,false,false,false,38),
  ('contractual','nda','Acordo de confidencialidade',false,false,false,false,39),
  -- E. Saúde ocupacional (sensíveis — acesso restrito)
  ('occupational_health','medical_cert','Atestado médico',true,true,false,false,40),
  ('occupational_health','fitness_decl','Declaração de aptidão física',true,true,false,false,41),
  ('occupational_health','medical_inspection','Certificado de inspeção médica',true,true,false,false,42),
  ('occupational_health','other_health_doc','Outros documentos de saúde ocupacional',true,true,false,false,43),
  -- F. Outros documentos
  ('other','driving_license','Carta de condução',true,false,false,false,50),
  ('other','criminal_record','Registo criminal',true,true,false,false,51),
  ('other','safety_cert','Certificados de segurança',true,false,false,false,52),
  ('other','other','Outros documentos relevantes',false,false,false,false,53)
ON CONFLICT (code) DO NOTHING;
