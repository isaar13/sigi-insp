UPDATE process_types
SET validation_reference='Fluxo institucional de ausências e licenças aprovado pelo INSP — tramitação configurada na plataforma',
    version=version+1
WHERE key IN ('sick_notice','medical_certificate','absence','license','parental')
  AND (validation_reference IS NULL OR btrim(validation_reference)='');
