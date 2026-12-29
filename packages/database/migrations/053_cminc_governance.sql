CREATE TABLE IF NOT EXISTS cminc_institutions (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  representative TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cminc_meetings (
  id SERIAL PRIMARY KEY,
  year INTEGER NOT NULL DEFAULT 2027,
  code TEXT NOT NULL,
  meeting_type TEXT NOT NULL DEFAULT 'Ordinária',
  planned_date DATE,
  held_date DATE,
  notice_sent_date DATE,
  agenda_docs_sent BOOLEAN NOT NULL DEFAULT FALSE,
  quorum_reached BOOLEAN NOT NULL DEFAULT FALSE,
  deliberations_count INTEGER NOT NULL DEFAULT 0,
  carried_over_count INTEGER NOT NULL DEFAULT 0,
  draft_minutes_sent_date DATE,
  minutes_approved_signed BOOLEAN NOT NULL DEFAULT FALSE,
  minutes_archive_url TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (year, code)
);

CREATE TABLE IF NOT EXISTS cminc_attendance (
  id SERIAL PRIMARY KEY,
  meeting_id INTEGER NOT NULL REFERENCES cminc_meetings(id) ON DELETE CASCADE,
  institution_id INTEGER NOT NULL REFERENCES cminc_institutions(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('P', 'R', 'FJ', 'F')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (meeting_id, institution_id)
);

CREATE TABLE IF NOT EXISTS cminc_deliberations (
  id SERIAL PRIMARY KEY,
  year INTEGER NOT NULL DEFAULT 2027,
  code TEXT NOT NULL,
  meeting_code TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  responsible TEXT NOT NULL DEFAULT '',
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'Não iniciada',
  completion_date DATE,
  article_ref TEXT NOT NULL DEFAULT '',
  evidence TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (year, code)
);

CREATE TABLE IF NOT EXISTS cminc_duties (
  id SERIAL PRIMARY KEY,
  year INTEGER NOT NULL DEFAULT 2027,
  institution_id INTEGER NOT NULL REFERENCES cminc_institutions(id) ON DELETE CASCADE,
  d1 INTEGER CHECK (d1 IS NULL OR d1 IN (0, 1, 2)),
  d2 INTEGER CHECK (d2 IS NULL OR d2 IN (0, 1, 2)),
  d3 INTEGER CHECK (d3 IS NULL OR d3 IN (0, 1, 2)),
  d4 INTEGER CHECK (d4 IS NULL OR d4 IN (0, 1, 2)),
  d5 INTEGER CHECK (d5 IS NULL OR d5 IN (0, 1, 2)),
  d6 INTEGER CHECK (d6 IS NULL OR d6 IN (0, 1, 2)),
  d7 INTEGER CHECK (d7 IS NULL OR d7 IN (0, 1, 2)),
  d8 INTEGER CHECK (d8 IS NULL OR d8 IN (0, 1, 2)),
  d9 INTEGER CHECK (d9 IS NULL OR d9 IN (0, 1, 2)),
  d10 INTEGER CHECK (d10 IS NULL OR d10 IN (0, 1, 2)),
  d11 INTEGER CHECK (d11 IS NULL OR d11 IN (0, 1, 2)),
  evidence TEXT NOT NULL DEFAULT '',
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (year, institution_id)
);

CREATE TABLE IF NOT EXISTS cminc_indicators (
  id SERIAL PRIMARY KEY,
  year INTEGER NOT NULL DEFAULT 2027,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  target_value NUMERIC(16, 4),
  current_value NUMERIC(16, 4),
  dimension TEXT NOT NULL DEFAULT '',
  article_ref TEXT NOT NULL DEFAULT '',
  ind_type TEXT NOT NULL DEFAULT 'Processo',
  calc_method TEXT NOT NULL DEFAULT '',
  data_source TEXT NOT NULL DEFAULT '',
  frequency TEXT NOT NULL DEFAULT 'Trimestral',
  responsible TEXT NOT NULL DEFAULT '',
  baseline TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (year, code)
);
