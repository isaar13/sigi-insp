UPDATE process_types
SET workflow=jsonb_build_array(
 jsonb_build_object('label','Receção e registo pela Secretaria','role','protocol','department_id',NULL),
 jsonb_build_object('label','Parecer do Coordenador do Serviço','role','manager','department_id',NULL),
 jsonb_build_object('label','Tratamento técnico RH / Finanças e junção de documentos','role','process_staff','department_id',NULL),
 jsonb_build_object('label','Validação da Direção de Recursos Humanos','role','hr_director','department_id',NULL),
 jsonb_build_object('label','Autorização do Presidente ou responsável autorizado do Conselho','role','authority','department_id',NULL)
),version=version+1
WHERE key IN ('sick_notice','medical_certificate','absence','license','parental')
 AND validation_reference=''
 AND workflow IN (
  '[{"label":"Receção e registo pela Secretaria","role":"protocol","department_id":null},{"label":"Parecer do Coordenador do Serviço","role":"manager","department_id":null},{"label":"Tratamento técnico RH / Finanças e junção de documentos","role":"process_staff","department_id":null},{"label":"Validação da Direção de Recursos Humanos","role":"hr_director","department_id":null},{"label":"Autorização do Presidente ou responsável autorizado do Conselho","role":"authority","department_id":null}]'::jsonb,
  '[{"label":"Receção e registo pela Secretaria","role":"protocol","department_id":null},{"label":"Autorização do Presidente ou responsável autorizado do Conselho","role":"authority","department_id":null},{"label":"Encaminhamento para o departamento e junção na pasta","role":"process_staff","department_id":null}]'::jsonb
 );
