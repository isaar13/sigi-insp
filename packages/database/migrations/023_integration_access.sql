ALTER TABLE users ADD COLUMN integration_role text NOT NULL DEFAULT 'user' CHECK(integration_role IN ('user','viewer','it_admin'));
