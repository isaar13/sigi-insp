-- Escopos explícitos de consulta e gestão de Stocks por local.
-- Não altera os perfis históricos nem cria atribuições retroativas.
CREATE TABLE stock_location_grants (
 id serial PRIMARY KEY,
 user_id integer NOT NULL REFERENCES users,
 location_id integer NOT NULL REFERENCES stock_locations,
 role text NOT NULL CHECK(role IN ('viewer','manager')),
 justification text NOT NULL CHECK(length(justification) BETWEEN 10 AND 1000),
 valid_from date NOT NULL DEFAULT CURRENT_DATE,
 valid_until date,
 created_by integer NOT NULL REFERENCES users,
 created_at timestamptz NOT NULL DEFAULT now(),
 revoked_by integer REFERENCES users,
 revoked_at timestamptz,
 revocation_reason text,
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 CHECK(valid_until IS NULL OR valid_until>=valid_from),
 CHECK(
  (revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL) OR
  (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND length(revocation_reason) BETWEEN 10 AND 1000)
 )
);
CREATE UNIQUE INDEX stock_location_grants_active
 ON stock_location_grants(user_id,location_id,role)
 WHERE revoked_at IS NULL;
CREATE INDEX stock_location_grants_access
 ON stock_location_grants(user_id,location_id,revoked_at,valid_from,valid_until);
