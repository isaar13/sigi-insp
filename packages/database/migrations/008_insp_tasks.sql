-- Extensão aditiva: os dados e perfis existentes de Transportes são preservados.
CREATE TABLE task_units (
 id serial PRIMARY KEY, name text NOT NULL CHECK(length(name) BETWEEN 2 AND 140),
 parent_id integer REFERENCES task_units, department_id integer UNIQUE REFERENCES departments,
 active boolean NOT NULL DEFAULT true, CHECK(parent_id IS DISTINCT FROM id)
);
INSERT INTO task_units(name,department_id) SELECT name,id FROM departments;
CREATE TABLE task_grants (
 id serial PRIMARY KEY, user_id integer NOT NULL REFERENCES users,
 role text NOT NULL CHECK(role IN ('service_manager','unit_manager','board')),
 unit_id integer REFERENCES task_units,
 CHECK((role='board' AND unit_id IS NULL) OR (role<>'board' AND unit_id IS NOT NULL))
);
CREATE UNIQUE INDEX task_grants_unique ON task_grants(user_id,role,coalesce(unit_id,0));
CREATE TABLE tasks (
 id serial PRIMARY KEY, title text NOT NULL CHECK(length(title) BETWEEN 3 AND 180),
 description text NOT NULL DEFAULT '', expected_result text NOT NULL DEFAULT '',
 unit_id integer NOT NULL REFERENCES task_units, created_by integer NOT NULL REFERENCES users,
 assignee_id integer NOT NULL REFERENCES users, supervisor_id integer REFERENCES users,
 board_id integer REFERENCES users, priority text NOT NULL CHECK(priority IN ('high','medium','low')),
 due_date date NOT NULL, status text NOT NULL DEFAULT 'todo' CHECK(status IN ('todo','in_progress','done')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 completed_at timestamptz, completion_note text, version integer NOT NULL DEFAULT 1,
 CHECK((status='done')=(completed_at IS NOT NULL))
);
CREATE INDEX tasks_unit ON tasks(unit_id);
CREATE INDEX tasks_assignee ON tasks(assignee_id,status,due_date);
CREATE TABLE task_events (
 id serial PRIMARY KEY, task_id integer NOT NULL REFERENCES tasks, actor_id integer NOT NULL REFERENCES users,
 action text NOT NULL, detail jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE task_comments (
 id serial PRIMARY KEY, task_id integer NOT NULL REFERENCES tasks, actor_id integer NOT NULL REFERENCES users,
 body text NOT NULL CHECK(length(body) BETWEEN 1 AND 4000), created_at timestamptz NOT NULL DEFAULT now()
);
-- Anexos separados dos ficheiros da frota para não herdar permissões de Transportes.
CREATE TABLE task_attachments (
 id serial PRIMARY KEY, task_id integer NOT NULL REFERENCES tasks, actor_id integer NOT NULL REFERENCES users,
 stored_name text NOT NULL UNIQUE, original_name text NOT NULL, mime text NOT NULL, size integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
