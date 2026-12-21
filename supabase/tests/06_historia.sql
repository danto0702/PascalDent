-- Prueba de historia clínica y odontograma: inmutabilidad (ni el dueño de la tabla), roles (recepción no lee),
-- aislamiento entre clínicas, features, auditoría de lectura y escritura, versiones de anamnesis, estado del
-- odontograma a una fecha, anulación, notas aclaratorias y catálogo CUPS.
\set ON_ERROR_STOP on
begin;

create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FALLA: %', label; end if;
  raise notice 'OK: %', label;
end $$;

create function pg_temp.err(sql text) returns text language plpgsql as $$
declare v_hint text;
begin
  execute sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_hint = pg_exception_hint;
  return sqlstate || coalesce(':' || nullif(v_hint, ''), '');
end $$;

create function pg_temp.como(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid)::text, true);
end $$;

insert into auth.users (id, email) values
  ('c1000000-0000-0000-0000-000000000001', 'owner-k@test'),
  ('c1000000-0000-0000-0000-000000000002', 'prof-k@test'),
  ('c1000000-0000-0000-0000-000000000003', 'asist-k@test'),
  ('c1000000-0000-0000-0000-000000000004', 'recep-k@test'),
  ('c1000000-0000-0000-0000-000000000005', 'caja-k@test'),
  ('c1000000-0000-0000-0000-000000000006', 'plat@test'),
  ('d1000000-0000-0000-0000-000000000001', 'owner-l@test');
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select 'c0c0c0c0-0000-0000-0000-00000000000c', 'Clínica K', 'clinica-k', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select 'd0d0d0d0-0000-0000-0000-00000000000d', 'Clínica L', 'clinica-l', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select u.uid::uuid, u.clinic::uuid, r.id, u.nombre
from (values
  ('c1000000-0000-0000-0000-000000000001', 'c0c0c0c0-0000-0000-0000-00000000000c', 'owner', 'Dueño K'),
  ('c1000000-0000-0000-0000-000000000002', 'c0c0c0c0-0000-0000-0000-00000000000c', 'profesional', 'Dra. K'),
  ('c1000000-0000-0000-0000-000000000003', 'c0c0c0c0-0000-0000-0000-00000000000c', 'asistente', 'Asistente K'),
  ('c1000000-0000-0000-0000-000000000004', 'c0c0c0c0-0000-0000-0000-00000000000c', 'recepcion', 'Recepción K'),
  ('c1000000-0000-0000-0000-000000000005', 'c0c0c0c0-0000-0000-0000-00000000000c', 'caja', 'Caja K'),
  ('d1000000-0000-0000-0000-000000000001', 'd0d0d0d0-0000-0000-0000-00000000000d', 'owner', 'Dueño L')) as u(uid, clinic, rol, nombre)
join pascaldent.roles r on r.code = u.rol and r.clinic_id is null;
insert into pascaldent.profiles (user_id, is_platform_admin, full_name) values ('c1000000-0000-0000-0000-000000000006', true, 'Plataforma');

insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos, telefono_movil) values
  ('c2000000-0000-0000-0000-000000000001', 'c0c0c0c0-0000-0000-0000-00000000000c', 'CC', '11111111', 'Ana', 'Pérez', '3001112233'),
  ('d2000000-0000-0000-0000-000000000001', 'd0d0d0d0-0000-0000-0000-00000000000d', 'CC', '33333333', 'Eva', 'Otra', '3003334455');

-- ───────── Catálogo ─────────
select pg_temp.check('catálogo de condiciones: 18 condiciones estándar',
  (select count(*) from pascaldent.odontogram_conditions) = 18
  and (select count(*) from pascaldent.odontogram_conditions where code in ('caries', 'obt_amalgama', 'obt_resina', 'obt_ionomero', 'corona', 'endodoncia', 'ausente',
     'extraccion_indicada', 'sellante', 'fractura', 'protesis_fija', 'implante', 'diente_sano', 'erupcion', 'supernumerario', 'movilidad', 'restos_radiculares', 'retenedor')) = 18);
select pg_temp.check('CUPS: el catálogo se entrega vacío (sin códigos inventados)', (select count(*) from pascaldent.cups_catalog) = 0);

-- ───────── Profesional: abre la historia y escribe ─────────
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000002');

select pg_temp.check('profesional: can_write_history y can_read_history', pascaldent.can_write_history() and pascaldent.can_read_history());
select pascaldent.open_clinical_record('c2000000-0000-0000-0000-000000000001') as rec1 \gset
select pg_temp.check('profesional: abre la historia (una por paciente, idempotente)',
  pascaldent.open_clinical_record('c2000000-0000-0000-0000-000000000001') = :'rec1'::uuid);
select pg_temp.check('profesional: queda una sola historia', (select count(*) from pascaldent.clinical_records) = 1);

insert into pascaldent.anamnesis_versions (clinic_id, patient_id, record_id, version, motivo_consulta, antecedentes_medicos, alertas_medicas)
select clinic_id, patient_id, id, 99, 'Dolor en molar', '{"alergias":{"si":true,"detalle":"Penicilina"}}', 'Alergia: Penicilina' from pascaldent.clinical_records;
insert into pascaldent.anamnesis_versions (clinic_id, patient_id, record_id, motivo_consulta, alertas_medicas)
select clinic_id, patient_id, id, 'Control', null from pascaldent.clinical_records;
select pg_temp.check('anamnesis: la versión la numera la base (1, 2), no el cliente',
  (select array_agg(version order by version) from pascaldent.anamnesis_versions) = array[1, 2]
  and (select created_by from pascaldent.anamnesis_versions where version = 1) = 'c1000000-0000-0000-0000-000000000002');
select pg_temp.check('anamnesis: la última versión sin alertas limpia patients.alertas_medicas',
  (select alertas_medicas is null from pascaldent.patients where id = 'c2000000-0000-0000-0000-000000000001'));
select pg_temp.check('anamnesis: sin motivo de consulta se rechaza',
  pg_temp.err($q$insert into pascaldent.anamnesis_versions (clinic_id, patient_id, record_id, version, motivo_consulta)
    select clinic_id, patient_id, id, 1, '  ' from pascaldent.clinical_records$q$) = '23514');
select pg_temp.check('anamnesis: antecedentes que no son objeto se rechazan',
  pg_temp.err($q$insert into pascaldent.anamnesis_versions (clinic_id, patient_id, record_id, version, motivo_consulta, antecedentes_medicos)
    select clinic_id, patient_id, id, 1, 'x', '[1]' from pascaldent.clinical_records$q$) = '23514');
insert into pascaldent.anamnesis_versions (clinic_id, patient_id, record_id, motivo_consulta, alertas_medicas)
select clinic_id, patient_id, id, 'Revisión', 'Hipertensión; Alergia: Penicilina' from pascaldent.clinical_records;
select pg_temp.check('anamnesis: las alertas marcadas actualizan patients.alertas_medicas',
  (select alertas_medicas from pascaldent.patients where id = 'c2000000-0000-0000-0000-000000000001') = 'Hipertensión; Alergia: Penicilina');

-- Odontograma.
select pg_temp.check('odontograma: condición por superficie sin superficie se rechaza',
  pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo)
    select clinic_id, patient_id, id, 16, 'caries', 'diagnostico_inicial' from pascaldent.clinical_records$q$) = '23514');
select pg_temp.check('odontograma: condición de diente completo con superficie se rechaza',
  pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, superficie, condition_code, tipo)
    select clinic_id, patient_id, id, 16, 'O', 'ausente', 'diagnostico_inicial' from pascaldent.clinical_records$q$) = '23514');
select pg_temp.check('odontograma: diente fuera de FDI (19, 56, 90) se rechaza',
  pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo)
    select clinic_id, patient_id, id, 19, 'ausente', 'hallazgo' from pascaldent.clinical_records$q$) = '23514'
  and pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo)
    select clinic_id, patient_id, id, 56, 'ausente', 'hallazgo' from pascaldent.clinical_records$q$) = '23514');
select pg_temp.check('odontograma: temporal 55 y permanente 48 son válidos',
  pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo)
    select clinic_id, patient_id, id, 55, 'ausente', 'diagnostico_inicial' from pascaldent.clinical_records$q$) = 'ok'
  and pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo)
    select clinic_id, patient_id, id, 48, 'diente_sano', 'diagnostico_inicial' from pascaldent.clinical_records$q$) = 'ok');

-- Línea de tiempo con fechas controladas: se insertan y luego (como superusuario) no se editan; se prueba con created_at
-- real usando pg_sleep corto para que el orden por seq y por fecha sea determinista.
insert into pascaldent.odontogram_entries (id, clinic_id, patient_id, record_id, diente, superficie, condition_code, tipo)
select 'c3000000-0000-0000-0000-000000000001', clinic_id, patient_id, id, 16, 'O', 'caries', 'diagnostico_inicial' from pascaldent.clinical_records;
select pg_sleep(0.05);
select now() as t_dx \gset
select pg_sleep(0.05);
select clock_timestamp() as t_dx2 \gset
insert into pascaldent.odontogram_entries (id, clinic_id, patient_id, record_id, diente, superficie, condition_code, tipo)
select 'c3000000-0000-0000-0000-000000000002', clinic_id, patient_id, id, 16, 'O', 'obt_resina', 'tratamiento_realizado' from pascaldent.clinical_records;
select pg_temp.check('CUPS: con el catálogo vacío, «realizado» se permite sin código', true);

-- now() es el inicio de la transacción: dentro de ella todo comparte fecha. Para probar «a una fecha» se usa la columna
-- created_at del propio registro (los triggers la fijan con now()); la prueba de fechas distintas va más abajo con dos transacciones.
select pg_temp.check('odontograma actual: la resina realizada reemplaza a la caries en 16 O',
  (select condition_code from pascaldent.odontogram_state('c2000000-0000-0000-0000-000000000001') where diente = 16 and superficie = 'O') = 'obt_resina');
select pg_temp.check('odontograma inicial: solo el diagnóstico inicial (caries en 16 O, sin la resina)',
  (select condition_code from pascaldent.odontogram_state('c2000000-0000-0000-0000-000000000001', now(), true) where diente = 16 and superficie = 'O') = 'caries'
  and (select count(*) from pascaldent.odontogram_state('c2000000-0000-0000-0000-000000000001', now(), true)) = 3);
select pg_temp.check('odontograma: antes de existir nada, el estado está vacío',
  (select count(*) from pascaldent.odontogram_state('c2000000-0000-0000-0000-000000000001', now() - interval '1 day')) = 0);

-- Anulación.
select pg_temp.check('anular: sin motivo se rechaza',
  pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo, estado, anula_a)
    select clinic_id, patient_id, id, 16, 'caries', 'diagnostico_inicial', 'anulacion', 'c3000000-0000-0000-0000-000000000002' from pascaldent.clinical_records$q$) = '23514');
insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo, estado, anula_a, motivo)
select clinic_id, patient_id, id, 16, 'obt_resina', 'tratamiento_realizado', 'anulacion', 'c3000000-0000-0000-0000-000000000002', 'Registrada en el diente equivocado' from pascaldent.clinical_records;
select pg_temp.check('anular: la anulación copia diente, superficie y condición de la entrada anulada',
  (select (diente, superficie, condition_code) = (16, 'O', 'obt_resina') from pascaldent.odontogram_entries where estado = 'anulacion'));
select pg_temp.check('anular: tras anular la resina, el estado actual vuelve a la caries',
  (select condition_code from pascaldent.odontogram_state('c2000000-0000-0000-0000-000000000001') where diente = 16 and superficie = 'O') = 'caries');
select pg_temp.check('anular: no se puede anular dos veces la misma entrada',
  pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo, estado, anula_a, motivo)
    select clinic_id, patient_id, id, 16, 'obt_resina', 'tratamiento_realizado', 'anulacion', 'c3000000-0000-0000-0000-000000000002', 'Otra vez por error' from pascaldent.clinical_records$q$) = '23505');
select pg_temp.check('anular: no se puede anular una anulación',
  pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo, estado, anula_a, motivo)
    select clinic_id, patient_id, id, 16, 'obt_resina', 'tratamiento_realizado', 'anulacion', (select id from pascaldent.odontogram_entries where estado = 'anulacion'), 'Anulo la anulación' from pascaldent.clinical_records$q$) = '23514');
select pg_temp.check('anular: la entrada original sigue en la historia (nada se borra)',
  (select count(*) from pascaldent.odontogram_entries where id = 'c3000000-0000-0000-0000-000000000002') = 1);

-- Notas aclaratorias.
insert into pascaldent.clinical_addenda (clinic_id, patient_id, record_id, target_table, target_id, texto)
select clinic_id, patient_id, id, 'odontogram_entries', 'c3000000-0000-0000-0000-000000000001', 'La caries era del 26, no del 16.' from pascaldent.clinical_records;
insert into pascaldent.clinical_addenda (clinic_id, patient_id, record_id, target_table, target_id, texto)
select clinic_id, patient_id, id, 'anamnesis_versions', (select id from pascaldent.anamnesis_versions where version = 1), 'Se aclara la alergia: urticaria.' from pascaldent.clinical_records;
select pg_temp.check('notas: se ligan a entradas y a versiones, con autor', (select count(*) from pascaldent.clinical_addenda where created_by = 'c1000000-0000-0000-0000-000000000002') = 2);
select pg_temp.check('notas: un registro inexistente se rechaza',
  pg_temp.err($q$insert into pascaldent.clinical_addenda (clinic_id, patient_id, record_id, target_table, target_id, texto)
    select clinic_id, patient_id, id, 'odontogram_entries', gen_random_uuid(), 'No existe el objetivo' from pascaldent.clinical_records$q$) = '23503');

-- CUPS: reglas de la entrada (el catálogo lo carga la plataforma).
select pg_temp.check('CUPS: un profesional no puede escribir en el catálogo',
  pg_temp.err($q$insert into pascaldent.cups_catalog (codigo, descripcion, es_odontologico) values ('997102', 'Intruso', true)$q$) = '42501');

-- ───────── Inmutabilidad: UPDATE y DELETE bloqueados ─────────
select pg_temp.check('inmutable: UPDATE de anamnesis bloqueado', pg_temp.err($q$update pascaldent.anamnesis_versions set motivo_consulta = 'cambiado'$q$) in ('42501'));
select pg_temp.check('inmutable: DELETE de anamnesis bloqueado', pg_temp.err($q$delete from pascaldent.anamnesis_versions$q$) = '42501');
select pg_temp.check('inmutable: UPDATE del odontograma bloqueado', pg_temp.err($q$update pascaldent.odontogram_entries set diente = 17$q$) = '42501');
select pg_temp.check('inmutable: DELETE del odontograma bloqueado', pg_temp.err($q$delete from pascaldent.odontogram_entries$q$) = '42501');
select pg_temp.check('inmutable: UPDATE y DELETE de notas bloqueados',
  pg_temp.err($q$update pascaldent.clinical_addenda set texto = 'otro texto'$q$) = '42501' and pg_temp.err($q$delete from pascaldent.clinical_addenda$q$) = '42501');
select pg_temp.check('inmutable: UPDATE y DELETE de la historia bloqueados',
  pg_temp.err($q$update pascaldent.clinical_records set patient_id = patient_id$q$) = '42501' and pg_temp.err($q$delete from pascaldent.clinical_records$q$) = '42501');
select pg_temp.check('inmutable: TRUNCATE bloqueado', pg_temp.err($q$truncate pascaldent.odontogram_entries$q$) = '42501');

-- Auditoría de lectura.
select pascaldent.log_record_access('c2000000-0000-0000-0000-000000000001');
select pg_temp.check('log_record_access: paciente de otra clínica se rechaza', pg_temp.err($q$select pascaldent.log_record_access('d2000000-0000-0000-0000-000000000001')$q$) = '42501');

-- ───────── Ni siquiera el dueño de la tabla ni el superusuario ─────────
reset role;
select pg_temp.check('inmutable: ni el superusuario (dueño de la tabla) puede UPDATE', pg_temp.err($q$update pascaldent.anamnesis_versions set motivo_consulta = 'x'$q$) = '42501');
select pg_temp.check('inmutable: ni el superusuario puede DELETE', pg_temp.err($q$delete from pascaldent.odontogram_entries$q$) = '42501');
select pg_temp.check('inmutable: ni el superusuario puede UPDATE/DELETE notas o historias',
  pg_temp.err($q$update pascaldent.clinical_addenda set texto = 'xxxxxx'$q$) = '42501' and pg_temp.err($q$delete from pascaldent.clinical_records$q$) = '42501');
select pg_temp.check('inmutable: ni el superusuario puede TRUNCATE', pg_temp.err($q$truncate pascaldent.anamnesis_versions$q$) = '42501');
select pg_temp.check('sin permisos UPDATE/DELETE concedidos a authenticated',
  not exists (select 1 from information_schema.role_table_grants where grantee = 'authenticated' and table_schema = 'pascaldent'
    and table_name in ('clinical_records', 'anamnesis_versions', 'odontogram_entries', 'clinical_addenda') and privilege_type in ('UPDATE', 'DELETE', 'TRUNCATE')));

-- ───────── Auditoría de escritura y lectura ─────────
select pg_temp.check('auditoría de escritura: historia, anamnesis, odontograma y notas',
  (select count(*) from pascaldent.audit_log where action = 'historia.crear') = 1
  and (select count(*) from pascaldent.audit_log where action = 'historia.anamnesis') = 3
  and (select count(*) from pascaldent.audit_log where action = 'historia.odontograma') >= 5
  and (select count(*) from pascaldent.audit_log where action = 'historia.nota') = 2
  and (select bool_and(user_id = 'c1000000-0000-0000-0000-000000000002' and clinic_id = 'c0c0c0c0-0000-0000-0000-00000000000c')
       from pascaldent.audit_log where action like 'historia.%'));
select pg_temp.check('auditoría de lectura: queda quién abrió la historia de quién',
  (select count(*) from pascaldent.audit_log where action = 'historia.lectura' and user_id = 'c1000000-0000-0000-0000-000000000002'
     and record_id = 'c2000000-0000-0000-0000-000000000001') = 1);
select pg_temp.check('auditoría: no copia el contenido clínico (solo identificadores)',
  not exists (select 1 from pascaldent.audit_log where action like 'historia.%' and new_data::text ilike '%penicilina%'));

-- ───────── Asistente: lee, no escribe ─────────
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000003');
select pg_temp.check('asistente: lee la historia', (select count(*) from pascaldent.anamnesis_versions) = 3 and (select count(*) from pascaldent.odontogram_entries) >= 5);
select pg_temp.check('asistente: no escribe anamnesis ni odontograma ni notas',
  pg_temp.err($q$insert into pascaldent.anamnesis_versions (clinic_id, patient_id, record_id, motivo_consulta)
    select clinic_id, patient_id, id, 'x' from pascaldent.clinical_records$q$) = '42501'
  and pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo)
    select clinic_id, patient_id, id, 17, 'ausente', 'hallazgo' from pascaldent.clinical_records$q$) = '42501'
  and pg_temp.err($q$insert into pascaldent.clinical_addenda (clinic_id, patient_id, record_id, target_table, target_id, texto)
    select clinic_id, patient_id, id, 'clinical_records', id, 'nota de asistente' from pascaldent.clinical_records$q$) = '42501');
select pg_temp.check('asistente: puede registrar la lectura', pg_temp.err($q$select pascaldent.log_record_access('c2000000-0000-0000-0000-000000000001')$q$) = 'ok');

-- ───────── Recepción y caja: NO leen la historia ─────────
select pg_temp.como('c1000000-0000-0000-0000-000000000004');
select pg_temp.check('recepción: no lee historias, anamnesis, odontograma ni notas',
  (select count(*) from pascaldent.clinical_records) = 0 and (select count(*) from pascaldent.anamnesis_versions) = 0
  and (select count(*) from pascaldent.odontogram_entries) = 0 and (select count(*) from pascaldent.clinical_addenda) = 0);
select pg_temp.check('recepción: sí ve las alertas médicas en la ficha',
  (select alertas_medicas from pascaldent.patients where id = 'c2000000-0000-0000-0000-000000000001') = 'Hipertensión; Alergia: Penicilina');
select pg_temp.check('recepción: no escribe en la historia',
  pg_temp.err($q$select pascaldent.open_clinical_record('c2000000-0000-0000-0000-000000000001')$q$) in ('42501', 'ok')
  and pg_temp.err($q$insert into pascaldent.anamnesis_versions (clinic_id, patient_id, record_id, motivo_consulta)
    select 'c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', gen_random_uuid(), 'x'$q$) = '42501');
select pg_temp.check('recepción: no puede registrar lectura de historias', pg_temp.err($q$select pascaldent.log_record_access('c2000000-0000-0000-0000-000000000001')$q$) = '42501');
select pg_temp.check('recepción: no ve el catálogo del odontograma', (select count(*) from pascaldent.odontogram_conditions) = 0);
select pg_temp.como('c1000000-0000-0000-0000-000000000005');
select pg_temp.check('caja: no lee la historia', (select count(*) from pascaldent.clinical_records) = 0 and (select count(*) from pascaldent.anamnesis_versions) = 0);

-- ───────── Aislamiento entre clínicas ─────────
select pg_temp.como('d1000000-0000-0000-0000-000000000001');
select pg_temp.check('L (dueño): no ve nada de la historia de K',
  (select count(*) from pascaldent.clinical_records) = 0 and (select count(*) from pascaldent.anamnesis_versions) = 0
  and (select count(*) from pascaldent.odontogram_entries) = 0 and (select count(*) from pascaldent.clinical_addenda) = 0);
select pg_temp.check('L: no puede escribir en la historia de K',
  pg_temp.err($q$insert into pascaldent.anamnesis_versions (clinic_id, patient_id, record_id, motivo_consulta)
    select clinic_id, patient_id, id, 'intruso' from pascaldent.clinical_records$q$) = 'ok'  -- no hay filas que ver: inserta 0
  and (select count(*) from pascaldent.anamnesis_versions) = 0);
select pg_temp.check('L: no abre la historia de un paciente de K',
  pg_temp.err($q$select pascaldent.open_clinical_record('c2000000-0000-0000-0000-000000000001')$q$) in ('42501', '23503'));
select pg_temp.check('L: no puede forjar una anamnesis con la clínica K',
  pg_temp.err($q$insert into pascaldent.anamnesis_versions (clinic_id, patient_id, record_id, motivo_consulta)
    select 'c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', (select id from pascaldent.clinical_records limit 1), 'x'$q$) = '42501');
select pg_temp.check('L: el estado del odontograma de un paciente de K está vacío',
  (select count(*) from pascaldent.odontogram_state('c2000000-0000-0000-0000-000000000001')) = 0);
select pg_temp.check('L: el dueño de L abre la historia de su propio paciente',
  pg_temp.err($q$select pascaldent.open_clinical_record('d2000000-0000-0000-0000-000000000001')$q$) = 'ok');

-- ───────── Features apagadas ─────────
reset role;
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values ('c0c0c0c0-0000-0000-0000-00000000000c', 'odontograma', false);
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000002');
select pg_temp.check('odontograma apagado: no lee ni escribe el odontograma, pero la anamnesis sigue',
  (select count(*) from pascaldent.odontogram_entries) = 0
  and (select count(*) from pascaldent.anamnesis_versions) = 3
  and pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo)
    select clinic_id, patient_id, id, 17, 'ausente', 'hallazgo' from pascaldent.clinical_records$q$) = '42501'
  and (select count(*) from pascaldent.odontogram_conditions) = 0);
reset role;
update pascaldent.clinic_features set enabled = true where clinic_id = 'c0c0c0c0-0000-0000-0000-00000000000c' and feature_code = 'odontograma';
update pascaldent.clinic_features set enabled = false where clinic_id = 'c0c0c0c0-0000-0000-0000-00000000000c' and feature_code = 'odontograma';
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values ('c0c0c0c0-0000-0000-0000-00000000000c', 'historia_clinica', false);
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000001');
select pg_temp.check('historia_clinica apagada: ni el dueño lee ni escribe',
  (select count(*) from pascaldent.clinical_records) = 0 and (select count(*) from pascaldent.anamnesis_versions) = 0
  and pg_temp.err($q$insert into pascaldent.anamnesis_versions (clinic_id, patient_id, record_id, motivo_consulta)
    select 'c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', gen_random_uuid(), 'x'$q$) = '42501'
  and pg_temp.err($q$select pascaldent.log_record_access('c2000000-0000-0000-0000-000000000001')$q$) = '42501');
reset role;
delete from pascaldent.clinic_features where clinic_id = 'c0c0c0c0-0000-0000-0000-00000000000c' and feature_code in ('historia_clinica', 'odontograma');
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000001');
select pg_temp.check('el dueño sí lee y escribe con las features encendidas', (select count(*) from pascaldent.anamnesis_versions) = 3
  and pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo)
    select clinic_id, patient_id, id, 17, 'ausente', 'hallazgo' from pascaldent.clinical_records$q$) = 'ok');

-- ───────── CUPS: versiones, publicación y uso ─────────
-- Datos ficticios de formato (6 caracteres); no son códigos CUPS oficiales.
reset role;
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000006');
insert into pascaldent.cups_versions (id, resolucion, vigencia_desde) values ('c6000000-0000-0000-0000-000000000001', 'Res. de prueba 1', '2025-01-01');
insert into pascaldent.cups_version_items (version_id, codigo, descripcion, capitulo, es_odontologico) values
  ('c6000000-0000-0000-0000-000000000001', 'TST001', 'Obturación con resina de una superficie (prueba)', 'Odontología', true),
  ('c6000000-0000-0000-0000-000000000001', 'TST002', 'Detartraje supragingival (prueba)', 'Odontología', true),
  ('c6000000-0000-0000-0000-000000000001', 'TST003', 'Consulta de cardiología (prueba)', 'Medicina', false);
select pg_temp.check('CUPS: un borrador no cambia el catálogo (sigue vacío y sin versión vigente)',
  (select count(*) from pascaldent.cups_catalog) = 0 and (select count(*) from pascaldent.cups_versions where estado = 'vigente') = 0);
select pg_temp.check('CUPS: el diff de un primer borrador lista 3 nuevos',
  (select count(*) from pascaldent.cups_version_diff('c6000000-0000-0000-0000-000000000001') where cambio = 'nuevo') = 3);
select pg_temp.check('CUPS: formato inválido de código se rechaza',
  pg_temp.err($q$insert into pascaldent.cups_version_items (version_id, codigo, descripcion) values ('c6000000-0000-0000-0000-000000000001', '12', 'corto')$q$) = '23514');
select pg_temp.check('CUPS: el super administrador publica (transaccional) y devuelve el resumen',
  (select pascaldent.publish_cups_version('c6000000-0000-0000-0000-000000000001') ->> 'nuevos') = '3');
select pg_temp.check('CUPS: tras publicar, hay 3 códigos activos ligados a la versión vigente',
  (select count(*) from pascaldent.cups_catalog where activo and version_id = 'c6000000-0000-0000-0000-000000000001') = 3
  and (select estado from pascaldent.cups_versions where id = 'c6000000-0000-0000-0000-000000000001') = 'vigente'
  and (select cantidad from pascaldent.cups_versions where id = 'c6000000-0000-0000-0000-000000000001') = 3);
select pg_temp.check('CUPS: no se publica dos veces la misma versión',
  pg_temp.err($q$select pascaldent.publish_cups_version('c6000000-0000-0000-0000-000000000001')$q$) = '23514');
select pg_temp.check('CUPS: la publicación queda en auditoría',
  (select count(*) from pascaldent.audit_log where action = 'cups.publicar' and user_id = 'c1000000-0000-0000-0000-000000000006') = 1);

select pg_temp.como('c1000000-0000-0000-0000-000000000002');
select pg_temp.check('CUPS: un profesional no puede publicar ni escribir el catálogo ni las versiones',
  pg_temp.err($q$select pascaldent.publish_cups_version('c6000000-0000-0000-0000-000000000001')$q$) = '42501'
  and pg_temp.err($q$insert into pascaldent.cups_versions (resolucion, vigencia_desde) values ('Intrusa', '2026-01-01')$q$) = '42501'
  and pg_temp.err($q$insert into pascaldent.cups_catalog (codigo, descripcion) values ('TST999', 'Intruso')$q$) = '42501');
select pg_temp.check('CUPS: las clínicas leen el catálogo y la versión vigente, no los borradores',
  (select count(*) from pascaldent.cups_catalog) = 3 and (select count(*) from pascaldent.cups_versions) = 1 and (select count(*) from pascaldent.cups_version_items) = 0);

select pg_temp.check('CUPS: «realizado» sin código se rechaza cuando el catálogo tiene datos',
  pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, superficie, condition_code, tipo)
    select clinic_id, patient_id, id, 26, 'O', 'obt_resina', 'tratamiento_realizado' from pascaldent.clinical_records$q$) = '23514:cups_requerido');
select pg_temp.check('CUPS: «plan» sin código se permite (opcional)',
  pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, superficie, condition_code, tipo)
    select clinic_id, patient_id, id, 26, 'O', 'obt_resina', 'plan' from pascaldent.clinical_records$q$) = 'ok');
select pg_temp.check('CUPS: «realizado» con código se guarda',
  pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, superficie, condition_code, tipo, cups_codigo)
    select clinic_id, patient_id, id, 26, 'O', 'obt_resina', 'tratamiento_realizado', 'TST001' from pascaldent.clinical_records$q$) = 'ok');
select pg_temp.check('CUPS: la entrada guarda el código y la versión vigente usada (la fija la base)',
  (select cups_version_id from pascaldent.odontogram_entries where cups_codigo = 'TST001' and estado = 'activo') = 'c6000000-0000-0000-0000-000000000001');
select pg_temp.check('CUPS: un código inexistente (o inactivo) se rechaza',
  pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, superficie, condition_code, tipo, cups_codigo)
    select clinic_id, patient_id, id, 27, 'O', 'obt_resina', 'plan', 'ZZZ999' from pascaldent.clinical_records$q$) = '23514:cups_inactivo');
select pg_temp.check('CUPS: no se permite en hallazgos o diagnósticos',
  pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, superficie, condition_code, tipo, cups_codigo)
    select clinic_id, patient_id, id, 27, 'O', 'caries', 'hallazgo', 'TST001' from pascaldent.clinical_records$q$) = '23514');
select pg_temp.check('CUPS: el estado trae el código',
  (select cups_codigo from pascaldent.odontogram_state('c2000000-0000-0000-0000-000000000001') where diente = 26 and superficie = 'O') = 'TST001');
select pg_temp.check('CUPS: anular una entrada con CUPS conserva código y versión',
  pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo, estado, anula_a, motivo)
    select e.clinic_id, e.patient_id, e.record_id, 26, 'obt_resina', 'tratamiento_realizado', 'anulacion', e.id, 'Código equivocado'
    from pascaldent.odontogram_entries e where e.cups_codigo = 'TST001'$q$) = 'ok');
select pg_temp.check('CUPS: la anulación copió código y versión',
  (select (cups_codigo, cups_version_id) = ('TST001', 'c6000000-0000-0000-0000-000000000001') from pascaldent.odontogram_entries where estado = 'anulacion' and diente = 26));
select pg_temp.check('CUPS: búsqueda por código (prefijo)', (select array_agg(codigo) from pascaldent.search_cups('tst00')) = array['TST001', 'TST002']);
select pg_temp.check('CUPS: búsqueda por texto sin tildes ni mayúsculas, solo odontológicos',
  (select array_agg(codigo) from pascaldent.search_cups('obturacion RESINA')) = array['TST001']
  and (select count(*) from pascaldent.search_cups('cardiologia')) = 0
  and (select count(*) from pascaldent.search_cups('cardiologia', false)) = 1);
select pg_temp.check('CUPS: los más usados por la clínica van primero',
  (select codigo from pascaldent.search_cups(null) limit 1) = 'TST001');

-- Segunda resolución: TST001 cambia de descripción, TST002 desaparece, TST004 es nuevo.
select pg_temp.como('c1000000-0000-0000-0000-000000000006');
insert into pascaldent.cups_versions (id, resolucion, vigencia_desde) values ('c6000000-0000-0000-0000-000000000002', 'Res. de prueba 2', '2026-06-01');
insert into pascaldent.cups_version_items (version_id, codigo, descripcion, es_odontologico) values
  ('c6000000-0000-0000-0000-000000000002', 'TST001', 'Obturación en resina, una superficie (prueba)', true),
  ('c6000000-0000-0000-0000-000000000002', 'TST003', 'Consulta de cardiología (prueba)', false),
  ('c6000000-0000-0000-0000-000000000002', 'TST004', 'Profilaxis dental (prueba)', true);
select pg_temp.check('CUPS: el diff contra la vigente muestra nuevos, eliminados y cambiados',
  (select array_agg(cambio || ':' || codigo order by cambio, codigo) from pascaldent.cups_version_diff('c6000000-0000-0000-0000-000000000002'))
  = array['cambiado:TST001', 'eliminado:TST002', 'nuevo:TST004']);
select pascaldent.publish_cups_version('c6000000-0000-0000-0000-000000000002') as r2 \gset
select pg_temp.check('CUPS: publicar la segunda cuenta 1 nuevo, 1 cambiado y 1 de baja',
  (:'r2'::jsonb ->> 'nuevos') = '1' and (:'r2'::jsonb ->> 'cambiados') = '1' and (:'r2'::jsonb ->> 'dados_de_baja') = '1');
select pg_temp.check('CUPS: solo una versión vigente; la anterior queda reemplazada',
  (select count(*) from pascaldent.cups_versions where estado = 'vigente') = 1
  and (select estado from pascaldent.cups_versions where id = 'c6000000-0000-0000-0000-000000000001') = 'reemplazada');
select pg_temp.check('CUPS: el código que ya no está NO se borra: queda inactivo con vigencia_hasta',
  (select (activo, vigencia_hasta) = (false, '2026-06-01'::date) from pascaldent.cups_catalog where codigo = 'TST002'));
select pg_temp.check('CUPS: el código cambiado toma la descripción nueva y la versión nueva',
  (select (descripcion, version_id) = ('Obturación en resina, una superficie (prueba)', 'c6000000-0000-0000-0000-000000000002'::uuid) from pascaldent.cups_catalog where codigo = 'TST001'));
select pg_temp.check('CUPS: el buscador solo ofrece activos de la versión vigente',
  (select array_agg(codigo order by codigo) from pascaldent.search_cups(null)) = array['TST001', 'TST004']);

select pg_temp.como('c1000000-0000-0000-0000-000000000002');
select pg_temp.check('CUPS: un código dado de baja no se puede usar en entradas nuevas',
  pg_temp.err($q$insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, superficie, condition_code, tipo, cups_codigo)
    select clinic_id, patient_id, id, 27, 'O', 'obt_resina', 'plan', 'TST002' from pascaldent.clinical_records$q$) = '23514:cups_inactivo');
select pg_temp.check('CUPS: lo registrado con la versión anterior sigue ahí con su código y su versión',
  (select count(*) from pascaldent.odontogram_entries where cups_codigo = 'TST001' and cups_version_id = 'c6000000-0000-0000-0000-000000000001') = 2);
select pg_temp.como('d1000000-0000-0000-0000-000000000001');
select pg_temp.check('CUPS: el dueño de una clínica no escribe el catálogo',
  pg_temp.err($q$update pascaldent.cups_catalog set descripcion = 'hack'$q$) = 'ok' and (select count(*) from pascaldent.cups_catalog where descripcion = 'hack') = 0);

-- ───────── Estado del odontograma a una fecha (fechas distintas) ─────────
-- Los triggers fijan created_at = now(); para tener una línea de tiempo se desactivan solo al sembrar (replica) como superusuario.
reset role;
insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos)
values ('c2000000-0000-0000-0000-000000000009', 'c0c0c0c0-0000-0000-0000-00000000000c', 'CC', '99999999', 'Tiempo', 'Prueba');
set local session_replication_role = replica;
insert into pascaldent.clinical_records (id, clinic_id, patient_id) values ('c4000000-0000-0000-0000-000000000009', 'c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000009');
insert into pascaldent.odontogram_entries (id, clinic_id, patient_id, record_id, diente, superficie, condition_code, tipo, estado, anula_a, motivo, created_at) values
  ('c5000000-0000-0000-0000-000000000001', 'c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000009', 'c4000000-0000-0000-0000-000000000009', 11, 'M', 'caries', 'diagnostico_inicial', 'activo', null, null, '2026-01-10 10:00-05'),
  ('c5000000-0000-0000-0000-000000000002', 'c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000009', 'c4000000-0000-0000-0000-000000000009', 11, 'M', 'obt_resina', 'tratamiento_realizado', 'activo', null, null, '2026-02-10 10:00-05'),
  ('c5000000-0000-0000-0000-000000000003', 'c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000009', 'c4000000-0000-0000-0000-000000000009', 11, 'M', 'obt_resina', 'tratamiento_realizado', 'anulacion', 'c5000000-0000-0000-0000-000000000002', 'Error de digitación', '2026-03-10 10:00-05');
set local session_replication_role = origin;
select pg_temp.check('a una fecha: 15 de enero → caries (diagnóstico inicial)',
  (select condition_code from pascaldent.odontogram_state('c2000000-0000-0000-0000-000000000009', '2026-01-15 00:00-05')) = 'caries');
select pg_temp.check('a una fecha: 15 de febrero → resina realizada',
  (select condition_code from pascaldent.odontogram_state('c2000000-0000-0000-0000-000000000009', '2026-02-15 00:00-05')) = 'obt_resina');
select pg_temp.check('a una fecha: 15 de marzo (tras la anulación) → vuelve la caries',
  (select condition_code from pascaldent.odontogram_state('c2000000-0000-0000-0000-000000000009', '2026-03-15 00:00-05')) = 'caries');
select pg_temp.check('a una fecha: antes del 10 de enero no hay nada',
  (select count(*) from pascaldent.odontogram_state('c2000000-0000-0000-0000-000000000009', '2026-01-09 00:00-05')) = 0);
select pg_temp.check('a una fecha: el odontograma inicial no cambia con el tiempo',
  (select count(*) from pascaldent.odontogram_state('c2000000-0000-0000-0000-000000000009', now(), true)) = 1
  and (select condition_code from pascaldent.odontogram_state('c2000000-0000-0000-0000-000000000009', now(), true)) = 'caries');
select pg_temp.check('a una fecha: la anulación aún no existía el 15 de febrero (la resina seguía vigente)',
  (select entry_id from pascaldent.odontogram_state('c2000000-0000-0000-0000-000000000009', '2026-02-15 00:00-05')) = 'c5000000-0000-0000-0000-000000000002');

-- ───────── Todas las tablas nuevas con RLS forzada ─────────
reset role;
select pg_temp.check('RLS forzada en las tablas de historia y catálogos',
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'pascaldent' and c.relname in ('clinical_records', 'anamnesis_versions', 'odontogram_entries', 'clinical_addenda', 'odontogram_conditions', 'cups_catalog', 'cups_versions', 'cups_version_items')
     and c.relrowsecurity and c.relforcerowsecurity) = 8);

rollback;
