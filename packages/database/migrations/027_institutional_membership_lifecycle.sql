ALTER TABLE institutional_memberships
 ADD COLUMN revoked_by integer REFERENCES users,
 ADD COLUMN revocation_reason text,
 ADD CONSTRAINT institutional_membership_revocation CHECK(
  (revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL) OR
  (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revocation_reason IS NOT NULL AND length(revocation_reason) BETWEEN 10 AND 1000)
 );
