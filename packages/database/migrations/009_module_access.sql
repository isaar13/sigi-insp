-- Preservar os acessos existentes. A administração passa a escolher os módulos por conta.
ALTER TABLE users ADD COLUMN modules text[] NOT NULL DEFAULT ARRAY['transport','tasks'];
ALTER TABLE users ADD CONSTRAINT users_valid_modules CHECK (
 modules=ARRAY['transport'] OR modules=ARRAY['tasks'] OR
 modules=ARRAY['transport','tasks'] OR modules=ARRAY['tasks','transport']
);

ALTER TABLE notifications ADD COLUMN module text CHECK(module IN ('transport','tasks'));
UPDATE notifications SET module=CASE WHEN title LIKE 'Tarefas · %' THEN 'tasks'
 WHEN title='Bem-vindo à plataforma' THEN NULL ELSE 'transport' END;

ALTER TABLE email_outbox ADD COLUMN module text CHECK(module IN ('transport','tasks'));
ALTER TABLE email_outbox ADD COLUMN user_id integer REFERENCES users;
UPDATE email_outbox SET module=CASE WHEN subject LIKE 'Tarefas · %' THEN 'tasks'
 WHEN subject IN ('INSP · Recuperar acesso','Bem-vindo à plataforma') THEN NULL ELSE 'transport' END;
UPDATE email_outbox e SET user_id=u.id FROM users u WHERE e.recipient=u.email;

ALTER TABLE audit_logs ADD COLUMN module text CHECK(module IN ('transport','tasks'));
UPDATE audit_logs SET module=CASE
 WHEN entity IN ('tasks','task_units','task_grants','task_attachments') THEN 'tasks'
 WHEN entity IN ('vehicles','drivers','requests','assignments','maintenance','fuel','files','settings','vehicle_documents','trip_logs','vehicle_blocks') THEN 'transport'
 ELSE NULL END;
