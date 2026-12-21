-- Prueba del módulo de pacientes: aislamiento entre clínicas, sin DELETE, la feature apagada bloquea,
-- auditoría de altas y cambios, documento único por clínica, búsqueda tolerante y configuración por defecto.
\set ON_ERROR_STOP on
begin;

create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FALLA: %', label; end if;
  raise notice 'OK: %', label;
end $$;

-- Ejecuta una sentencia y devuelve el SQLSTATE del error (o 'ok' si no falló).
create function pg_temp.estado(sql text) returns text language plpgsql as $$
begin
  execute sql;
  return 'ok';
exception when others then return sqlstate;
end $$;

insert into auth.users (id, email) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'recep-e@test'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'owner-e@test'),
  ('ffffffff-0000-0000-0000-000000000001', 'recep-f@test'),
  ('ffffffff-0000-0000-0000-000000000002', 'super-p@test');
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select 'e0000000-0000-0000-0000-00000000000e', 'Clínica E', 'clinica-e', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select 'f0000000-0000-0000-0000-00000000000f', 'Clínica F', 'clinica-f', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.profiles (user_id, clinic_id, role_id)
select 'eeeeeeee-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-00000000000e', id from pascaldent.roles where code = 'recepcion' and clinic_id is null;
insert into pascaldent.profiles (user_id, clinic_id, role_id)
select 'eeeeeeee-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', id from pascaldent.roles where code = 'owner' and clinic_id is null;
insert into pascaldent.profiles (user_id, clinic_id, role_id)
select 'ffffffff-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-00000000000f', id from pascaldent.roles where code = 'recepcion' and clinic_id is null;
insert into pascaldent.profiles (user_id, is_platform_admin) values ('ffffffff-0000-0000-0000-000000000002', true);

-- Configuración por defecto sembrada al crear la clínica.
select pg_temp.check('config por defecto: 18 campos por clínica',
  (select count(*) from pascaldent.patient_field_config where clinic_id = 'e0000000-0000-0000-0000-00000000000e') = 18);
select pg_temp.check('config por defecto: documento, nombres, apellidos y teléfono móvil requeridos (y nada más)',
  (select array_agg(campo order by campo) from pascaldent.patient_field_config where clinic_id = 'e0000000-0000-0000-0000-00000000000e' and requerido)
  = array['apellidos', 'documento', 'nombres', 'telefono_movil']);
select pg_temp.check('config: no puede ser requerido y oculto',
  pg_temp.estado($q$update pascaldent.patient_field_config set visible = false where clinic_id = 'e0000000-0000-0000-0000-00000000000e' and campo = 'nombres'$q$) = '23514');

-- Pacientes de las dos clínicas (como superusuario).
insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos, telefono_movil, alertas_medicas) values
  ('e1000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-00000000000e', 'CC', '1020304050', 'José Ángel', 'Pérez Gómez', '3001234567', 'Alergia a la penicilina'),
  ('e1000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', 'CC', '52123456', 'María', 'Rodríguez', '3109876543', null),
  ('f1000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-00000000000f', 'CC', '1020304050', 'Pedro', 'Pérez Otro', '3201112233', null);

-- 1) Recepción de E: solo ve y escribe en su clínica.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-0000-0000-000000000001"}', true);

select pg_temp.check('E: ve solo sus 2 pacientes', (select count(*) from pascaldent.patients) = 2);
select pg_temp.check('E: no ve pacientes de F', (select count(*) from pascaldent.patients where clinic_id = 'f0000000-0000-0000-0000-00000000000f') = 0);
select pg_temp.check('E: no puede insertar en la clínica F',
  pg_temp.estado($q$insert into pascaldent.patients (clinic_id, tipo_documento, numero_documento, nombres, apellidos) values ('f0000000-0000-0000-0000-00000000000f', 'CC', '9999999', 'X', 'Y')$q$) = '42501');
select pg_temp.check('E: no puede mover un paciente a la clínica F',
  pg_temp.estado($q$update pascaldent.patients set clinic_id = 'f0000000-0000-0000-0000-00000000000f' where id = 'e1000000-0000-0000-0000-000000000001'$q$) = '42501');
with u as (update pascaldent.patients set nombres = 'Hackeado' where id = 'f1000000-0000-0000-0000-000000000001' returning 1)
select pg_temp.check('E: actualizar un paciente de F no afecta filas', (select count(*) from u) = 0);
select pg_temp.check('E: no ve la config de F', (select count(*) from pascaldent.patient_field_config where clinic_id = 'f0000000-0000-0000-0000-00000000000f') = 0);

-- Alta propia: queda created_by y se normaliza el documento.
insert into pascaldent.patients (clinic_id, tipo_documento, numero_documento, nombres, apellidos, telefono_movil, consentimiento_datos, consentimiento_fecha)
values ('e0000000-0000-0000-0000-00000000000e', 'PA', 'ab123456', 'Luz', 'Díaz', '3151234567', true, now());
select pg_temp.check('E: alta propia con created_by y documento en mayúsculas',
  (select created_by = 'eeeeeeee-0000-0000-0000-000000000001' and numero_documento = 'AB123456' from pascaldent.patients where nombres = 'Luz'));
select pg_temp.check('documento duplicado en la misma clínica y tipo se rechaza',
  pg_temp.estado($q$insert into pascaldent.patients (clinic_id, tipo_documento, numero_documento, nombres, apellidos) values ('e0000000-0000-0000-0000-00000000000e', 'CC', '1020304050', 'Otro', 'Mismo')$q$) = '23505');
select pg_temp.check('mismo número con otro tipo de documento es válido',
  pg_temp.estado($q$insert into pascaldent.patients (clinic_id, tipo_documento, numero_documento, nombres, apellidos) values ('e0000000-0000-0000-0000-00000000000e', 'CE', '1020304050', 'Otro', 'Tipo')$q$) = 'ok');
select pg_temp.check('teléfono móvil inválido se rechaza',
  pg_temp.estado($q$insert into pascaldent.patients (clinic_id, tipo_documento, numero_documento, nombres, apellidos, telefono_movil) values ('e0000000-0000-0000-0000-00000000000e', 'CC', '7777777', 'A', 'B', '12345')$q$) = '23514');
select pg_temp.check('consentimiento sin fecha se rechaza',
  pg_temp.estado($q$insert into pascaldent.patients (clinic_id, tipo_documento, numero_documento, nombres, apellidos, consentimiento_datos) values ('e0000000-0000-0000-0000-00000000000e', 'CC', '7777778', 'A', 'B', true)$q$) = '23514');

-- Importación: ON CONFLICT DO NOTHING omite los duplicados por documento sin error y sin necesitar permiso de UPDATE.
with i as (
  insert into pascaldent.patients (clinic_id, tipo_documento, numero_documento, nombres, apellidos, estado)
  values ('e0000000-0000-0000-0000-00000000000e', 'CC', '1020304050', 'Repetido', 'Repetido', 'inactivo'),
         ('e0000000-0000-0000-0000-00000000000e', 'CC', '4040404040', 'Nuevo', 'Nuevo', 'inactivo')
  on conflict (clinic_id, tipo_documento, numero_documento) do nothing
  returning numero_documento)
select pg_temp.check('importación: el duplicado se omite y el nuevo se inserta', (select array_agg(numero_documento) from i) = array['4040404040']);

-- 2) Sin borrado físico: ni permiso ni política DELETE.
select pg_temp.check('E: DELETE sobre patients se rechaza (sin permiso)',
  pg_temp.estado($q$delete from pascaldent.patients where id = 'e1000000-0000-0000-0000-000000000002'$q$) = '42501');
select pg_temp.check('E: el paciente sigue ahí', (select count(*) from pascaldent.patients where id = 'e1000000-0000-0000-0000-000000000002') = 1);
select pg_temp.check('E: TRUNCATE se rechaza', pg_temp.estado('truncate pascaldent.patients') = '42501');

-- Inactivar en lugar de borrar.
update pascaldent.patients set estado = 'inactivo' where id = 'e1000000-0000-0000-0000-000000000002';
select pg_temp.check('inactivar funciona', (select estado from pascaldent.patients where id = 'e1000000-0000-0000-0000-000000000002') = 'inactivo');
select pg_temp.check('created_by no se puede reescribir en un update',
  pg_temp.estado($q$update pascaldent.patients set created_by = 'eeeeeeee-0000-0000-0000-000000000002' where id = 'e1000000-0000-0000-0000-000000000001'$q$) = 'ok'
  and (select created_by is null from pascaldent.patients where id = 'e1000000-0000-0000-0000-000000000001'));

-- 3) Búsqueda: tildes, mayúsculas, errores leves, documento y teléfono; filtro de estado y cursor.
select pg_temp.check('busca "jose" y encuentra "José Ángel"', (select count(*) from pascaldent.search_patients('jose')) = 1);
select pg_temp.check('busca "PEREZ gomez" (mayúsculas y sin tildes)', (select count(*) from pascaldent.search_patients('PEREZ gomez')) = 1);
select pg_temp.check('error leve: "peres" encuentra "Pérez"', (select count(*) from pascaldent.search_patients('peres')) = 1);
select pg_temp.check('por documento', (select count(*) from pascaldent.search_patients('52123456')) = 1);
select pg_temp.check('por teléfono', (select count(*) from pascaldent.search_patients('3001234567')) = 1);
select pg_temp.check('nombre inexistente no devuelve filas', (select count(*) from pascaldent.search_patients('zzzzzz')) = 0);
select pg_temp.check('filtro inactivo', (select count(*) from pascaldent.search_patients(null, 'inactivo')) = 2);
select pg_temp.check('filtro activo', (select count(*) from pascaldent.search_patients(null, 'activo')) = 3);
select pg_temp.check('la búsqueda no cruza clínicas', (select count(*) from pascaldent.search_patients('Pedro')) = 0);
select pg_temp.check('cursor: pagina de 2 y después del último queda 1 (3 activos)',
  (select count(*) from pascaldent.search_patients(null, 'activo', null, null, 2)) = 2
  and (select count(*) from pascaldent.search_patients(null, 'activo',
        (select orden from pascaldent.search_patients(null, 'activo', null, null, 2) order by orden desc, id desc limit 1),
        (select id from pascaldent.search_patients(null, 'activo', null, null, 2) order by orden desc, id desc limit 1), 10)) = 1);

-- 4) La feature apagada bloquea lectura y escritura (la comprueba la base, no la UI).
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-0000-0000-000000000002"}', true);
select pg_temp.check('super administrador no ve datos de pacientes de ninguna clínica', (select count(*) from pascaldent.patients) = 0);

reset role;
insert into pascaldent.user_features (user_id, clinic_id, feature_code, enabled)
values ('eeeeeeee-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-00000000000e', 'pacientes', false);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-0000-0000-000000000001"}', true);
select pg_temp.check('feature apagada (usuario): no lee pacientes', (select count(*) from pascaldent.patients) = 0);
select pg_temp.check('feature apagada (usuario): no escribe pacientes',
  pg_temp.estado($q$insert into pascaldent.patients (clinic_id, tipo_documento, numero_documento, nombres, apellidos) values ('e0000000-0000-0000-0000-00000000000e', 'CC', '8888888', 'No', 'Debe')$q$) = '42501');
with u as (update pascaldent.patients set nombres = 'Nada' returning 1)
select pg_temp.check('feature apagada (usuario): no actualiza', (select count(*) from u) = 0);
select pg_temp.check('feature apagada: search_patients no devuelve nada', (select count(*) from pascaldent.search_patients('jose')) = 0);
select pg_temp.check('feature apagada: no lee la config', (select count(*) from pascaldent.patient_field_config) = 0);

-- Dueño de E (la feature sigue encendida para él) pero la clínica la apaga.
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-0000-0000-000000000002"}', true);
select pg_temp.check('dueño: con la feature encendida lee los pacientes', (select count(*) from pascaldent.patients) = 5);
reset role;
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values ('e0000000-0000-0000-0000-00000000000e', 'pacientes', false);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-0000-0000-000000000002"}', true);
select pg_temp.check('feature apagada (clínica): el dueño tampoco lee', (select count(*) from pascaldent.patients) = 0);

-- 5) Auditoría (se lee como superusuario: audit_log solo la ven dueño/admin o super administrador).
reset role;
select pg_temp.check('auditoría: alta registrada con new_data y sin old_data',
  (select count(*) from pascaldent.audit_log where action = 'patient.insert' and table_name = 'patients'
     and record_id = 'e1000000-0000-0000-0000-000000000001' and old_data is null and new_data ->> 'nombres' = 'José Ángel') = 1);
select pg_temp.check('auditoría: el alta del usuario queda a su nombre',
  (select user_id = 'eeeeeeee-0000-0000-0000-000000000001' and clinic_id = 'e0000000-0000-0000-0000-00000000000e'
     from pascaldent.audit_log where action = 'patient.insert' and new_data ->> 'nombres' = 'Luz'));
select pg_temp.check('auditoría: inactivar guarda old y new',
  (select old_data ->> 'estado' = 'activo' and new_data ->> 'estado' = 'inactivo' from pascaldent.audit_log
     where action = 'patient.inactivo' and record_id = 'e1000000-0000-0000-0000-000000000002'));
select pg_temp.check('auditoría: cambios normales como patient.update',
  (select count(*) from pascaldent.audit_log where action = 'patient.update' and record_id = 'e1000000-0000-0000-0000-000000000001') = 1);

-- 6) Índice trigram presente y RLS forzada en las tablas nuevas.
select pg_temp.check('índice trigram sobre la búsqueda',
  (select count(*) from pg_indexes where schemaname = 'pascaldent' and indexname = 'patients_busqueda_trgm' and indexdef ilike '%gin%gin_trgm_ops%') = 1);
select pg_temp.check('patients: sin ninguna política DELETE ni ALL',
  (select count(*) from pg_policies where schemaname = 'pascaldent' and tablename = 'patients' and cmd in ('DELETE', 'ALL')) = 0);
select pg_temp.check('patients y patient_field_config con RLS forzada',
  (select bool_and(relrowsecurity and relforcerowsecurity) from pg_class where oid in ('pascaldent.patients'::regclass, 'pascaldent.patient_field_config'::regclass)));

rollback;
