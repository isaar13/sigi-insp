CREATE TABLE process_task_links(
 id serial PRIMARY KEY,
 process_id integer NOT NULL REFERENCES administrative_processes(id) ON DELETE CASCADE,
 task_id integer NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
 step integer NOT NULL CHECK(step>=0),
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(process_id,step)
);
CREATE INDEX process_task_links_active ON process_task_links(process_id,active);
