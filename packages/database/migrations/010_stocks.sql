-- Terceiro módulo; os acessos anteriores e os dados operacionais são preservados.
ALTER TABLE users DROP CONSTRAINT users_valid_modules;
ALTER TABLE users ADD CONSTRAINT users_valid_modules CHECK (
 cardinality(modules) BETWEEN 1 AND 3 AND modules <@ ARRAY['transport','tasks','stocks']::text[] AND array_position(modules,NULL) IS NULL
);
ALTER TABLE users ADD COLUMN stock_role text NOT NULL DEFAULT 'viewer' CHECK(stock_role IN ('viewer','manager'));
ALTER TABLE notifications DROP CONSTRAINT notifications_module_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_module_check CHECK(module IN ('transport','tasks','stocks'));
ALTER TABLE email_outbox DROP CONSTRAINT email_outbox_module_check;
ALTER TABLE email_outbox ADD CONSTRAINT email_outbox_module_check CHECK(module IN ('transport','tasks','stocks'));
ALTER TABLE audit_logs DROP CONSTRAINT audit_logs_module_check;
ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_module_check CHECK(module IN ('transport','tasks','stocks'));

CREATE TABLE stock_categories(id serial PRIMARY KEY,name text NOT NULL UNIQUE CHECK(length(name) BETWEEN 2 AND 80));
INSERT INTO stock_categories(name) VALUES('Escritório'),('Laboratório'),('Equipamento de proteção'),('Limpeza e higiene'),('Outros materiais');
CREATE TABLE stock_locations(id serial PRIMARY KEY,name text NOT NULL UNIQUE CHECK(length(name) BETWEEN 2 AND 120),department_id integer REFERENCES departments,active boolean NOT NULL DEFAULT true);
CREATE TABLE stock_items(
 id serial PRIMARY KEY,code text NOT NULL UNIQUE CHECK(length(code) BETWEEN 2 AND 40),name text NOT NULL CHECK(length(name) BETWEEN 2 AND 160),
 category_id integer NOT NULL REFERENCES stock_categories,unit text NOT NULL CHECK(length(unit) BETWEEN 1 AND 30),
 minimum numeric(14,3) NOT NULL DEFAULT 0 CHECK(minimum>=0),track_lots boolean NOT NULL DEFAULT false,expiry_required boolean NOT NULL DEFAULT false,
 notes text NOT NULL DEFAULT '',active boolean NOT NULL DEFAULT true,created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE stock_batches(
 id serial PRIMARY KEY,item_id integer NOT NULL REFERENCES stock_items,location_id integer NOT NULL REFERENCES stock_locations,
 lot_number text NOT NULL DEFAULT '',expiry date,quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK(quantity>=0)
);
CREATE UNIQUE INDEX stock_batch_identity ON stock_batches(item_id,location_id,lot_number,coalesce(expiry,'infinity'::date));
CREATE INDEX stock_batches_expiry ON stock_batches(expiry) WHERE quantity>0;
CREATE TABLE stock_movements(
 id serial PRIMARY KEY,item_id integer NOT NULL REFERENCES stock_items,kind text NOT NULL CHECK(kind IN ('entry','exit','transfer','adjustment')),
 quantity numeric(14,3) NOT NULL CHECK(quantity>0),source_batch_id integer REFERENCES stock_batches,destination_batch_id integer REFERENCES stock_batches,
 before_quantity numeric(14,3),after_quantity numeric(14,3),reference text NOT NULL DEFAULT '',recipient text NOT NULL DEFAULT '',
 reason text NOT NULL CHECK(length(reason) BETWEEN 3 AND 2000),actor_id integer NOT NULL REFERENCES users,created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((kind='entry' AND source_batch_id IS NULL AND destination_batch_id IS NOT NULL) OR
       (kind='exit' AND source_batch_id IS NOT NULL AND destination_batch_id IS NULL) OR
       (kind='transfer' AND source_batch_id IS NOT NULL AND destination_batch_id IS NOT NULL AND source_batch_id<>destination_batch_id) OR
       (kind='adjustment' AND source_batch_id IS NOT NULL AND destination_batch_id IS NULL AND before_quantity IS NOT NULL AND after_quantity IS NOT NULL))
);
CREATE INDEX stock_movements_item_date ON stock_movements(item_id,created_at DESC,id DESC);

-- Apenas a administração ativa recebe a entrada inicial; outras contas mantêm os módulos atuais.
UPDATE users u SET modules=array_append(modules,'stocks') WHERE active AND deleted_at IS NULL AND NOT('stocks'=ANY(modules)) AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='admin');
