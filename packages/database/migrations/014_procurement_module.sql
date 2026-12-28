-- Área de requisições integrada nos módulos existentes; os acessos antigos são preservados.
ALTER TABLE users DROP CONSTRAINT users_valid_modules;
ALTER TABLE users ADD CONSTRAINT users_valid_modules CHECK (
 cardinality(modules) BETWEEN 1 AND 4 AND modules <@ ARRAY['transport','tasks','stocks','procurement']::text[] AND array_position(modules,NULL) IS NULL
);
ALTER TABLE notifications DROP CONSTRAINT notifications_module_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_module_check CHECK(module IN ('transport','tasks','stocks','procurement'));
ALTER TABLE email_outbox DROP CONSTRAINT email_outbox_module_check;
ALTER TABLE email_outbox ADD CONSTRAINT email_outbox_module_check CHECK(module IN ('transport','tasks','stocks','procurement'));
ALTER TABLE audit_logs DROP CONSTRAINT audit_logs_module_check;
ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_module_check CHECK(module IN ('transport','tasks','stocks','procurement'));

CREATE TABLE procurement_grants(
 id serial PRIMARY KEY,
 user_id integer NOT NULL REFERENCES users,
 role text NOT NULL CHECK(role IN ('department_manager','administrative','finance','authorizer','procurement','receiver')),
 department_id integer REFERENCES departments,
 CHECK((role='department_manager')=(department_id IS NOT NULL))
);
CREATE UNIQUE INDEX procurement_grants_unique ON procurement_grants(user_id,role,coalesce(department_id,0));
CREATE INDEX procurement_grants_role_department ON procurement_grants(role,department_id);

CREATE TABLE procurement_workflows(
 request_type text PRIMARY KEY CHECK(request_type IN ('goods','services')),
 steps jsonb NOT NULL CHECK(jsonb_typeof(steps)='array' AND jsonb_array_length(steps)>=1),
 updated_by integer REFERENCES users,
 updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO procurement_workflows(request_type,steps) VALUES
('goods','[{"status":"validation","role":"department_manager"},{"status":"administrative_review","role":"administrative"},{"status":"financial_review","role":"finance"},{"status":"awaiting_authorization","role":"authorizer"},{"status":"authorized","role":"procurement"},{"status":"in_acquisition","role":"procurement"},{"status":"in_reception","role":"receiver"}]'),
('services','[{"status":"validation","role":"department_manager"},{"status":"administrative_review","role":"administrative"},{"status":"financial_review","role":"finance"},{"status":"awaiting_authorization","role":"authorizer"},{"status":"authorized","role":"procurement"},{"status":"in_acquisition","role":"procurement"},{"status":"in_reception","role":"receiver"}]');

CREATE TABLE procurement_requisitions(
 id serial PRIMARY KEY,
 request_type text NOT NULL CHECK(request_type IN ('goods','services')),
 requester_id integer NOT NULL REFERENCES users,
 department_id integer REFERENCES departments,
 title text NOT NULL CHECK(length(title) BETWEEN 3 AND 180),
 justification text NOT NULL DEFAULT '',
 priority text NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent')),
 estimated_value numeric(14,2) CHECK(estimated_value IS NULL OR estimated_value>=0),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','validation','administrative_review','financial_review','awaiting_authorization','authorized','in_acquisition','in_reception','returned','rejected','cancelled','completed')),
 return_status text CHECK(return_status IN ('draft','validation','administrative_review','financial_review','awaiting_authorization')),
 workflow_snapshot jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(workflow_snapshot)='array'),
 stock_check text NOT NULL DEFAULT 'pending' CHECK(stock_check IN ('pending','available','partial','unavailable','not_applicable')),
 stock_check_note text NOT NULL DEFAULT '',
 budget_reference text NOT NULL DEFAULT '',
 authorization_reference text NOT NULL DEFAULT '',
 procurement_reference text NOT NULL DEFAULT '',
 reception_note text NOT NULL DEFAULT '',
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX procurement_requisitions_requester ON procurement_requisitions(requester_id,created_at DESC);
CREATE INDEX procurement_requisitions_department_status ON procurement_requisitions(department_id,status,created_at DESC);
CREATE INDEX procurement_requisitions_status ON procurement_requisitions(status,updated_at);

CREATE TABLE procurement_items(
 id serial PRIMARY KEY,
 requisition_id integer NOT NULL REFERENCES procurement_requisitions ON DELETE CASCADE,
 description text NOT NULL CHECK(length(description) BETWEEN 2 AND 300),
 specifications text NOT NULL DEFAULT '',
 quantity numeric(14,3) NOT NULL CHECK(quantity>0),
 unit text NOT NULL CHECK(length(unit) BETWEEN 1 AND 40),
 estimated_unit_value numeric(14,2) CHECK(estimated_unit_value IS NULL OR estimated_unit_value>=0),
 position integer NOT NULL CHECK(position>0),
 UNIQUE(requisition_id,position)
);

CREATE TABLE procurement_events(
 id serial PRIMARY KEY,
 requisition_id integer NOT NULL REFERENCES procurement_requisitions ON DELETE CASCADE,
 actor_id integer NOT NULL REFERENCES users,
 action text NOT NULL CHECK(length(action) BETWEEN 2 AND 60),
 from_status text,
 to_status text,
 note text NOT NULL DEFAULT '',
 data jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX procurement_events_requisition ON procurement_events(requisition_id,id);

CREATE TABLE procurement_attachments(
 id serial PRIMARY KEY,
 requisition_id integer NOT NULL REFERENCES procurement_requisitions ON DELETE CASCADE,
 actor_id integer NOT NULL REFERENCES users,
 stored_name text NOT NULL UNIQUE,
 original_name text NOT NULL,
 mime text NOT NULL CHECK(mime IN ('application/pdf','image/png','image/jpeg')),
 size integer NOT NULL CHECK(size BETWEEN 1 AND 8388608),
 created_at timestamptz NOT NULL DEFAULT now()
);
