-- As atribuições existentes conservam integralmente os seus âmbitos e acessos.
-- Não inventar fundamento, autor ou data de concessão para registos antigos.
ALTER TABLE procurement_grants
 ADD COLUMN justification text CHECK(justification IS NULL OR length(justification) BETWEEN 10 AND 1000),
 ADD COLUMN valid_from date,
 ADD COLUMN valid_until date,
 ADD COLUMN created_by integer REFERENCES users,
 ADD COLUMN created_at timestamptz,
 ADD COLUMN revoked_by integer REFERENCES users,
 ADD COLUMN revoked_at timestamptz,
 ADD COLUMN revocation_reason text,
 ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK(version>0),
 ADD CONSTRAINT procurement_grant_period CHECK(valid_until IS NULL OR valid_from IS NULL OR valid_until>=valid_from),
 ADD CONSTRAINT procurement_grant_revocation CHECK(
  (revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL) OR
  (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revocation_reason IS NOT NULL AND length(revocation_reason) BETWEEN 10 AND 1000)
 );
ALTER TABLE procurement_grants ALTER COLUMN created_at SET DEFAULT now();
DROP INDEX procurement_grants_unique;
CREATE UNIQUE INDEX procurement_grants_unique ON procurement_grants(user_id,role,coalesce(department_id,0)) WHERE revoked_at IS NULL;
