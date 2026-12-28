ALTER TABLE process_grants DROP CONSTRAINT process_grants_role_check;
ALTER TABLE process_grants ADD CONSTRAINT process_grants_role_check
 CHECK(role IN ('protocol','manager','process_staff','hr','hr_director','medical','authority','auditor'));

UPDATE process_types
SET workflow=jsonb_build_array(
 jsonb_build_object('label','Receção e registo pela Secretaria','role','protocol','department_id',NULL),
 jsonb_build_object('label','Parecer do Coordenador do Serviço','role','manager','department_id',NULL),
 jsonb_build_object('label','Tratamento técnico RH / Finanças e junção de documentos','role','process_staff','department_id',NULL),
 jsonb_build_object('label','Validação da Direção de Recursos Humanos','role','hr_director','department_id',NULL),
 jsonb_build_object('label','Autorização do Presidente ou responsável autorizado do Conselho','role','authority','department_id',NULL)
),version=version+1
WHERE key IN ('sick_notice','medical_certificate','absence','license','parental')
 AND version=1 AND validation_reference='';
