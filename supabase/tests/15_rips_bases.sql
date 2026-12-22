-- Prueba de las bases de RIPS (F4-2a): aislamiento entre clínicas, permisos por rol y con la feature apagada, formatos, reemplazo
-- de una tabla (desactiva, no borra), ceros a la izquierda y «lo que falta». TODOS los códigos de aquí son ficticios.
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
create function pg_temp.filas(sql text) returns int language plpgsql as $$
declare n int;
begin
  execute sql;
  get diagnostics n = row_count;
  return n;
end $$;
create function pg_temp.como(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid)::text, true);
end $$;

\set G 'a5000000-0000-0000-0000-00000000000a'
\set H 'b5000000-0000-0000-0000-00000000000b'
\set SUPER 'a5100000-0000-0000-0000-000000000000'
\set OWNER 'a5100000-0000-0000-0000-000000000001'
\set ADMIN 'a5100000-0000-0000-0000-000000000002'
\set PROF 'a5100000-0000-0000-0000-000000000003'
\set RECEP 'a5100000-0000-0000-0000-000000000004'
\set OWNERH 'b5100000-0000-0000-0000-000000000001'
\set BG 'a5200000-0000-0000-0000-000000000001'
\set BH 'b5200000-0000-0000-0000-000000000001'
\set PRG 'a5300000-0000-0000-0000-000000000001'
\set PRH 'b5300000-0000-0000-0000-000000000001'
\set P1 'a5400000-0000-0000-0000-000000000001'
\set P2 'a5400000-0000-0000-0000-000000000002'
\set PH 'b5400000-0000-0000-0000-000000000001'
\set AG 'a5500000-0000-0000-0000-000000000001'
\set AH 'b5500000-0000-0000-0000-000000000001'

insert into auth.users (id, email) values
  (:'SUPER', 'super-g@test'), (:'OWNER', 'owner-g@test'), (:'ADMIN', 'admin-g@test'), (:'PROF', 'prof-g@test'),
  (:'RECEP', 'recep-g@test'), (:'OWNERH', 'owner-h@test');
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select x.id::uuid, x.n, x.s, p.id, 'completo' from (values (:'G', 'Clínica G', 'clinica-g'), (:'H', 'Clínica H', 'clinica-h')) x(id, n, s),
  pascaldent.plans p where p.code = 'premium';
insert into pascaldent.profiles (user_id, is_platform_admin, full_name) values (:'SUPER', true, 'Super');
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select u.uid::uuid, u.clinic::uuid, r.id, u.nombre
from (values (:'OWNER', :'G', 'owner', 'Dueño G'), (:'ADMIN', :'G', 'admin', 'Admin G'), (:'PROF', :'G', 'profesional', 'Dra. G'),
             (:'RECEP', :'G', 'recepcion', 'Recepción G'), (:'OWNERH', :'H', 'owner', 'Dueño H')) as u(uid, clinic, rol, nombre)
join pascaldent.roles r on r.code = u.rol and r.clinic_id is null;
insert into pascaldent.branches (id, clinic_id, name) values (:'BG', :'G', 'Sede G'), (:'BH', :'H', 'Sede H');
insert into pascaldent.professionals (id, clinic_id, nombre) values (:'PRG', :'G', 'Dra. G'), (:'PRH', :'H', 'Dr. H');
insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos) values
  (:'P1', :'G', 'CC', '95111111', 'Ana', 'Ge'), (:'P2', :'G', 'CC', '95222222', 'Beto', 'Ge'), (:'PH', :'H', 'CC', '95333333', 'Eva', 'Hache');
insert into pascaldent.agreements (id, clinic_id, nombre) values (:'AG', :'G', 'Convenio G'), (:'AH', :'H', 'Convenio H');

select pg_temp.check('se siembran 19 nombres de tablas y ningún código',
  (select count(*) from pascaldent.rips_ref_tables) = 19 and (select count(*) from pascaldent.rips_ref_values) = 0
  and (select count(*) from pascaldent.rips_ref_tables where not obligatoria) = 0);
select pg_temp.check('todas las tablas nuevas tienen RLS forzada',
  (select bool_and(relrowsecurity and relforcerowsecurity) from pg_class where oid in ('pascaldent.rips_ref_tables'::regclass,
   'pascaldent.rips_ref_values'::regclass, 'pascaldent.rips_ref_staging'::regclass, 'pascaldent.clinic_rips_settings'::regclass)));

-- ───────── Tablas de referencia: solo el super administrador ─────────
set local role authenticated;
select pg_temp.como(:'OWNER');
select pg_temp.check('el dueño de una clínica no carga tablas',
  pg_temp.err($q$select pascaldent.import_rips_ref('Pais', gen_random_uuid(), '[{"codigo":"001","nombre":"X"}]')$q$) = '42501');
select pg_temp.check('ni escribe directamente en los valores',
  pg_temp.err($q$insert into pascaldent.rips_ref_values (table_code, codigo, nombre) values ('Pais', '001', 'X')$q$) = '42501');
select pg_temp.check('ni cambia el catálogo de tablas', pg_temp.filas($q$update pascaldent.rips_ref_tables set cantidad = 9$q$) = 0);
select pg_temp.check('nadie toca la zona de lotes', pg_temp.err($q$select * from pascaldent.rips_ref_staging$q$) = '42501');

-- Sin tabla cargada, cualquier código con formato válido se acepta.
select pg_temp.check('con la tabla vacía no se bloquea',
  pg_temp.filas(format($q$update pascaldent.patients set pais_origen = '998' where id = %L$q$, :'P2')) = 1);
update pascaldent.patients set pais_origen = null where id = :'P2';
select pg_temp.check('país: exactamente 3 dígitos', pg_temp.err(format($q$update pascaldent.patients set pais_origen = '57' where id = %L$q$, :'P2')) = '23514');

select pg_temp.como(:'SUPER');
select pg_temp.check('carga por lotes: el primer lote no aplica nada',
  pascaldent.import_rips_ref('Pais', '11111111-0000-0000-0000-000000000001',
    '[{"codigo":"001","nombre":"País ficticio uno","extra":{"Extra_I:Prueba":"A"}}]', false) ->> 'aplicada' = 'false'
  and (select count(*) from pascaldent.rips_ref_values where table_code = 'Pais') = 0);
select pg_temp.check('si no llegan todos los códigos no se aplica',
  pg_temp.err($q$select pascaldent.import_rips_ref('Pais', '11111111-0000-0000-0000-000000000001', '[]', true, 'p.csv', 3)$q$) = '23514:carga_incompleta');
select pg_temp.check('último lote: se aplica todo',
  pascaldent.import_rips_ref('Pais', '11111111-0000-0000-0000-000000000001',
    '[{"codigo":"002","nombre":"País ficticio dos"},{"codigo":"170","nombre":"País ficticio tres"}]', true, 'TablaReferencia_Pais.csv', 3)
  @> '{"aplicada": true, "cantidad": 3, "nuevos": 3, "inactivados": 0}'::jsonb);
select pg_temp.check('ceros a la izquierda y columnas Extra_ tal cual',
  (select codigo = '001' and extra ->> 'Extra_I:Prueba' = 'A' from pascaldent.rips_ref_values where table_code = 'Pais' and nombre = 'País ficticio uno'));
select pg_temp.check('la tabla queda con archivo, fecha, autor y cantidad',
  (select cargada_en is not null and cargada_por = :'SUPER'::uuid and archivo = 'TablaReferencia_Pais.csv' and cantidad = 3 from pascaldent.rips_ref_tables where code = 'Pais'));
select pg_temp.check('repetir el último lote no falla ni cambia',
  pascaldent.import_rips_ref('Pais', '11111111-0000-0000-0000-000000000001', '[]', true, 'otro', 3) ->> 'cantidad' = '3');
select pg_temp.check('reemplazo: el que no viene queda inactivo y no se borra',
  pascaldent.import_rips_ref('Pais', '11111111-0000-0000-0000-000000000002',
    '[{"codigo":"001","nombre":"País ficticio uno (nuevo)"},{"codigo":"170","nombre":"País ficticio tres"},{"codigo":"003","nombre":"Cuatro","activo":false}]', true, 'p2.csv', 3)
  @> '{"cantidad": 2, "nuevos": 1, "inactivados": 1}'::jsonb);
select pg_temp.check('quedan las cuatro filas, dos activas',
  (select count(*) = 4 and count(*) filter (where activo) = 2 from pascaldent.rips_ref_values where table_code = 'Pais')
  and (select not activo from pascaldent.rips_ref_values where table_code = 'Pais' and codigo = '002'));
select pg_temp.check('ni el super administrador borra códigos', pg_temp.err($q$delete from pascaldent.rips_ref_values$q$) = '42501');
select pg_temp.check('tabla desconocida', pg_temp.err($q$select pascaldent.import_rips_ref('Inventada', gen_random_uuid(), '[]')$q$) = '23514:tabla_desconocida');
select pg_temp.check('la carga queda en la auditoría', (select count(*) = 2 from pascaldent.audit_log where action = 'rips.tabla.cargar' and record_id = 'Pais'));

select pascaldent.import_rips_ref(x.t, gen_random_uuid(), jsonb_build_array(jsonb_build_object('codigo', x.c, 'nombre', 'Ficticio ' || x.c)), true, 'f.csv', 1)
from (values ('RIPSTipoUsuarioVersion2', '91'), ('ZonaVersion2', '92'), ('ModalidadAtencion', '93'), ('coberturaPlan', '94'), ('modalidadPago', '95')) x(t, c);

-- ───────── Datos del facturador ─────────
select pg_temp.como(:'ADMIN');
select pg_temp.check('el administrador guarda los datos de su clínica',
  pg_temp.filas(format($q$insert into pascaldent.clinic_rips_settings (clinic_id, nit, razon_social, modalidad_atencion, zona_urbana)
    values (%L, '900000000', 'Ficticia SAS', '93', '92')$q$, :'G')) = 1);
select pg_temp.check('NIT con dígito de verificación o letras se rechaza',
  pg_temp.err($q$update pascaldent.clinic_rips_settings set nit = '900000000-1'$q$) = '23514' and pg_temp.err($q$update pascaldent.clinic_rips_settings set nit = '123'$q$) = '23514');
select pg_temp.check('código que no está en una tabla cargada se rechaza',
  pg_temp.err($q$update pascaldent.clinic_rips_settings set modalidad_atencion = '00'$q$) = '23514:codigo_rips'
  and pg_temp.err($q$update pascaldent.clinic_rips_settings set zona_rural = '00'$q$) = '23514:codigo_rips');
select pg_temp.check('con la tabla sin cargar se acepta', pg_temp.filas($q$update pascaldent.clinic_rips_settings set grupo_servicios = '77'$q$) = 1);
select pg_temp.check('sin DELETE', pg_temp.err($q$delete from pascaldent.clinic_rips_settings$q$) = '42501');
select pg_temp.check('no escribe los de otra clínica',
  pg_temp.err(format($q$insert into pascaldent.clinic_rips_settings (clinic_id) values (%L)$q$, :'H')) = '42501');
select pg_temp.check('queda auditado', (select count(*) >= 2 from pascaldent.audit_log where table_name = 'clinic_rips_settings' and clinic_id = :'G'));
select pg_temp.como(:'OWNERH');
select pg_temp.check('la otra clínica no los ve ni los cambia',
  (select count(*) from pascaldent.clinic_rips_settings) = 0 and pg_temp.filas($q$update pascaldent.clinic_rips_settings set razon_social = 'Ajena'$q$) = 0);
select pg_temp.como(:'RECEP');
select pg_temp.check('recepción (sin la feature) no ve ni escribe',
  (select count(*) from pascaldent.clinic_rips_settings) = 0
  and pg_temp.err(format($q$insert into pascaldent.clinic_rips_settings (clinic_id) values (%L)$q$, :'G')) = '42501');
select pg_temp.como(:'PROF');
select pg_temp.check('odontólogo (sin la feature) no ve', (select count(*) from pascaldent.clinic_rips_settings) = 0);

-- Con la feature para el rol odontólogo: lee, pero no escribe.
reset role;
insert into pascaldent.role_features (role_id, clinic_id, feature_code, enabled)
select id, :'G', 'rips', true from pascaldent.roles where code = 'profesional' and clinic_id is null
on conflict (role_id, feature_code) do nothing;
insert into pascaldent.user_features (user_id, clinic_id, feature_code, enabled) values (:'PROF', :'G', 'rips', true);
set local role authenticated;
select pg_temp.como(:'PROF');
select pg_temp.check('odontólogo con la feature lee y no escribe',
  (select count(*) from pascaldent.clinic_rips_settings) = 1 and pg_temp.filas($q$update pascaldent.clinic_rips_settings set razon_social = 'X'$q$) = 0);

-- ───────── Sedes, profesionales, pacientes y convenios ─────────
select pg_temp.como(:'ADMIN');
select pg_temp.check('código de habilitación: 12 dígitos, con ceros',
  pg_temp.err(format($q$update pascaldent.branches set codigo_habilitacion = '12345' where id = %L$q$, :'BG')) = '23514'
  and pg_temp.filas(format($q$update pascaldent.branches set codigo_habilitacion = '000000000001' where id = %L$q$, :'BG')) = 1);
select pg_temp.check('el código conserva los ceros', (select codigo_habilitacion = '000000000001' from pascaldent.branches where id = :'BG'));
select pg_temp.check('no cambia la sede de otra clínica',
  pg_temp.filas(format($q$update pascaldent.branches set codigo_habilitacion = '000000000002' where id = %L$q$, :'BH')) = 0);
select pg_temp.check('profesional: tipo y número van juntos y con formato',
  pg_temp.err(format($q$update pascaldent.professionals set tipo_documento = 'CC' where id = %L$q$, :'PRG')) = '23514'
  and pg_temp.err(format($q$update pascaldent.professionals set tipo_documento = 'TI', numero_documento = '12345' where id = %L$q$, :'PRG')) = '23514'
  and pg_temp.err(format($q$update pascaldent.professionals set tipo_documento = 'CC', numero_documento = '12-3' where id = %L$q$, :'PRG')) = '23514');
select pg_temp.check('profesional: no cambia el de otra clínica',
  pg_temp.filas(format($q$update pascaldent.professionals set tipo_documento = 'CC', numero_documento = '12345' where id = %L$q$, :'PRH')) = 0);
select pg_temp.check('paciente: país de 3 dígitos y código de tabla activo',
  pg_temp.err(format($q$update pascaldent.patients set pais_origen = '002' where id = %L$q$, :'P1')) = '23514:codigo_rips'
  and pg_temp.err(format($q$update pascaldent.patients set tipo_usuario_rips = '00' where id = %L$q$, :'P1')) = '23514:codigo_rips');
select pg_temp.check('convenio: pagador de la lista y códigos activos',
  pg_temp.err(format($q$update pascaldent.agreements set tipo_pagador = 'inventado' where id = %L$q$, :'AG')) = '23514'
  and pg_temp.err(format($q$update pascaldent.agreements set cobertura_plan = '00' where id = %L$q$, :'AG')) = '23514:codigo_rips'
  and pg_temp.err(format($q$update pascaldent.agreements set modalidad_pago = '00' where id = %L$q$, :'AG')) = '23514:codigo_rips');

-- ───────── Lo que falta ─────────
select pascaldent.rips_readiness() as r \gset
select pg_temp.check('faltan las tablas obligatorias sin cargar (19 menos las 6 cargadas; CUPSRips ya es obligatoria)',
  jsonb_array_length(:'r'::jsonb -> 'tablas_faltantes') = 13 and (:'r'::jsonb -> 'tablas_faltantes') @> '[{"code": "CUPSRips"}]');
select pg_temp.check('faltan datos de la clínica, sin los ya puestos',
  (:'r'::jsonb -> 'clinica_faltantes') ? 'cod_servicio' and not (:'r'::jsonb -> 'clinica_faltantes') ?| array['nit', 'razon_social', 'modalidad_atencion', 'grupo_servicios', 'zona_urbana']);
select pg_temp.check('solo lo de la clínica propia: sedes, profesionales y convenios',
  :'r'::jsonb -> 'sedes_sin_codigo' = '[]'::jsonb
  and :'r'::jsonb #>> '{profesionales_sin_documento,0,id}' = :'PRG' and jsonb_array_length(:'r'::jsonb -> 'profesionales_sin_documento') = 1
  and :'r'::jsonb #>> '{convenios_sin_pagador,0,id}' = :'AG' and jsonb_array_length(:'r'::jsonb -> 'convenios_sin_pagador') = 1);
select pg_temp.check('dos pacientes activos incompletos', :'r'::jsonb #>> '{pacientes_incompletos,total}' = '2'
  and :'r'::jsonb #>> '{pacientes_incompletos,municipio}' = '2');

update pascaldent.professionals set tipo_documento = 'CC', numero_documento = 'ab12345' where id = :'PRG';
update pascaldent.agreements set tipo_pagador = 'particular', cobertura_plan = '94', modalidad_pago = '95' where id = :'AG';
update pascaldent.patients set fecha_nacimiento = '1990-01-01', sexo = 'M', tipo_usuario_rips = '91', pais_residencia = '001', pais_origen = '170' where id = :'P1';
update pascaldent.patients set estado = 'inactivo' where id = :'P2';
select pascaldent.rips_readiness() as r2 \gset
select pg_temp.check('al completar, desaparecen (residente fuera de Colombia no exige municipio ni zona; inactivos no cuentan)',
  :'r2'::jsonb -> 'profesionales_sin_documento' = '[]'::jsonb and :'r2'::jsonb -> 'convenios_sin_pagador' = '[]'::jsonb
  and :'r2'::jsonb #>> '{pacientes_incompletos,total}' = '0' and :'r2'::jsonb #>> '{pacientes_incompletos,activos}' = '1');
select pg_temp.check('el documento del profesional se guarda en mayúsculas',
  (select numero_documento = 'AB12345' from pascaldent.professionals where id = :'PRG'));

-- Una tabla que se actualiza y desactiva el código no impide editar el resto de la ficha.
select pg_temp.como(:'SUPER');
select pascaldent.import_rips_ref('RIPSTipoUsuarioVersion2', gen_random_uuid(), '[{"codigo":"96","nombre":"Ficticio 96"}]', true, 'f.csv', 1);
select pg_temp.como(:'ADMIN');
select pg_temp.check('código retirado: la ficha se sigue pudiendo editar',
  pg_temp.filas(format($q$update pascaldent.patients set ocupacion = 'Docente', tipo_usuario_rips = tipo_usuario_rips where id = %L$q$, :'P1')) = 1);

-- ───────── Recepción y feature apagada ─────────
select pg_temp.como(:'RECEP');
select pg_temp.check('recepción escribe los datos RIPS del paciente (al editar y al crear)',
  pg_temp.filas(format($q$update pascaldent.patients set pais_origen = '001' where id = %L$q$, :'P1')) = 1
  and pg_temp.filas(format($q$insert into pascaldent.patients (clinic_id, tipo_documento, numero_documento, nombres, apellidos, pais_origen)
        values (%L, 'CC', '95555555', 'A', 'B', '001')$q$, :'G')) = 1);
select pg_temp.check('recepción lo puede corregir', pg_temp.filas(format($q$update pascaldent.patients set pais_origen = '170' where id = %L$q$, :'P1')) = 1);
select pg_temp.check('recepción no toca pacientes de otra clínica',
  pg_temp.filas(format($q$update pascaldent.patients set pais_origen = '170' where id = %L$q$, :'PH')) = 0);
select pg_temp.check('recepción no cambia convenio, sede ni profesional, y la feature sigue apagada para ella',
  pg_temp.filas(format($q$update pascaldent.agreements set tipo_pagador = 'soat' where id = %L$q$, :'AG')) = 0
  and pg_temp.filas(format($q$update pascaldent.branches set codigo_habilitacion = '000000000008' where id = %L$q$, :'BG')) = 0
  and pg_temp.filas(format($q$update pascaldent.professionals set tipo_documento = 'CC', numero_documento = '888888' where id = %L$q$, :'PRG')) = 0
  and not pascaldent.feature_enabled(:'G', :'RECEP', 'rips') and not pascaldent.feature_enabled(:'G', :'RECEP', 'historia_clinica'));
select pg_temp.check('recepción no consulta lo que falta', pg_temp.err($q$select pascaldent.rips_readiness()$q$) = '42501:modulo_apagado');

-- Se puede apagar para una persona.
reset role;
insert into pascaldent.user_features (user_id, clinic_id, feature_code, enabled) values (:'RECEP', :'G', 'rips', false);
set local role authenticated;
select pg_temp.como(:'RECEP');
select pg_temp.check('apagado para la persona: no escribe datos RIPS, sí el resto',
  pg_temp.err(format($q$update pascaldent.patients set pais_origen = '001' where id = %L$q$, :'P1')) = '42501:modulo_apagado'
  and pg_temp.filas(format($q$update pascaldent.patients set ocupacion = 'X' where id = %L$q$, :'P1')) = 1);
reset role;
delete from pascaldent.user_features where user_id = :'RECEP' and feature_code = 'rips';
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values (:'G', 'rips', false)
on conflict (clinic_id, feature_code) do update set enabled = false;
set local role authenticated;
select pg_temp.como(:'OWNER');
select pg_temp.check('clínica con RIPS apagado: ni el dueño lee, escribe ni consulta',
  (select count(*) from pascaldent.clinic_rips_settings) = 0
  and pg_temp.filas($q$update pascaldent.clinic_rips_settings set razon_social = 'X'$q$) = 0
  and pg_temp.err($q$select pascaldent.rips_readiness()$q$) = '42501:modulo_apagado'
  and pg_temp.err(format($q$update pascaldent.branches set codigo_habilitacion = '000000000009' where id = %L$q$, :'BG')) = '42501:modulo_apagado'
  and pg_temp.err(format($q$update pascaldent.professionals set numero_documento = '999999' where id = %L$q$, :'PRG')) = '42501:modulo_apagado'
  and pg_temp.err(format($q$update pascaldent.agreements set tipo_pagador = 'soat' where id = %L$q$, :'AG')) = '42501:modulo_apagado'
  and pg_temp.err(format($q$update pascaldent.patients set pais_origen = '001' where id = %L$q$, :'P1')) = '42501:modulo_apagado');

select pg_temp.como(:'RECEP');
select pg_temp.check('clínica con RIPS apagado: recepción tampoco', not pascaldent.can_fill_patient_rips()
  and pg_temp.err(format($q$update pascaldent.patients set pais_origen = '001' where id = %L$q$, :'P1')) = '42501:modulo_apagado');

-- ───────── anon ─────────
reset role;
set local role anon;
select pg_temp.check('anon sin acceso',
  pg_temp.err($q$select * from pascaldent.rips_ref_values$q$) = '42501' and pg_temp.err($q$select * from pascaldent.clinic_rips_settings$q$) = '42501'
  and pg_temp.err($q$select pascaldent.rips_readiness()$q$) = '42501');

rollback;
