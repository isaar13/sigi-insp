ALTER TABLE users DROP CONSTRAINT users_valid_modules;
ALTER TABLE users ADD CONSTRAINT users_valid_modules CHECK(cardinality(modules) BETWEEN 1 AND 7 AND modules <@ ARRAY['transport','tasks','stocks','procurement','processes','patrimonio','suporte']::text[] AND array_position(modules,NULL) IS NULL);
-- Existing employees keep their permissions. Administrators can configure the new access areas.
UPDATE users u SET modules=modules||ARRAY['patrimonio','suporte']::text[] WHERE active AND deleted_at IS NULL AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='admin');
