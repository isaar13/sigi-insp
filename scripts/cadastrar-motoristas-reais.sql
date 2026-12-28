\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE preserved_users AS SELECT * FROM users;
CREATE TEMP TABLE preserved_roles AS SELECT * FROM user_roles;
INSERT INTO drivers(name,phone,license_number,license_expiry,status)
VALUES ('Helder Tavares',NULL,NULL,NULL,'inactive'),
       ('Wilson Vaz',NULL,NULL,NULL,'inactive'),
       ('Edmilson Lima',NULL,NULL,NULL,'inactive');
INSERT INTO audit_logs(action,entity,entity_id,data)
SELECT 'create_real_driver','drivers',id,jsonb_build_object('name',name,'source','Nomes fornecidos pelo utilizador','pending','Contacto, número e validade da carta por confirmar')
FROM drivers WHERE name IN ('Helder Tavares','Wilson Vaz','Edmilson Lima');
DO $$ BEGIN
 IF EXISTS ((SELECT * FROM users EXCEPT SELECT * FROM preserved_users)
 UNION ALL (SELECT * FROM preserved_users EXCEPT SELECT * FROM users))
 OR EXISTS ((SELECT * FROM user_roles EXCEPT SELECT * FROM preserved_roles)
 UNION ALL (SELECT * FROM preserved_roles EXCEPT SELECT * FROM user_roles))
 THEN RAISE EXCEPTION 'Utilizadores ou perfis alterados; cadastro cancelado.'; END IF;
END $$;
COMMIT;
