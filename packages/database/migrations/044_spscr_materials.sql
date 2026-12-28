-- Sistema de Gestão dos Materiais de Promoção da Saúde e Comunicação de Risco (SPSCR)
-- Catálogo de materiais (Gráficos, Sonoros, Vídeos, Digital) + stock para materiais Gráficos.

CREATE TABLE IF NOT EXISTS spscr_materials (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 180),
  category TEXT NOT NULL CHECK (category IN ('graficos','sonoros','videos','digital')),
  subtype TEXT NOT NULL CHECK (length(trim(subtype)) BETWEEN 2 AND 80),
  theme TEXT NOT NULL DEFAULT '',
  production_year INTEGER CHECK (production_year IS NULL OR production_year BETWEEN 1990 AND 2200),
  edition TEXT NOT NULL DEFAULT '',
  producer TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  mockup_stored_name TEXT UNIQUE,
  mockup_original_name TEXT,
  mockup_mime TEXT,
  mockup_size INTEGER CHECK (mockup_size IS NULL OR mockup_size BETWEEN 1 AND 8388608),
  created_by INTEGER NOT NULL REFERENCES users(id),
  updated_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS spscr_materials_cat_sub ON spscr_materials(category, subtype);
CREATE INDEX IF NOT EXISTS spscr_materials_theme ON spscr_materials(theme);
CREATE INDEX IF NOT EXISTS spscr_materials_year ON spscr_materials(production_year);

CREATE TABLE IF NOT EXISTS spscr_material_movements (
  id SERIAL PRIMARY KEY,
  material_id INTEGER NOT NULL REFERENCES spscr_materials(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('entry','exit')),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  movement_date DATE NOT NULL DEFAULT CURRENT_DATE,
  recipient TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS spscr_material_movements_mat ON spscr_material_movements(material_id, movement_date DESC);
