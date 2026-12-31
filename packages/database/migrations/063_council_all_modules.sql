-- Garante que todos os utilizadores com perfil de Conselho Diretivo (authority)
-- têm acesso aos 7 módulos da plataforma (sem atribuir admin nem acesso clínico).
UPDATE users
SET modules = ARRAY['transport','tasks','stocks','procurement','processes','patrimonio','suporte']::text[]
WHERE active
  AND deleted_at IS NULL
  AND id IN (
    SELECT DISTINCT user_id
    FROM process_grants
    WHERE role = 'authority'
      AND (expires_at IS NULL OR expires_at > now())
  );
