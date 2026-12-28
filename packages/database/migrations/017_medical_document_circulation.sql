UPDATE process_types
SET workflow=jsonb_build_array(
 jsonb_build_object('label','Receção e registo pela Secretaria','role','protocol','department_id',NULL),
 jsonb_build_object('label','Autorização do Presidente ou responsável autorizado do Conselho','role','authority','department_id',NULL),
 jsonb_build_object('label','Encaminhamento para o departamento e junção na pasta','role','process_staff','department_id',NULL)
),version=version+1
WHERE key IN ('sick_notice','medical_certificate')
 AND version=2 AND validation_reference='';
