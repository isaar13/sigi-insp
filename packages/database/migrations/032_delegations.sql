-- Delegações com titular, substituto, âmbito e validade. SP-02.08.
-- Idempotente; revogação preserva o registo.
CREATE TABLE IF NOT EXISTS delegations (
  id SERIAL PRIMARY KEY,
  delegator_user_id INTEGER NOT NULL REFERENCES users(id),
  delegate_user_id  INTEGER NOT NULL REFERENCES users(id),
  scope             TEXT NOT NULL,
  scope_ref         TEXT,
  valid_from        DATE NOT NULL,
  valid_until       DATE,
  reason            TEXT,
  revoked_at        TIMESTAMPTZ,
  revoked_by        INTEGER REFERENCES users(id),
  revoked_reason    TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by        INTEGER NOT NULL REFERENCES users(id),
  CHECK (valid_until IS NULL OR valid_until >= valid_from)
);

CREATE INDEX IF NOT EXISTS delegations_delegator ON delegations(delegator_user_id);
CREATE INDEX IF NOT EXISTS delegations_delegate  ON delegations(delegate_user_id);
CREATE INDEX IF NOT EXISTS delegations_scope_dates ON delegations(scope, valid_from, valid_until);
CREATE INDEX IF NOT EXISTS delegations_pair_scope ON delegations(delegator_user_id, delegate_user_id, scope);
