\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE preserved_users AS SELECT * FROM users;
CREATE TEMP TABLE preserved_roles AS SELECT * FROM user_roles;
INSERT INTO vehicles(plate,brand,model,type,seats,fuel,odometer,status)
VALUES ('ST-22-UT','Toyota','Hiace','Carrinha',18,'Por confirmar',NULL,'inactive'),
       ('ST-68-RF','Toyota','Hilux','Pick-up',5,'Por confirmar',NULL,'inactive'),
       ('ST-22-MA','Toyota','Hilux','Pick-up',5,'Por confirmar',NULL,'inactive');
INSERT INTO audit_logs(action,entity,entity_id,data)
SELECT 'create_real_fleet','vehicles',id,jsonb_build_object('plate',plate,'source','Dados e fotografias fornecidos pelo utilizador','pending','Combustível e quilometragem por confirmar; manter inativa')
FROM vehicles WHERE plate IN ('ST-22-UT','ST-68-RF','ST-22-MA');
DO $$ BEGIN
 IF EXISTS ((SELECT * FROM users EXCEPT SELECT * FROM preserved_users)
 UNION ALL (SELECT * FROM preserved_users EXCEPT SELECT * FROM users))
 OR EXISTS ((SELECT * FROM user_roles EXCEPT SELECT * FROM preserved_roles)
 UNION ALL (SELECT * FROM preserved_roles EXCEPT SELECT * FROM user_roles))
 THEN RAISE EXCEPTION 'Utilizadores ou perfis alterados; cadastro cancelado.'; END IF;
END $$;
COMMIT;
