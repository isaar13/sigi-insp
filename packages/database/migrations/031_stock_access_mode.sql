-- Preserve accounts without configured local access. Existing grants (including revoked
-- or expired grants) opt the account into a persistent, fail-closed local scope.
ALTER TABLE users
 ADD COLUMN stock_access_mode text NOT NULL DEFAULT 'legacy' CHECK(stock_access_mode IN ('legacy','scoped')),
 ADD COLUMN stock_access_version integer NOT NULL DEFAULT 1 CHECK(stock_access_version>0);
UPDATE users u SET stock_access_mode='scoped'
 WHERE EXISTS(SELECT 1 FROM stock_location_grants g WHERE g.user_id=u.id);
