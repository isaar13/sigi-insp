ALTER TABLE process_grants DROP CONSTRAINT process_grants_role_check;
ALTER TABLE process_grants ADD CONSTRAINT process_grants_role_check
 CHECK(role IN ('protocol','manager','service_director','process_staff','hr','hr_director','medical','authority','auditor'));

UPDATE process_types
SET workflow=jsonb_build_array(
 jsonb_build_object('label','Autorização do Coordenador de Serviço','role','manager','department_id',NULL),
 jsonb_build_object('label','Autorização do Diretor de Serviço','role','service_director','department_id',NULL),
 jsonb_build_object('label','Validação dos Recursos Humanos','role','hr','department_id',NULL),
 jsonb_build_object('label','Autorização do Presidente','role','authority','department_id',NULL)
),version=version+1
WHERE key IN ('leave','leave_change')
 AND version=1
 AND validation_reference='';
