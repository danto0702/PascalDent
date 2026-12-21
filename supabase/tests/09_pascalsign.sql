-- Prueba de la integración con PascalSign (migración 9): PDF firmado en patient_consents (presencial y a distancia),
-- hash con la huella del PDF cuando no hay PNG, envíos a firmar (consent_signature_requests): RLS, roles, features,
-- estados que solo avanzan, secretos sellados, auditoría y bucket que acepta PDF.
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
  ('d1000000-0000-0000-0000-000000000001', 'd0d0d0d0-0000-0000-0000-00000000000d', 'owner', 'Dueño L')) as u(uid, clinic, rol, nombre)
join pascaldent.roles r on r.code = u.rol and r.clinic_id is null;
insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos, telefono_movil) values
  ('c2000000-0000-0000-0000-000000000001', 'c0c0c0c0-0000-0000-0000-00000000000c', 'CC', '11111111', 'Ana', 'Pérez', '3001112233'),
  ('d2000000-0000-0000-0000-000000000001', 'd0d0d0d0-0000-0000-0000-00000000000d', 'CC', '33333333', 'Eva', 'Otra', '3003334455');
insert into pascaldent.professionals (id, clinic_id, profile_id, nombre, registro_profesional)
values ('c7000000-0000-0000-0000-000000000001', 'c0c0c0c0-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000002', 'Dra. Karina', 'RM-1234');

\set K 'c0c0c0c0-0000-0000-0000-00000000000c'
\set P 'c2000000-0000-0000-0000-000000000001'
-- (psql no sustituye variables dentro de $q$…$q$: las pruebas leen la clínica y el paciente de estos ajustes)
set t.k = 'c0c0c0c0-0000-0000-0000-00000000000c';
set t.p = 'c2000000-0000-0000-0000-000000000001';

set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000002');   -- profesional K
select pascaldent.open_clinical_record(:'P') as rec \gset
select id as tpl from pascaldent.consent_templates where codigo = 'general' \gset

-- ───────── Firma presencial con PascalSign (PNG + PDF) ─────────
select pg_temp.err(format($q$insert into pascaldent.patient_consents (id, clinic_id, patient_id, record_id, template_id, template_codigo, template_titulo, template_version,
      texto_snapshot, firmante_nombre, firmante_documento, firma_paciente_path, firma_paciente_sha256, firma_origen, firma_metodo, pdf_path, pdf_sha256, pdf_original_sha256)
    values ('c8000000-0000-0000-0000-000000000011', current_setting('t.k')::uuid, current_setting('t.p')::uuid, %L, %L, 'general', 'General', 1, 'Yo, Ana Pérez, autorizo el tratamiento.', 'Ana Pérez', '11111111',
      current_setting('t.k')::uuid || '/' || current_setting('t.p')::uuid || '/a-paciente.png', repeat('a', 64), 'pascalsign_presencial', 'dibujada',
      current_setting('t.k')::uuid || '/' || current_setting('t.p')::uuid || '/a-consentimiento.pdf', repeat('c', 64), repeat('d', 64))$q$, :'rec', :'tpl')) as ins1 \gset
select pg_temp.check('presencial: guarda el PDF firmado, su huella y la del original; el hash sigue siendo de la base',
  :'ins1' = 'ok'
  and (select (firma_origen, firma_metodo, pdf_sha256) = ('pascalsign_presencial', 'dibujada', repeat('c', 64)) from pascaldent.patient_consents where id = 'c8000000-0000-0000-0000-000000000011')
  and (select documento_hash from pascaldent.patient_consents where id = 'c8000000-0000-0000-0000-000000000011')
      = pascaldent.consent_hash('Yo, Ana Pérez, autorizo el tratamiento.', repeat('a', 64), null, 'Ana Pérez', '11111111', (select firmado_en from pascaldent.patient_consents where id = 'c8000000-0000-0000-0000-000000000011')));
select pg_temp.check('presencial: el PDF debe quedar en la carpeta de la clínica y llevar su huella (las dos o ninguna)',
  pg_temp.err(format($q$insert into pascaldent.patient_consents (clinic_id, patient_id, record_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firma_paciente_path, firma_paciente_sha256, firma_origen, pdf_path, pdf_sha256)
    values (current_setting('t.k')::uuid, current_setting('t.p')::uuid, %L, 'general', 'General', 1, 'Yo autorizo el tratamiento.', 'Ana Pérez', '11111111', current_setting('t.k')::uuid || '/x.png', repeat('a', 64), 'pascalsign_presencial', 'd0d0d0d0-0000-0000-0000-00000000000d/x.pdf', repeat('c', 64))$q$, :'rec')) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.patient_consents (clinic_id, patient_id, record_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firma_paciente_path, firma_paciente_sha256, firma_origen, pdf_path)
    values (current_setting('t.k')::uuid, current_setting('t.p')::uuid, %L, 'general', 'General', 1, 'Yo autorizo el tratamiento.', 'Ana Pérez', '11111111', current_setting('t.k')::uuid || '/x.png', repeat('a', 64), 'pascalsign_presencial', current_setting('t.k')::uuid || '/x.pdf')$q$, :'rec')) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.patient_consents (clinic_id, patient_id, record_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firma_paciente_path, firma_paciente_sha256, firma_origen)
    values (current_setting('t.k')::uuid, current_setting('t.p')::uuid, %L, 'general', 'General', 1, 'Yo autorizo el tratamiento.', 'Ana Pérez', '11111111', current_setting('t.k')::uuid || '/x.png', repeat('a', 64), 'pascalsign_presencial')$q$, :'rec')) = '23514');
select pg_temp.check('presencial: el origen y el método solo admiten los valores conocidos y la huella del PDF es hexadecimal',
  pg_temp.err(format($q$insert into pascaldent.patient_consents (clinic_id, patient_id, record_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firma_paciente_path, firma_paciente_sha256, firma_origen)
    values (current_setting('t.k')::uuid, current_setting('t.p')::uuid, %L, 'general', 'General', 1, 'Yo autorizo el tratamiento.', 'Ana Pérez', '11111111', current_setting('t.k')::uuid || '/x.png', repeat('a', 64), 'otro')$q$, :'rec')) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.patient_consents (clinic_id, patient_id, record_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firma_paciente_path, firma_paciente_sha256, firma_metodo)
    values (current_setting('t.k')::uuid, current_setting('t.p')::uuid, %L, 'general', 'General', 1, 'Yo autorizo el tratamiento.', 'Ana Pérez', '11111111', current_setting('t.k')::uuid || '/x.png', repeat('a', 64), 'tatuaje')$q$, :'rec')) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.patient_consents (clinic_id, patient_id, record_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firma_paciente_path, firma_paciente_sha256, firma_origen, pdf_path, pdf_sha256)
    values (current_setting('t.k')::uuid, current_setting('t.p')::uuid, %L, 'general', 'General', 1, 'Yo autorizo el tratamiento.', 'Ana Pérez', '11111111', current_setting('t.k')::uuid || '/x.png', repeat('a', 64), 'pascalsign_presencial', current_setting('t.k')::uuid || '/x.pdf', 'xyz')$q$, :'rec')) = '23514');
select pg_temp.check('presencial: sin PNG de firma solo vale a distancia (con su solicitud)',
  pg_temp.err(format($q$insert into pascaldent.patient_consents (clinic_id, patient_id, record_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firma_origen, pdf_path, pdf_sha256)
    values (current_setting('t.k')::uuid, current_setting('t.p')::uuid, %L, 'general', 'General', 1, 'Yo autorizo el tratamiento.', 'Ana Pérez', '11111111', 'pascalsign_presencial', current_setting('t.k')::uuid || '/x.pdf', repeat('c', 64))$q$, :'rec')) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.patient_consents (clinic_id, patient_id, record_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firma_origen, pdf_path, pdf_sha256)
    values (current_setting('t.k')::uuid, current_setting('t.p')::uuid, %L, 'general', 'General', 1, 'Yo autorizo el tratamiento.', 'Ana Pérez', '11111111', 'pascalsign_remoto', current_setting('t.k')::uuid || '/x.pdf', repeat('c', 64))$q$, :'rec')) = '23514');

-- ───────── Envío a firmar por PascalSign ─────────
select pg_temp.err(format($q$insert into pascaldent.consent_signature_requests (id, clinic_id, patient_id, template_id, template_codigo, template_titulo, template_version, texto_snapshot,
      firmante_nombre, firmante_documento, firmante_correo, pdf_original_path, pdf_original_sha256, pascalsign_id, clave_cifrada, token_cifrado, vence_en, estado)
    values ('c9000000-0000-0000-0000-000000000001', current_setting('t.k')::uuid, current_setting('t.p')::uuid, %L, 'general', 'General', 1, 'Yo, Ana Pérez, autorizo el tratamiento.', 'Ana Pérez', '11111111', 'ana@ejemplo.com',
      current_setting('t.k')::uuid || '/' || current_setting('t.p')::uuid || '/o.pdf', repeat('d', 64), 'a1000000-0000-4000-8000-000000000001', 'v1.sellado', 'v1.sellado2', now() + interval '7 days', 'firmada')$q$, :'tpl')) as ins2 \gset
select pg_temp.check('envío: el profesional crea el envío; arranca «enviada», sin consentimiento',
  :'ins2' = 'ok'
  and (select estado = 'enviada' and consent_id is null and created_by = 'c1000000-0000-0000-0000-000000000002'::uuid from pascaldent.consent_signature_requests));
select pg_temp.check('envío: datos inválidos (correo, huella, ruta de otra clínica) se rechazan',
  pg_temp.err(format($q$insert into pascaldent.consent_signature_requests (clinic_id, patient_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firmante_correo, pdf_original_path, pdf_original_sha256, pascalsign_id, clave_cifrada, token_cifrado, vence_en)
    values (current_setting('t.k')::uuid, current_setting('t.p')::uuid, 'general', 'General', 1, 'Yo autorizo el tratamiento.', 'Ana Pérez', '11111111', 'sin-arroba', current_setting('t.k')::uuid || '/o.pdf', repeat('d', 64), gen_random_uuid(), 'a', 'b', now())$q$)) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.consent_signature_requests (clinic_id, patient_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firmante_correo, pdf_original_path, pdf_original_sha256, pascalsign_id, clave_cifrada, token_cifrado, vence_en)
    values (current_setting('t.k')::uuid, current_setting('t.p')::uuid, 'general', 'General', 1, 'Yo autorizo el tratamiento.', 'Ana Pérez', '11111111', 'a@b.co', current_setting('t.k')::uuid || '/o.pdf', 'zzz', gen_random_uuid(), 'a', 'b', now())$q$)) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.consent_signature_requests (clinic_id, patient_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firmante_correo, pdf_original_path, pdf_original_sha256, pascalsign_id, clave_cifrada, token_cifrado, vence_en)
    values (current_setting('t.k')::uuid, current_setting('t.p')::uuid, 'general', 'General', 1, 'Yo autorizo el tratamiento.', 'Ana Pérez', '11111111', 'a@b.co', 'd0d0d0d0-0000-0000-0000-00000000000d/o.pdf', repeat('d', 64), gen_random_uuid(), 'a', 'b', now())$q$)) = '23514');
select pg_temp.check('envío: solo cambian el estado, el consentimiento y la revisión; los secretos y el texto no',
  pg_temp.err($q$update pascaldent.consent_signature_requests set clave_cifrada = 'otra'$q$) = '42501'
  and pg_temp.err($q$update pascaldent.consent_signature_requests set firmante_correo = 'otro@ejemplo.com'$q$) = '42501'
  and pg_temp.err($q$update pascaldent.consent_signature_requests set texto_snapshot = 'Texto cambiado después de enviar'$q$) = '42501'
  and pg_temp.err($q$delete from pascaldent.consent_signature_requests$q$) = '42501');
update pascaldent.consent_signature_requests set estado = 'firmada', estado_revisado_en = now();
select pg_temp.check('envío: pasa a «firmada»', (select estado from pascaldent.consent_signature_requests) = 'firmada');
select pg_temp.check('envío: «firmada» no vuelve a «enviada» ni se marca «importada» sin consentimiento',
  pg_temp.err($q$update pascaldent.consent_signature_requests set estado = 'enviada'$q$) = '42501'
  and pg_temp.err($q$update pascaldent.consent_signature_requests set estado = 'importada'$q$) = '23514');

-- ───────── Importación: consentimiento a distancia, sin PNG, con el PDF firmado ─────────
select pg_temp.err(format($q$insert into pascaldent.patient_consents (id, clinic_id, patient_id, record_id, template_id, template_codigo, template_titulo, template_version, texto_snapshot,
      firmante_nombre, firmante_documento, firma_origen, pdf_path, pdf_sha256, pdf_original_sha256, pascalsign_solicitud_id, pascalsign_correo, pascalsign_verificado_en)
    values ('c8000000-0000-0000-0000-000000000012', current_setting('t.k')::uuid, current_setting('t.p')::uuid, %L, %L, 'general', 'General', 1, 'Yo, Ana Pérez, autorizo el tratamiento.', 'Ana Pérez', '11111111', 'pascalsign_remoto',
      current_setting('t.k')::uuid || '/' || current_setting('t.p')::uuid || '/b-pascalsign.pdf', repeat('e', 64), repeat('d', 64), 'a1000000-0000-4000-8000-000000000001', 'ana@ejemplo.com', now())$q$, :'rec', :'tpl')) as ins3 \gset
select pg_temp.check('a distancia: el consentimiento solo lleva el PDF firmado y su solicitud; el hash usa la huella del PDF',
  :'ins3' = 'ok'
  and (select documento_hash from pascaldent.patient_consents where id = 'c8000000-0000-0000-0000-000000000012')
      = pascaldent.consent_hash('Yo, Ana Pérez, autorizo el tratamiento.', repeat('e', 64), null, 'Ana Pérez', '11111111', (select firmado_en from pascaldent.patient_consents where id = 'c8000000-0000-0000-0000-000000000012')));
select pg_temp.check('a distancia: la misma solicitud no se importa dos veces',
  pg_temp.err(format($q$insert into pascaldent.patient_consents (clinic_id, patient_id, record_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firma_origen, pdf_path, pdf_sha256, pascalsign_solicitud_id)
    values (current_setting('t.k')::uuid, current_setting('t.p')::uuid, %L, 'general', 'General', 1, 'Yo autorizo el tratamiento.', 'Ana Pérez', '11111111', 'pascalsign_remoto', current_setting('t.k')::uuid || '/z.pdf', repeat('e', 64), 'a1000000-0000-4000-8000-000000000001')$q$, :'rec')) = '23505');
update pascaldent.consent_signature_requests set estado = 'importada', consent_id = 'c8000000-0000-0000-0000-000000000012';
select pg_temp.check('importada: queda ligada al consentimiento y ya no cambia',
  (select (estado, consent_id) = ('importada', 'c8000000-0000-0000-0000-000000000012'::uuid) from pascaldent.consent_signature_requests)
  and pg_temp.err($q$update pascaldent.consent_signature_requests set estado = 'cancelada', consent_id = null$q$) = '42501');
select pg_temp.check('a distancia: el consentimiento importado es inmutable como cualquier otro',
  pg_temp.err($q$update pascaldent.patient_consents set pdf_sha256 = repeat('0', 64)$q$) = '42501' and pg_temp.err($q$delete from pascaldent.patient_consents$q$) = '42501');

-- ───────── Roles, aislamiento y features ─────────
select pg_temp.como('c1000000-0000-0000-0000-000000000003');   -- asistente: lee, no escribe
select pg_temp.check('roles: el asistente ve los envíos pero no crea ni cambia',
  (select count(*) from pascaldent.consent_signature_requests) = 1
  and pg_temp.err(format($q$insert into pascaldent.consent_signature_requests (clinic_id, patient_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firmante_correo, pdf_original_path, pdf_original_sha256, pascalsign_id, clave_cifrada, token_cifrado, vence_en)
    values (current_setting('t.k')::uuid, current_setting('t.p')::uuid, 'general', 'General', 1, 'Yo autorizo el tratamiento.', 'Ana Pérez', '11111111', 'a@b.co', current_setting('t.k')::uuid || '/o.pdf', repeat('d', 64), gen_random_uuid(), 'a', 'b', now())$q$)) = '42501');
select pg_temp.como('c1000000-0000-0000-0000-000000000004');   -- recepción
select pg_temp.check('roles: recepción no ve los envíos', (select count(*) from pascaldent.consent_signature_requests) = 0);
select pg_temp.como('d1000000-0000-0000-0000-000000000001');   -- otra clínica
select pg_temp.check('aislamiento: otra clínica no ve los envíos de K ni crea uno sobre un paciente ajeno',
  (select count(*) from pascaldent.consent_signature_requests) = 0
  and pg_temp.err(format($q$insert into pascaldent.consent_signature_requests (clinic_id, patient_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firmante_correo, pdf_original_path, pdf_original_sha256, pascalsign_id, clave_cifrada, token_cifrado, vence_en)
    values ('d0d0d0d0-0000-0000-0000-00000000000d', current_setting('t.p')::uuid, 'general', 'General', 1, 'Yo autorizo el tratamiento.', 'Ana Pérez', '11111111', 'a@b.co', 'd0d0d0d0-0000-0000-0000-00000000000d/o.pdf', repeat('d', 64), gen_random_uuid(), 'a', 'b', now())$q$)) = '23503');
reset role;

-- Auditoría (solo identificadores, sin contenido clínico ni secretos)
select pg_temp.check('auditoría: el envío, sus cambios de estado y los consentimientos con PDF quedan registrados',
  (select count(*) from pascaldent.audit_log where action = 'historia.consentimiento_enviar') = 1
  and (select count(*) from pascaldent.audit_log where action = 'historia.consentimiento_envio_estado') = 2
  and (select count(*) from pascaldent.audit_log where action = 'historia.consentimiento') = 2
  and not exists (select 1 from pascaldent.audit_log where action like 'historia.consentimiento_envi%' and (new_data::text like '%sellado%' or new_data::text like '%ejemplo.com%')));

-- Bucket: PDF permitido
select pg_temp.check('bucket: sigue privado y ahora acepta PNG y PDF (tope 3 MB)',
  (select (public, allowed_mime_types, file_size_limit) = (false, array['image/png', 'application/pdf'], 3145728::bigint) from storage.buckets where id = 'pascaldent-firmas'));

-- Feature apagada: bloquea los envíos
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values (:'K', 'consentimientos', false);
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000002');
select pg_temp.check('feature consentimientos apagada: tampoco se ven ni se crean envíos',
  (select count(*) from pascaldent.consent_signature_requests) = 0
  and pg_temp.err(format($q$insert into pascaldent.consent_signature_requests (clinic_id, patient_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_nombre, firmante_documento, firmante_correo, pdf_original_path, pdf_original_sha256, pascalsign_id, clave_cifrada, token_cifrado, vence_en)
    values (current_setting('t.k')::uuid, current_setting('t.p')::uuid, 'general', 'General', 1, 'Yo autorizo el tratamiento.', 'Ana Pérez', '11111111', 'a@b.co', current_setting('t.k')::uuid || '/o.pdf', repeat('d', 64), gen_random_uuid(), 'a', 'b', now())$q$)) = '42501');
reset role;
select pg_temp.check('RLS forzada en los envíos a firmar',
  (select relrowsecurity and relforcerowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'pascaldent' and c.relname = 'consent_signature_requests'));

rollback;
