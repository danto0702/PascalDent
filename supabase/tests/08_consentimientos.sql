-- Prueba de consentimientos informados con firma: plantillas por clínica, inmutabilidad, hash calculado por la base, roles,
-- aislamiento entre clínicas, features, auditoría y políticas del bucket privado pascaldent-firmas.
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


insert into pascaldent.professionals (id, clinic_id, profile_id, nombre, registro_profesional)
values ('c7000000-0000-0000-0000-000000000001', 'c0c0c0c0-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000002', 'Dra. Karina', 'RM-1234');

-- ───────── Plantillas ─────────
select pg_temp.check('plantillas: cada clínica trae las 4 genéricas, con revisión legal pendiente',
  (select count(*) from pascaldent.consent_templates where clinic_id = 'c0c0c0c0-0000-0000-0000-00000000000c') = 4
  and (select array_agg(codigo order by codigo) from pascaldent.consent_templates where clinic_id = 'd0d0d0d0-0000-0000-0000-00000000000d') = array['endodoncia', 'exodoncia', 'general', 'ortodoncia']
  and (select bool_and(revision_legal_pendiente and version = 1) from pascaldent.consent_templates));
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select 'e0e0e0e0-0000-0000-0000-00000000000e', 'Clínica nueva', 'clinica-nueva', id, 'completo' from pascaldent.plans where code = 'pro';
select pg_temp.check('plantillas: una clínica nueva recibe sus 4 plantillas sola', (select count(*) from pascaldent.consent_templates where clinic_id = 'e0e0e0e0-0000-0000-0000-00000000000e') = 4);
select pg_temp.check('plantillas: el texto genérico lleva los datos a reemplazar',
  (select bool_and(cuerpo like '%{{paciente}}%' and cuerpo like '%{{documento}}%' and cuerpo like '%{{clinica}}%' and cuerpo like '%{{fecha}}%') from pascaldent.consent_templates));

set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000001');   -- dueño K
select pg_temp.check('plantillas: el dueño ve solo las de su clínica', (select count(*) from pascaldent.consent_templates) = 4);
update pascaldent.consent_templates set cuerpo = cuerpo || E'\nCláusula adicional de la clínica.' where codigo = 'general';
select pg_temp.check('plantillas: el dueño la edita, la versión sube a 2 y queda en auditoría',
  (select version from pascaldent.consent_templates where codigo = 'general') = 2
  and (select count(*) from pascaldent.audit_log where action = 'consentimiento.plantilla_editar') = 1);
select pg_temp.check('plantillas: no se borran ni cambian de código',
  pg_temp.err($q$delete from pascaldent.consent_templates$q$) = '42501'
  and pg_temp.err($q$update pascaldent.consent_templates set codigo = 'otro'$q$) = '42501');
select pg_temp.como('c1000000-0000-0000-0000-000000000002');   -- profesional
update pascaldent.consent_templates set titulo = 'Hackeado por el profesional';
select pg_temp.check('plantillas: el profesional las lee pero no las edita',
  (select count(*) from pascaldent.consent_templates) = 4 and (select count(*) from pascaldent.consent_templates where titulo like 'Hackeado%') = 0);
select pg_temp.como('d1000000-0000-0000-0000-000000000001');   -- dueño L
update pascaldent.consent_templates set titulo = 'Otra clínica edita';
select pg_temp.check('plantillas: otra clínica no ve ni edita las de K',
  (select count(*) from pascaldent.consent_templates where titulo = 'Otra clínica edita') = 4
  and (select count(*) from pascaldent.consent_templates) = 4);
reset role;
select pg_temp.check('plantillas: las de K quedaron intactas', (select count(*) from pascaldent.consent_templates where clinic_id = 'c0c0c0c0-0000-0000-0000-00000000000c' and titulo like 'Otra%') = 0);

-- ───────── Hash del documento (mismo vector que la prueba de vitest src/lib/historia/consentimiento.test.ts) ─────────
select pg_temp.check('hash: vector conocido (sin firma del profesional)',
  pascaldent.consent_hash('Yo, Ana Pérez, autorizo.', repeat('a', 64), null, 'Ana Pérez', '11111111', '2026-03-05T15:04:05.123Z'::timestamptz)
    = '4d69506766e50bf8afa6b7ec271ce8dc7167ee0052a6f21c899aa12c61952c5a'
  and pascaldent.consent_hash('Yo, Ana Pérez, autorizo.', repeat('a', 64), repeat('b', 64), 'Ana Pérez', '11111111', '2026-03-05T15:04:05.123Z'::timestamptz)
    = 'c4b734c21cce07112d6030d2c5eedfbb3274457178409f8987d075b9d0790c5f');

-- ───────── Firma ─────────
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000002');   -- profesional
select pascaldent.open_clinical_record('c2000000-0000-0000-0000-000000000001') as rec \gset
select id as tpl from pascaldent.consent_templates where codigo = 'exodoncia' \gset

select pg_temp.check('firma: se guarda el consentimiento con copia del texto, firmante, hashes y profesional',
  pg_temp.err(format($q$insert into pascaldent.patient_consents (id, clinic_id, patient_id, record_id, template_id, template_codigo, template_titulo, template_version,
      texto_snapshot, firmante_nombre, firmante_documento, firma_paciente_path, firma_paciente_sha256, documento_hash)
    values ('c8000000-0000-0000-0000-000000000001', 'c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', %L, %L, 'exodoncia', 'Exodoncia', 1,
      'Yo, Ana Pérez, autorizo la extracción.', 'Ana Pérez', '11111111', 'c0c0c0c0-0000-0000-0000-00000000000c/c2000000-0000-0000-0000-000000000001/c8000000-0000-0000-0000-000000000001-paciente.png', repeat('a', 64), 'falso')$q$, :'rec', :'tpl')) = 'ok');
select pg_temp.check('firma: el hash lo calcula la base (el valor enviado por el cliente se ignora) y fija la hora y el profesional',
  (select documento_hash from pascaldent.patient_consents) = pascaldent.consent_hash('Yo, Ana Pérez, autorizo la extracción.', repeat('a', 64), null, 'Ana Pérez', '11111111', (select firmado_en from pascaldent.patient_consents))
  and (select documento_hash from pascaldent.patient_consents) <> 'falso'
  and (select (profesional_nombre, profesional_registro, created_by) = ('Dra. Karina', 'RM-1234', 'c1000000-0000-0000-0000-000000000002'::uuid) from pascaldent.patient_consents)
  and (select firmado_en = date_trunc('milliseconds', firmado_en) from pascaldent.patient_consents));
select pg_temp.check('firma: la ruta de la firma debe empezar por la clínica',
  pg_temp.err(format($q$insert into pascaldent.patient_consents (clinic_id, patient_id, record_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firma_paciente_path, firma_paciente_sha256)
    values ('c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', %L, 'exodoncia', 'Exodoncia', 1, 'Yo autorizo la extracción.', 'Ana Pérez', '11111111', 'd0d0d0d0-0000-0000-0000-00000000000d/x.png', repeat('a', 64))$q$, :'rec')) = '23514');
select pg_temp.check('firma: un representante necesita el parentesco',
  pg_temp.err(format($q$insert into pascaldent.patient_consents (clinic_id, patient_id, record_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_tipo, firmante_nombre, firmante_documento, firma_paciente_path, firma_paciente_sha256)
    values ('c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', %L, 'exodoncia', 'Exodoncia', 1, 'Yo autorizo la extracción.', 'representante', 'Luis Pérez', '22222222', 'c0c0c0c0-0000-0000-0000-00000000000c/y.png', repeat('a', 64))$q$, :'rec')) = '23514');
select pg_temp.check('firma: la firma sha256 debe ser hexadecimal de 64',
  pg_temp.err(format($q$insert into pascaldent.patient_consents (clinic_id, patient_id, record_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firma_paciente_path, firma_paciente_sha256)
    values ('c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', %L, 'exodoncia', 'Exodoncia', 1, 'Yo autorizo la extracción.', 'Ana Pérez', '11111111', 'c0c0c0c0-0000-0000-0000-00000000000c/z.png', 'xyz')$q$, :'rec')) = '23514');
select pg_temp.check('firma: no se edita ni se borra', pg_temp.err($q$update pascaldent.patient_consents set firmante_nombre = 'Otro'$q$) = '42501'
  and pg_temp.err($q$delete from pascaldent.patient_consents$q$) = '42501' and pg_temp.err($q$update pascaldent.patient_consents set documento_hash = 'x'$q$) = '42501');
insert into pascaldent.consent_voids (clinic_id, patient_id, consent_id, motivo) values ('c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001', 'Firmó el paciente equivocado');
select pg_temp.check('firma: se anula con motivo y una sola vez, sin tocar el original',
  (select count(*) from pascaldent.consent_voids) = 1
  and pg_temp.err($q$insert into pascaldent.consent_voids (clinic_id, patient_id, consent_id, motivo) values ('c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001', 'Otra vez más')$q$) = '23505'
  and (select count(*) from pascaldent.patient_consents) = 1);
insert into pascaldent.clinical_addenda (clinic_id, patient_id, record_id, target_table, target_id, texto)
values ('c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', :'rec', 'patient_consents', 'c8000000-0000-0000-0000-000000000001', 'Aclaración sobre el consentimiento');
select pg_temp.check('nota aclaratoria: se puede ligar a un consentimiento', (select count(*) from pascaldent.clinical_addenda where target_table = 'patient_consents') = 1);
reset role;

select pg_temp.check('auditoría: el consentimiento y su anulación quedan en audit_log con la plantilla y el hash',
  (select count(*) from pascaldent.audit_log where action = 'historia.consentimiento' and new_data ->> 'plantilla' = 'exodoncia' and length(new_data ->> 'hash') = 64) = 1
  and (select count(*) from pascaldent.audit_log where action = 'historia.consentimiento_anular') = 1);

-- ───────── Roles, aislamiento y features ─────────
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000003');   -- asistente
select pg_temp.check('asistente: lee consentimientos y plantillas, no firma',
  (select count(*) from pascaldent.patient_consents) = 1 and (select count(*) from pascaldent.consent_templates) = 4
  and pg_temp.err(format($q$insert into pascaldent.patient_consents (clinic_id, patient_id, record_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firma_paciente_path, firma_paciente_sha256)
    values ('c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', %L, 'exodoncia', 'Exodoncia', 1, 'Yo autorizo la extracción.', 'Ana Pérez', '11111111', 'c0c0c0c0-0000-0000-0000-00000000000c/q.png', repeat('a', 64))$q$, :'rec')) = '42501');
select pg_temp.como('c1000000-0000-0000-0000-000000000004');   -- recepción
select pg_temp.check('recepción: no lee consentimientos ni anulaciones de otros; sí las plantillas activas (21_recepcion_consentimientos.sql)',
  (select count(*) from pascaldent.patient_consents) = 0 and (select count(*) from pascaldent.consent_voids) = 0 and (select count(*) from pascaldent.consent_templates) = 4);
select pg_temp.como('c1000000-0000-0000-0000-000000000005');
select pg_temp.check('caja: no lee consentimientos ni plantillas', (select count(*) from pascaldent.patient_consents) = 0 and (select count(*) from pascaldent.consent_templates) = 0);
select pg_temp.como('d1000000-0000-0000-0000-000000000001');   -- otra clínica
select pg_temp.check('aislamiento: otra clínica no ve consentimientos ni anulaciones', (select count(*) from pascaldent.patient_consents) = 0 and (select count(*) from pascaldent.consent_voids) = 0);
select pg_temp.check('aislamiento: otra clínica no firma sobre un paciente ajeno',
  pg_temp.err(format($q$insert into pascaldent.patient_consents (clinic_id, patient_id, record_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firma_paciente_path, firma_paciente_sha256)
    values ('d0d0d0d0-0000-0000-0000-00000000000d', 'c2000000-0000-0000-0000-000000000001', %L, 'exodoncia', 'Exodoncia', 1, 'Yo autorizo la extracción.', 'Ana Pérez', '11111111', 'd0d0d0d0-0000-0000-0000-00000000000d/q.png', repeat('a', 64))$q$, :'rec')) <> 'ok');
reset role;

-- ───────── Bucket privado pascaldent-firmas ─────────
-- (desde la migración 9, PascalSign: también application/pdf y tope de 3 MB; lo cubre 09_pascalsign.sql)
select pg_temp.check('bucket: existe, es privado, acepta PNG y PDF y con tope de tamaño',
  (select (public, allowed_mime_types, file_size_limit) = (false, array['image/png', 'application/pdf'], 3145728::bigint) from storage.buckets where id = 'pascaldent-firmas'));
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000002');   -- profesional K
select pg_temp.check('bucket: el profesional sube a la carpeta de su clínica',
  pg_temp.err($q$insert into storage.objects (bucket_id, name) values ('pascaldent-firmas', 'c0c0c0c0-0000-0000-0000-00000000000c/c2000000-0000-0000-0000-000000000001/a-paciente.png')$q$) = 'ok');
select pg_temp.check('bucket: no sube a la carpeta de otra clínica ni a otro bucket',
  pg_temp.err($q$insert into storage.objects (bucket_id, name) values ('pascaldent-firmas', 'd0d0d0d0-0000-0000-0000-00000000000d/x.png')$q$) = '42501'
  and (select count(*) from storage.objects) = 1);
select pg_temp.check('bucket: sin UPDATE ni DELETE (la firma es inmutable)',
  (select count(*) from (select 1) s where false) = 0
  and pg_temp.err($q$delete from storage.objects$q$) = 'ok' and (select count(*) from storage.objects) = 1
  and pg_temp.err($q$update storage.objects set name = 'c0c0c0c0-0000-0000-0000-00000000000c/otro.png'$q$) = 'ok' and (select count(*) from storage.objects where name like '%a-paciente.png') = 1);
select pg_temp.como('c1000000-0000-0000-0000-000000000003');   -- asistente: lee, no sube
select pg_temp.check('bucket: el asistente lee pero no sube',
  (select count(*) from storage.objects) = 1
  and pg_temp.err($q$insert into storage.objects (bucket_id, name) values ('pascaldent-firmas', 'c0c0c0c0-0000-0000-0000-00000000000c/b.png')$q$) = '42501');
select pg_temp.como('c1000000-0000-0000-0000-000000000004');   -- recepción
select pg_temp.check('bucket: recepción no ve las firmas', (select count(*) from storage.objects) = 0);
select pg_temp.como('d1000000-0000-0000-0000-000000000001');   -- otra clínica
select pg_temp.check('bucket: otra clínica no ve las firmas de K', (select count(*) from storage.objects) = 0);
reset role;

-- Feature consentimientos apagada: bloquea tablas y bucket.
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values ('c0c0c0c0-0000-0000-0000-00000000000c', 'consentimientos', false);
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000002');
select pg_temp.check('feature consentimientos apagada: ni tablas ni bucket',
  (select count(*) from pascaldent.patient_consents) = 0 and (select count(*) from pascaldent.consent_templates) = 0 and (select count(*) from storage.objects) = 0
  and pg_temp.err($q$insert into storage.objects (bucket_id, name) values ('pascaldent-firmas', 'c0c0c0c0-0000-0000-0000-00000000000c/c.png')$q$) = '42501');
reset role;

select pg_temp.check('RLS forzada en plantillas, consentimientos y anulaciones',
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'pascaldent' and c.relname in ('consent_templates', 'patient_consents', 'consent_voids') and c.relrowsecurity and c.relforcerowsecurity) = 3);

rollback;
