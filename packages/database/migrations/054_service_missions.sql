CREATE TABLE IF NOT EXISTS mission_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  report_deadline_days INTEGER NOT NULL DEFAULT 5 CHECK (report_deadline_days BETWEEN 1 AND 60),
  counting_mode TEXT NOT NULL DEFAULT 'calendar' CHECK (counting_mode IN ('calendar', 'working')),
  block_overdue_missions BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO mission_settings (id, report_deadline_days, counting_mode, block_overdue_missions)
VALUES (1, 5, 'calendar', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS service_missions (
  process_id INTEGER PRIMARY KEY REFERENCES administrative_processes(id) ON DELETE CASCADE,
  mission_status TEXT NOT NULL DEFAULT 'draft' CHECK (
    mission_status IN (
      'draft',
      'communicated',
      'authorized',
      'completed_mission',
      'report_submitted',
      'returned',
      'supervisor_acknowledged',
      'sent_to_cabinet',
      'cancelled'
    )
  ),
  location TEXT NOT NULL DEFAULT '',
  organizer_entity TEXT NOT NULL DEFAULT '',
  represented_institution TEXT NOT NULL DEFAULT 'Instituto Nacional de Saúde Pública (INSP)',
  participants TEXT NOT NULL DEFAULT '',
  funding_context TEXT NOT NULL DEFAULT '',
  vehicle_request_id INTEGER REFERENCES requests(id) ON DELETE SET NULL,
  report_due_date DATE,

  cabinet_comm_date DATE,
  cabinet_comm_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  cabinet_comm_document_id INTEGER REFERENCES process_documents(id) ON DELETE SET NULL,

  cabinet_response_date DATE,
  cabinet_response_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  cabinet_response_document_id INTEGER REFERENCES process_documents(id) ON DELETE SET NULL,
  cabinet_response_note TEXT NOT NULL DEFAULT '',

  completed_at TIMESTAMPTZ,

  supervisor_ack_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  supervisor_ack_at TIMESTAMPTZ,
  supervisor_ack_note TEXT NOT NULL DEFAULT '',

  cabinet_sent_date DATE,
  cabinet_sent_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  cabinet_sent_document_id INTEGER REFERENCES process_documents(id) ON DELETE SET NULL,
  cabinet_sent_reference TEXT NOT NULL DEFAULT '',

  alert_day3_sent_at TIMESTAMPTZ,
  alert_day5_sent_at TIMESTAMPTZ,
  alert_overdue_sent_at TIMESTAMPTZ,

  return_reason TEXT NOT NULL DEFAULT '',
  cancel_reason TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_service_missions_status ON service_missions(mission_status, report_due_date);

CREATE TABLE IF NOT EXISTS mission_report_versions (
  id SERIAL PRIMARY KEY,
  process_id INTEGER NOT NULL REFERENCES service_missions(process_id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  is_submitted BOOLEAN NOT NULL DEFAULT FALSE,
  context_text TEXT NOT NULL DEFAULT '',
  objective_text TEXT NOT NULL DEFAULT '',
  activities_text TEXT NOT NULL DEFAULT '',
  results_text TEXT NOT NULL DEFAULT '',
  constraints_text TEXT NOT NULL DEFAULT '',
  recommendations_text TEXT NOT NULL DEFAULT '',
  next_steps_text TEXT NOT NULL DEFAULT '',
  observations_text TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (process_id, version_number)
);
