\set ON_ERROR_STOP on
BEGIN;
-- Preservar integralmente contas, perfis, sessões, departamentos e configurações.
LOCK TABLE users, user_roles IN SHARE MODE;
CREATE TEMP TABLE preserved_users AS SELECT * FROM users;
CREATE TEMP TABLE preserved_roles AS SELECT * FROM user_roles;

-- Este procedimento destina-se exclusivamente ao piloto com dados fictícios.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM vehicles WHERE plate NOT IN
    ('ST-01-IN','ST-02-IN','ST-03-IN','ST-04-IN','ST-05-IN','ST-06-IN')
    AND NOT (brand='INSP' AND model='Verificação de eliminação' AND deleted_at IS NOT NULL))
    OR EXISTS (SELECT 1 FROM requests WHERE purpose NOT IN
      ('Missão institucional de demonstração',
       'Confirmar o funcionamento de pedido, aprovação e cancelamento no servidor.'))
    OR EXISTS (SELECT 1 FROM drivers WHERE license_number NOT IN
      ('CV-INSP-1','CV-INSP-2','CV-INSP-3','CV-INSP-4'))
    OR EXISTS (SELECT 1 FROM files)
  THEN RAISE EXCEPTION 'Dados diferentes do piloto conhecido: limpeza cancelada.';
  END IF;
END $$;

DELETE FROM email_outbox;
DELETE FROM notifications;
DELETE FROM scheduled_events;
DELETE FROM trip_logs;
DELETE FROM request_events;
DELETE FROM assignments;
DELETE FROM requests;
DELETE FROM maintenance_records;
DELETE FROM fuel_records;
DELETE FROM vehicle_blocks;
DELETE FROM vehicle_documents;
DELETE FROM vehicles;
DELETE FROM drivers;
DELETE FROM audit_logs;

DO $$ BEGIN
  IF EXISTS ((SELECT * FROM users EXCEPT SELECT * FROM preserved_users)
    UNION ALL (SELECT * FROM preserved_users EXCEPT SELECT * FROM users))
    OR EXISTS ((SELECT * FROM user_roles EXCEPT SELECT * FROM preserved_roles)
    UNION ALL (SELECT * FROM preserved_roles EXCEPT SELECT * FROM user_roles))
  THEN RAISE EXCEPTION 'As contas ou os perfis foram alterados: transação cancelada.';
  END IF;
END $$;
INSERT INTO audit_logs(action,entity,data)
VALUES ('cleanup_demo','system','{"reason":"Limpeza de dados de teste autorizada; utilizadores e perfis preservados; backup realizado antes da execução."}');
COMMIT;
