-- Registos específicos das áreas institucionais num só modelo extensível.
-- Não cria competências, vínculos, fluxos ou capacidades administrativas.
CREATE TABLE institutional_area_records (
 id serial PRIMARY KEY,
 workspace_code text NOT NULL CHECK(workspace_code IN ('conselho','saf','investigacao','laboratorios','observatorio','cooperacao')),
 record_type text NOT NULL,
 title text NOT NULL CHECK(length(title) BETWEEN 2 AND 180),
 description text CHECK(description IS NULL OR length(description)<=4000),
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','scheduled','completed','archived','cancelled')),
 responsible_id integer REFERENCES users,
 unit_id integer REFERENCES task_units,
 start_date date,
 end_date date,
 metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_by integer NOT NULL REFERENCES users,
 updated_by integer NOT NULL REFERENCES users,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 deleted_at timestamptz,
 CHECK(end_date IS NULL OR start_date IS NULL OR end_date>=start_date),
 CHECK(jsonb_typeof(metadata)= 'object')
);

CREATE INDEX institutional_area_records_workspace ON institutional_area_records(workspace_code,deleted_at,record_type,status);
CREATE INDEX institutional_area_records_responsible ON institutional_area_records(responsible_id) WHERE deleted_at IS NULL;
