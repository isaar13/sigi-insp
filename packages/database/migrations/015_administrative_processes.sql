ALTER TABLE users DROP CONSTRAINT users_valid_modules;
ALTER TABLE users ADD CONSTRAINT users_valid_modules CHECK(cardinality(modules) BETWEEN 1 AND 5 AND modules <@ ARRAY['transport','tasks','stocks','procurement','processes']::text[] AND array_position(modules,NULL) IS NULL);
ALTER TABLE notifications DROP CONSTRAINT notifications_module_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_module_check CHECK(module IN ('transport','tasks','stocks','procurement','processes'));
ALTER TABLE email_outbox DROP CONSTRAINT email_outbox_module_check;
ALTER TABLE email_outbox ADD CONSTRAINT email_outbox_module_check CHECK(module IN ('transport','tasks','stocks','procurement','processes'));
ALTER TABLE audit_logs DROP CONSTRAINT audit_logs_module_check;
ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_module_check CHECK(module IN ('transport','tasks','stocks','procurement','processes'));

CREATE TABLE process_types(id serial PRIMARY KEY,key text NOT NULL UNIQUE,name text NOT NULL, "group" text NOT NULL CHECK("group" IN ('general','leave','absence')),confidentiality text NOT NULL CHECK(confidentiality IN ('institutional','personal','medical')),workflow jsonb NOT NULL DEFAULT '[]',validation_reference text NOT NULL DEFAULT '',active boolean NOT NULL DEFAULT true,retention_days integer CHECK(retention_days BETWEEN 1 AND 36500),version integer NOT NULL DEFAULT 1);
INSERT INTO process_types(key,name,"group",confidentiality,workflow) VALUES
('leave','Pedido de férias','leave','personal','[{"label":"Conferência de saldo e período","role":"hr","department_id":null}]'),
('leave_change','Alteração ou interrupção de férias','leave','personal','[{"label":"Conferência da alteração","role":"hr","department_id":null}]'),
('sick_notice','Comunicação de baixa médica','absence','medical','[{"label":"Receção e conferência documental","role":"hr","department_id":null}]'),
('medical_certificate','Entrega de atestado médico','absence','medical','[{"label":"Conferência documental","role":"hr","department_id":null}]'),
('absence','Justificação de faltas','absence','personal','[{"label":"Análise administrativa","role":"hr","department_id":null}]'),
('license','Pedido de licença','absence','personal','[{"label":"Análise administrativa","role":"hr","department_id":null}]'),
('parental','Licença de maternidade ou paternidade','absence','personal','[{"label":"Conferência administrativa","role":"hr","department_id":null}]'),
('declaration','Declaração de serviço','general','personal','[{"label":"Análise do requerimento","role":"hr","department_id":null}]'),
('certificate','Pedido de certidão','general','personal','[{"label":"Análise do requerimento","role":"protocol","department_id":null}]'),
('mission','Deslocação em missão de serviço','general','personal','[{"label":"Análise pelo serviço","role":"manager","department_id":null}]'),
('authorization','Autorização administrativa','general','personal','[{"label":"Análise pela entidade competente","role":"authority","department_id":null}]'),
('general','Requerimento geral','general','personal','[{"label":"Análise inicial","role":"protocol","department_id":null}]'),
('incoming','Correspondência recebida','general','institutional','[{"label":"Tramitação pelo serviço","role":"protocol","department_id":null}]'),
('outgoing','Correspondência expedida','general','institutional','[{"label":"Conferência de expedição","role":"protocol","department_id":null}]'),
('internal','Ofício, memorando ou comunicação interna','general','institutional','[{"label":"Análise pelo serviço","role":"manager","department_id":null}]'),
('other','Outro processo administrativo','general','personal','[{"label":"Análise inicial","role":"protocol","department_id":null}]');
-- Estes fluxos são propostas de configuração. A submissão exige uma referência de validação institucional.
CREATE TABLE process_grants(id serial PRIMARY KEY,user_id integer NOT NULL REFERENCES users,role text NOT NULL CHECK(role IN ('protocol','manager','hr','medical','authority','auditor')),type_id integer REFERENCES process_types,department_id integer REFERENCES departments,justification text NOT NULL,expires_at timestamptz,CHECK(role<>'auditor' OR expires_at IS NOT NULL));
CREATE UNIQUE INDEX process_grants_scope ON process_grants(user_id,role,coalesce(type_id,0),coalesce(department_id,0));
CREATE TABLE administrative_processes(id serial PRIMARY KEY,type_id integer NOT NULL REFERENCES process_types,owner_id integer NOT NULL REFERENCES users,registered_by integer NOT NULL REFERENCES users,department_id integer REFERENCES departments,responsible_department_id integer REFERENCES departments,applicant_name text NOT NULL,applicant_identification text NOT NULL DEFAULT '',recipient text NOT NULL DEFAULT '',subject text NOT NULL,description text NOT NULL DEFAULT '',confidentiality text NOT NULL CHECK(confidentiality IN ('institutional','personal','medical')),priority text NOT NULL DEFAULT 'normal',channel text NOT NULL DEFAULT 'platform',status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','submitted','analysis','clarification','returned','approved','rejected','cancelled','archived')),step integer NOT NULL DEFAULT 0,workflow_snapshot jsonb NOT NULL DEFAULT '[]',due_date date,start_date date,end_date date,amendment_of integer REFERENCES administrative_processes,leave_days jsonb NOT NULL DEFAULT '{}',document_status text NOT NULL DEFAULT 'pending' CHECK(document_status IN ('pending','received','checked','incomplete','registered')),version integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),submitted_at timestamptz,closed_at timestamptz,retain_until date,CHECK(end_date IS NULL OR start_date IS NOT NULL AND end_date>=start_date));
CREATE INDEX processes_owner ON administrative_processes(owner_id,id DESC);
CREATE INDEX processes_department_status ON administrative_processes(responsible_department_id,status,due_date);
CREATE TABLE process_events(id serial PRIMARY KEY,process_id integer NOT NULL REFERENCES administrative_processes,actor_id integer NOT NULL REFERENCES users,action text NOT NULL,note text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX process_events_parent ON process_events(process_id,id);
CREATE TABLE process_documents(id serial PRIMARY KEY,process_id integer NOT NULL REFERENCES administrative_processes,actor_id integer NOT NULL REFERENCES users,stored_name text NOT NULL UNIQUE,original_name text NOT NULL,mime text NOT NULL,size integer NOT NULL CHECK(size BETWEEN 1 AND 8388608),medical boolean NOT NULL DEFAULT false,version integer NOT NULL DEFAULT 1,replaces_id integer REFERENCES process_documents,created_at timestamptz NOT NULL DEFAULT now(),deleted_at timestamptz);
CREATE INDEX process_documents_parent ON process_documents(process_id,id);
CREATE TABLE leave_accounts(user_id integer NOT NULL REFERENCES users,year integer NOT NULL CHECK(year BETWEEN 1900 AND 2200),entitlement numeric(8,2) NOT NULL CHECK(entitlement>=0),counting text NOT NULL CHECK(counting IN ('calendar','working')),workdays integer[] NOT NULL,reference text NOT NULL,validated_by integer NOT NULL REFERENCES users,version integer NOT NULL DEFAULT 1,PRIMARY KEY(user_id,year),CHECK(cardinality(workdays) BETWEEN 1 AND 7 AND workdays <@ ARRAY[1,2,3,4,5,6,7]));
CREATE TABLE leave_holidays(date date PRIMARY KEY,name text NOT NULL,recorded_by integer NOT NULL REFERENCES users);
CREATE TABLE leave_records(process_id integer NOT NULL REFERENCES administrative_processes,user_id integer NOT NULL REFERENCES users,year integer NOT NULL,days numeric(8,2) NOT NULL CHECK(days>0),active boolean NOT NULL DEFAULT true,PRIMARY KEY(process_id,year),FOREIGN KEY(user_id,year) REFERENCES leave_accounts(user_id,year));
CREATE INDEX leave_records_account ON leave_records(user_id,year) WHERE active;

ALTER TABLE procurement_attachments DROP CONSTRAINT procurement_attachments_mime_check;
ALTER TABLE procurement_attachments ADD CONSTRAINT procurement_attachments_mime_check CHECK(mime IN ('application/pdf','image/png','image/jpeg','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'));
ALTER TABLE procurement_requisitions DROP CONSTRAINT procurement_requisitions_return_status_check;
ALTER TABLE procurement_requisitions ADD CONSTRAINT procurement_requisitions_return_status_check CHECK(return_status IN ('validation','administrative_review','financial_review','awaiting_authorization','authorized','in_acquisition','in_reception'));
