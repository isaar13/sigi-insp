-- Aditiva: reutiliza o cadastro orgânico; não migra utilizadores nem processos.
ALTER TABLE task_units
 ADD COLUMN kind text NOT NULL DEFAULT 'other' CHECK(kind IN ('board','office','service','department','laboratory','other')),
 ADD COLUMN valid_from date,
 ADD COLUMN valid_until date,
 ADD CONSTRAINT task_unit_validity CHECK(valid_until IS NULL OR valid_from IS NULL OR valid_until>=valid_from);
CREATE TABLE institutional_workspaces (
 code text PRIMARY KEY CHECK(code IN ('conselho','saf','investigacao','laboratorios','observatorio','cooperacao')),
 name text NOT NULL,
 unit_id integer NOT NULL UNIQUE REFERENCES task_units,
 active boolean NOT NULL DEFAULT true
);
CREATE TABLE institutional_memberships (
 id serial PRIMARY KEY,
 user_id integer NOT NULL REFERENCES users,
 unit_id integer NOT NULL REFERENCES task_units,
 responsibility text NOT NULL CHECK(length(responsibility) BETWEEN 3 AND 160),
 valid_from date NOT NULL DEFAULT CURRENT_DATE,
 valid_until date,
 created_by integer NOT NULL REFERENCES users,
 justification text NOT NULL CHECK(length(justification) BETWEEN 10 AND 1000),
 created_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz,
 CHECK(valid_until IS NULL OR valid_until>=valid_from)
);
CREATE INDEX institutional_membership_access ON institutional_memberships(user_id,unit_id) WHERE revoked_at IS NULL;
