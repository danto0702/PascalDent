-- Recepción hace firmar consentimientos sin ver la historia: permisos mínimos, profesional obligatorio, archivos propios,
-- solo consulta, apagados y aislamiento.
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


-- Lo que ya existía, hecho por la profesional.
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000002');
select pascaldent.open_clinical_record('c2000000-0000-0000-0000-000000000001') as rec \gset
insert into pascaldent.patient_consents (id, clinic_id, patient_id, record_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firma_paciente_path, firma_paciente_sha256)
values ('c8000000-0000-0000-0000-000000000001', 'c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', :'rec', 'exodoncia', 'Exodoncia', 1, 'Yo, Ana Pérez, autorizo la extracción.', 'Ana Pérez', '11111111', 'c0c0c0c0-0000-0000-0000-00000000000c/a.png', repeat('a', 64));
insert into storage.objects (bucket_id, name, owner_id) values ('pascaldent-firmas', 'c0c0c0c0-0000-0000-0000-00000000000c/a.png', 'c1000000-0000-0000-0000-000000000002');
reset role;
insert into pascaldent.professionals (id, clinic_id, nombre, activo) values
  ('c7000000-0000-0000-0000-000000000002', 'c0c0c0c0-0000-0000-0000-00000000000c', 'Dr. Retirado', false),
  ('d7000000-0000-0000-0000-000000000001', 'd0d0d0d0-0000-0000-0000-00000000000d', 'Dr. Ajeno', true);
select id as tpl from pascaldent.consent_templates where codigo = 'general' and clinic_id = 'c0c0c0c0-0000-0000-0000-00000000000c' \gset

create function pg_temp.firmar(p_rec text, p_tpl text, p_prof text, p_origen text default 'pascalsign_presencial', p_id uuid default gen_random_uuid(), p_firma_prof text default null) returns text language sql as $$
  select pg_temp.err(format($q$insert into pascaldent.patient_consents (id, clinic_id, patient_id, record_id, template_id, template_codigo, template_titulo, template_version, texto_snapshot,
      firmante_nombre, firmante_documento, firma_paciente_path, firma_paciente_sha256, firma_origen, pdf_path, pdf_sha256, professional_id, profesional_nombre, firma_profesional_path, firma_profesional_sha256)
    values (%L, 'c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', %L, %L, 'general', 'General', 1, 'Yo, Ana Pérez, autorizo el tratamiento.',
      'Ana Pérez', '11111111', 'c0c0c0c0-0000-0000-0000-00000000000c/r.png', repeat('b', 64), %L, 'c0c0c0c0-0000-0000-0000-00000000000c/r.pdf', repeat('c', 64), %L, 'Nombre inventado', %L, %L)$q$,
    p_id, p_rec, p_tpl, p_origen, p_prof, p_firma_prof, case when p_firma_prof is null then null else repeat('d', 64) end))
$$;

set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000004');   -- recepción
select pg_temp.check('recepción: puede hacer firmar, pero no lee la historia ni lo que firmaron otros',
  pascaldent.can_reception_sign() and not pascaldent.can_read_history() and not pascaldent.can_write_history()
  and (select count(*) from pascaldent.clinical_records) = 0 and (select count(*) from pascaldent.patient_consents) = 0
  and (select count(*) from pascaldent.consent_templates) = 4 and (select count(*) from storage.objects) = 0);
select pg_temp.check('recepción: obtiene la carpeta del paciente sin poder leerla', pascaldent.open_record_for_consent('c2000000-0000-0000-0000-000000000001') = :'rec'::uuid
  and (select count(*) from pascaldent.clinical_records) = 0);
select pg_temp.check('recepción: no abre carpetas de pacientes de otra clínica', pg_temp.err($q$select pascaldent.open_record_for_consent('d2000000-0000-0000-0000-000000000001')$q$) = '42501');
select pg_temp.check('recepción: necesita un profesional activo de su clínica',
  pg_temp.firmar(:'rec', :'tpl', null) = '23514:profesional_requerido'
  and pg_temp.firmar(:'rec', :'tpl', 'c7000000-0000-0000-0000-000000000002') = '23514:profesional_requerido'
  and pg_temp.firmar(:'rec', :'tpl', 'd7000000-0000-0000-0000-000000000001') = '23514:profesional_requerido');
select pg_temp.check('recepción: necesita una plantilla real y firma presencial; no pone la firma del profesional',
  pg_temp.firmar(:'rec', null, 'c7000000-0000-0000-0000-000000000001') = '23503'
  and pg_temp.firmar(:'rec', :'tpl', 'c7000000-0000-0000-0000-000000000001', 'lienzo') = '42501'
  and pg_temp.firmar(:'rec', :'tpl', 'c7000000-0000-0000-0000-000000000001', 'pascalsign_presencial', gen_random_uuid(), 'c0c0c0c0-0000-0000-0000-00000000000c/p.png') = '42501');
select pg_temp.check('recepción: hace firmar', pg_temp.firmar(:'rec', :'tpl', 'c7000000-0000-0000-0000-000000000001', 'pascalsign_presencial', 'c8000000-0000-0000-0000-000000000002') = 'ok');
select pg_temp.check('recepción: ve solo el suyo, con el nombre real del profesional y su propia autoría',
  (select count(*) from pascaldent.patient_consents) = 1
  and (select (profesional_nombre, profesional_registro, created_by) = ('Dra. Karina', 'RM-1234', 'c1000000-0000-0000-0000-000000000004'::uuid) from pascaldent.patient_consents));
select pg_temp.check('recepción: no anula, no anota, no edita plantillas ni envía a distancia',
  pg_temp.err($q$insert into pascaldent.consent_voids (clinic_id, patient_id, consent_id, motivo) values ('c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000002', 'Me equivoqué')$q$) = '42501'
  and pg_temp.err(format($q$insert into pascaldent.clinical_addenda (clinic_id, patient_id, record_id, target_table, target_id, texto) values ('c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', %L, 'patient_consents', 'c8000000-0000-0000-0000-000000000002', 'Nota de recepción')$q$, :'rec')) = '42501');
update pascaldent.consent_templates set titulo = 'Cambio de recepción';
select pg_temp.check('recepción: las plantillas siguen iguales', (select count(*) from pascaldent.consent_templates where titulo = 'Cambio de recepción') = 0);
select pg_temp.check('archivos: sube a su clínica y no a otra',
  pg_temp.err($q$insert into storage.objects (bucket_id, name, owner_id) values ('pascaldent-firmas', 'c0c0c0c0-0000-0000-0000-00000000000c/r.pdf', 'c1000000-0000-0000-0000-000000000004')$q$) = 'ok'
  and pg_temp.err($q$insert into storage.objects (bucket_id, name, owner_id) values ('pascaldent-firmas', 'd0d0d0d0-0000-0000-0000-00000000000d/r.pdf', 'c1000000-0000-0000-0000-000000000004')$q$) = '42501');
select pg_temp.check('archivos: ve solo los suyos', (select array_agg(name) from storage.objects) = array['c0c0c0c0-0000-0000-0000-00000000000c/r.pdf']);
select pg_temp.check('auditoría: puede registrar que abrió el suyo, no el ajeno',
  pg_temp.err($q$select pascaldent.log_consent_access('c8000000-0000-0000-0000-000000000002')$q$) = 'ok'
  and pg_temp.err($q$select pascaldent.log_consent_access('c8000000-0000-0000-0000-000000000001')$q$) = '42501');

select pg_temp.como('c1000000-0000-0000-0000-000000000005');   -- caja
select pg_temp.check('caja: no tiene este permiso', not pascaldent.can_reception_sign() and (select count(*) from pascaldent.consent_templates) = 0);
select pg_temp.como('c1000000-0000-0000-0000-000000000003');   -- asistente
select pg_temp.check('asistente: sigue sin firmar y ve los dos', not pascaldent.can_reception_sign() and (select count(*) from pascaldent.patient_consents) = 2
  and pg_temp.firmar(:'rec', :'tpl', 'c7000000-0000-0000-0000-000000000001') = '42501');
select pg_temp.como('c1000000-0000-0000-0000-000000000002');   -- profesional
select pg_temp.check('profesional: ve el que hizo firmar recepción', (select count(*) from pascaldent.patient_consents where id = 'c8000000-0000-0000-0000-000000000002') = 1);
insert into pascaldent.consent_voids (clinic_id, patient_id, consent_id, motivo) values
  ('c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000002', 'Plantilla equivocada'),
  ('c0c0c0c0-0000-0000-0000-00000000000c', 'c2000000-0000-0000-0000-000000000001', 'c8000000-0000-0000-0000-000000000001', 'Motivo clínico reservado');
select pg_temp.como('c1000000-0000-0000-0000-000000000004');
select pg_temp.check('recepción: ve anulado el suyo y no los motivos ajenos', (select array_agg(motivo) from pascaldent.consent_voids) = array['Plantilla equivocada']);
reset role;

-- Apagados: por usuario, por rol en la clínica y por clínica.
insert into pascaldent.user_features (user_id, clinic_id, feature_code, enabled) values ('c1000000-0000-0000-0000-000000000004', 'c0c0c0c0-0000-0000-0000-00000000000c', 'consentimientos', false);
set local role authenticated;
select pg_temp.check('apagado por usuario: pierde todo', not pascaldent.can_reception_sign() and (select count(*) from pascaldent.patient_consents) = 0
  and (select count(*) from storage.objects) = 0 and pg_temp.firmar(:'rec', :'tpl', 'c7000000-0000-0000-0000-000000000001') = '42501');
reset role;
delete from pascaldent.user_features where user_id = 'c1000000-0000-0000-0000-000000000004';
create temp table rf_antes as select rf.* from pascaldent.role_features rf join pascaldent.roles r on r.id = rf.role_id where r.code = 'recepcion' and r.clinic_id is null and rf.feature_code = 'consentimientos';
insert into pascaldent.role_features (role_id, clinic_id, feature_code, enabled) select id, 'c0c0c0c0-0000-0000-0000-00000000000c', 'consentimientos', false from pascaldent.roles where code = 'recepcion' and clinic_id is null
  on conflict (role_id, feature_code) do update set clinic_id = excluded.clinic_id, enabled = false;
set local role authenticated;
select pg_temp.check('apagado por rol en la clínica', not pascaldent.can_reception_sign());
reset role;
delete from pascaldent.role_features where clinic_id = 'c0c0c0c0-0000-0000-0000-00000000000c' and feature_code = 'consentimientos';
insert into pascaldent.role_features select * from rf_antes;
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values ('c0c0c0c0-0000-0000-0000-00000000000c', 'consentimientos', false);
set local role authenticated;
select pg_temp.check('apagado en la clínica', not pascaldent.can_reception_sign());
reset role;
delete from pascaldent.clinic_features where clinic_id = 'c0c0c0c0-0000-0000-0000-00000000000c' and feature_code = 'consentimientos';

-- Solo consulta: abre lo suyo, no hace firmar.
insert into pascaldent.clinic_subscriptions (clinic_id, vence, gracia_dias) values ('c0c0c0c0-0000-0000-0000-00000000000c', pascaldent.hoy_co() - 30, 0)
  on conflict (clinic_id) do update set vence = excluded.vence, gracia_dias = 0;
set local role authenticated;
select pg_temp.check('solo consulta: ve lo suyo, no firma ni sube archivos',
  (select count(*) from pascaldent.patient_consents) = 1
  and pg_temp.firmar(:'rec', :'tpl', 'c7000000-0000-0000-0000-000000000001') = '42501:solo_consulta'
  and pg_temp.err($q$insert into storage.objects (bucket_id, name, owner_id) values ('pascaldent-firmas', 'c0c0c0c0-0000-0000-0000-00000000000c/z.pdf', 'c1000000-0000-0000-0000-000000000004')$q$) = '42501');
reset role;
rollback;
