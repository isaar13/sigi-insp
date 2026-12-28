-- Expansão para todas as áreas do organograma completo do INSP (12 áreas institucionais).
-- Idempotente; preserva dados e vínculos existentes.

ALTER TABLE institutional_workspaces
  DROP CONSTRAINT IF EXISTS institutional_workspaces_code_check;
ALTER TABLE institutional_workspaces
  ADD CONSTRAINT institutional_workspaces_code_check
  CHECK (code IN (
    'conselho','consultivo','cientifico','fiscal','secretariado',
    'cooperacao','investigacao','promocao','vigilancia','observatorio',
    'laboratorios','saf'
  ));

ALTER TABLE institutional_area_records
  DROP CONSTRAINT IF EXISTS institutional_area_records_workspace_code_check;
ALTER TABLE institutional_area_records
  ADD CONSTRAINT institutional_area_records_workspace_code_check
  CHECK (workspace_code IN (
    'conselho','consultivo','cientifico','fiscal','secretariado',
    'cooperacao','investigacao','promocao','vigilancia','observatorio',
    'laboratorios','saf'
  ));

ALTER TABLE pilot_focal_points
  DROP CONSTRAINT IF EXISTS pilot_focal_points_workspace_code_check;
ALTER TABLE pilot_focal_points
  ADD CONSTRAINT pilot_focal_points_workspace_code_check
  CHECK (workspace_code IN (
    'conselho','consultivo','cientifico','fiscal','secretariado',
    'cooperacao','investigacao','promocao','vigilancia','observatorio',
    'laboratorios','saf'
  ));
