-- Prueba de servicios y precios, convenios y presupuestos (F3-1): aislamiento entre clínicas, roles, features, cálculo de totales
-- y redondeos, transiciones de estado, inmutabilidad del presupuesto aceptado, versiones, consecutivos, auditoría y bucket propio.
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

-- Consulta con instantánea nueva (dentro de una misma sentencia, las lecturas directas no ven los cambios de las funciones).
create function pg_temp.q(sql text) returns text language plpgsql as $$
declare r text;
begin execute sql into r; return r; end $$;

create function pg_temp.como(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid)::text, true);
end $$;

insert into auth.users (id, email) values
  ('e1000000-0000-0000-0000-000000000001', 'owner-m@test'),
  ('e1000000-0000-0000-0000-000000000002', 'prof-m@test'),
  ('e1000000-0000-0000-0000-000000000003', 'asist-m@test'),
  ('e1000000-0000-0000-0000-000000000004', 'recep-m@test'),
  ('e1000000-0000-0000-0000-000000000005', 'caja-m@test'),
  ('e1000000-0000-0000-0000-000000000006', 'admin-m@test'),
  ('f1000000-0000-0000-0000-000000000001', 'owner-n@test');
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select 'e0e0e0e0-0000-0000-0000-00000000000e', 'Clínica M', 'clinica-m', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select 'f0f0f0f0-0000-0000-0000-00000000000f', 'Clínica N', 'clinica-n', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select u.uid::uuid, u.clinic::uuid, r.id, u.nombre
from (values
  ('e1000000-0000-0000-0000-000000000001', 'e0e0e0e0-0000-0000-0000-00000000000e', 'owner', 'Dueño M'),
  ('e1000000-0000-0000-0000-000000000002', 'e0e0e0e0-0000-0000-0000-00000000000e', 'profesional', 'Dra. M'),
  ('e1000000-0000-0000-0000-000000000003', 'e0e0e0e0-0000-0000-0000-00000000000e', 'asistente', 'Asistente M'),
  ('e1000000-0000-0000-0000-000000000004', 'e0e0e0e0-0000-0000-0000-00000000000e', 'recepcion', 'Recepción M'),
  ('e1000000-0000-0000-0000-000000000005', 'e0e0e0e0-0000-0000-0000-00000000000e', 'caja', 'Caja M'),
  ('e1000000-0000-0000-0000-000000000006', 'e0e0e0e0-0000-0000-0000-00000000000e', 'admin', 'Admin M'),
  ('f1000000-0000-0000-0000-000000000001', 'f0f0f0f0-0000-0000-0000-00000000000f', 'owner', 'Dueño N')) as u(uid, clinic, rol, nombre)
join pascaldent.roles r on r.code = u.rol and r.clinic_id is null;
insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos, telefono_movil) values
  ('e2000000-0000-0000-0000-000000000001', 'e0e0e0e0-0000-0000-0000-00000000000e', 'CC', '11111111', 'Ana', 'Pérez', '3001112233'),
  ('f2000000-0000-0000-0000-000000000001', 'f0f0f0f0-0000-0000-0000-00000000000f', 'CC', '33333333', 'Eva', 'Otra', '3003334455');
insert into pascaldent.professionals (id, clinic_id, profile_id, nombre)
values ('e7000000-0000-0000-0000-000000000001', 'e0e0e0e0-0000-0000-0000-00000000000e', 'e1000000-0000-0000-0000-000000000002', 'Dra. Marta');

-- Catálogo CUPS mínimo de la prueba (los códigos son inventados para la prueba; no son datos reales).
insert into pascaldent.cups_versions (id, resolucion, vigencia_desde, estado, cantidad, published_at)
values ('e9000000-0000-0000-0000-000000000001', 'Res. de prueba', date '2026-01-01', 'vigente', 2, now());
insert into pascaldent.cups_catalog (codigo, descripcion, es_odontologico, activo, version_id)
values ('PRU001', 'Procedimiento de prueba uno', true, true, 'e9000000-0000-0000-0000-000000000001'),
       ('PRU002', 'Procedimiento de prueba dos', true, false, 'e9000000-0000-0000-0000-000000000001');

\set M 'e0e0e0e0-0000-0000-0000-00000000000e'
\set P 'e2000000-0000-0000-0000-000000000001'
set t.m = 'e0e0e0e0-0000-0000-0000-00000000000e';
set t.p = 'e2000000-0000-0000-0000-000000000001';

-- ───────── Servicios: roles, aislamiento, CUPS, sin borrado ─────────
set local role authenticated;
select pg_temp.como('e1000000-0000-0000-0000-000000000006');   -- admin M
select pg_temp.check('servicios: el administrador crea un servicio con CUPS vigente',
  pg_temp.err($q$insert into pascaldent.services (id, clinic_id, nombre, cups_codigo, categoria, precio_base, duracion_min) values ('e3000000-0000-0000-0000-00000000000a', current_setting('t.m')::uuid, 'Servicio A', 'PRU001', 'Prueba', 100003, 30)$q$) = 'ok');
select pg_temp.check('servicios: CUPS inactivo o inexistente se rechaza',
  pg_temp.err($q$insert into pascaldent.services (clinic_id, nombre, cups_codigo, precio_base) values (current_setting('t.m')::uuid, 'Servicio X', 'PRU002', 1000)$q$) = '23514:cups_inactivo'
  and pg_temp.err($q$insert into pascaldent.services (clinic_id, nombre, cups_codigo, precio_base) values (current_setting('t.m')::uuid, 'Servicio X', 'ZZZ999', 1000)$q$) = '23514:cups_inactivo');
select pg_temp.check('servicios: nombre repetido (sin tildes ni mayúsculas) y precio negativo o decimal se rechazan',
  pg_temp.err($q$insert into pascaldent.services (clinic_id, nombre, precio_base) values (current_setting('t.m')::uuid, 'Segundo servicio', 1000)$q$) = 'ok'
  and pg_temp.err($q$insert into pascaldent.services (clinic_id, nombre, precio_base) values (current_setting('t.m')::uuid, 'SERVICIO á', 1000)$q$) = '23505'
  and pg_temp.err($q$insert into pascaldent.services (clinic_id, nombre, precio_base) values (current_setting('t.m')::uuid, 'servicio A', 1000)$q$) = '23505'
  and pg_temp.err($q$insert into pascaldent.services (clinic_id, nombre, precio_base) values (current_setting('t.m')::uuid, 'Negativo', -1)$q$) = '23514');
select pg_temp.check('servicios: no se inserta en otra clínica',
  pg_temp.err($q$insert into pascaldent.services (clinic_id, nombre, precio_base) values ('f0f0f0f0-0000-0000-0000-00000000000f', 'Ajeno', 1000)$q$) = '42501');
select pg_temp.check('servicios: DELETE y TRUNCATE no existen para nadie',
  pg_temp.err($q$delete from pascaldent.services$q$) = '42501' and pg_temp.err($q$truncate pascaldent.services$q$) = '42501');
select pg_temp.check('servicios: cambiar de clínica se rechaza', pg_temp.err($q$update pascaldent.services set clinic_id = 'f0f0f0f0-0000-0000-0000-00000000000f'$q$) = '42501');

select pg_temp.como('e1000000-0000-0000-0000-000000000004');   -- recepción
select pg_temp.check('servicios: recepción los ve pero no los crea ni edita',
  (select count(*) from pascaldent.services) = 2
  and pg_temp.err($q$insert into pascaldent.services (clinic_id, nombre, precio_base) values (current_setting('t.m')::uuid, 'Recepción crea', 1000)$q$) = '42501'
  and pg_temp.err($q$update pascaldent.services set precio_base = 1$q$) = 'ok'
  and (select count(*) from pascaldent.services where precio_base = 1) = 0);
select pg_temp.como('e1000000-0000-0000-0000-000000000005');   -- caja
select pg_temp.check('servicios: caja solo lee', (select count(*) from pascaldent.services) = 2
  and pg_temp.err($q$insert into pascaldent.services (clinic_id, nombre, precio_base) values (current_setting('t.m')::uuid, 'Caja crea', 1000)$q$) = '42501');
select pg_temp.como('e1000000-0000-0000-0000-000000000003');   -- asistente
select pg_temp.check('servicios: el asistente (sin la feature) no ve nada', (select count(*) from pascaldent.services) = 0);
select pg_temp.como('f1000000-0000-0000-0000-000000000001');   -- dueño de otra clínica
select pg_temp.check('servicios: aislamiento entre clínicas', (select count(*) from pascaldent.services) = 0
  and pg_temp.err($q$update pascaldent.services set precio_base = 5$q$) = 'ok' and (select count(*) from pascaldent.services) = 0);
reset role;
select pg_temp.check('servicios: ningún UPDATE ajeno cambió precios', (select count(*) from pascaldent.services where precio_base = 5 or precio_base = 1) = 0);
select pg_temp.check('servicios: quedó en audit_log', (select count(*) from pascaldent.audit_log where action = 'servicio.crear' and clinic_id = :'M') = 2);

-- Servicios para las pruebas de dinero (los crea el dueño, no el superusuario, para probar la ruta real).
set local role authenticated;
select pg_temp.como('e1000000-0000-0000-0000-000000000001');   -- dueño M
insert into pascaldent.services (id, clinic_id, nombre, precio_base) values
  ('e3000000-0000-0000-0000-00000000000b', :'M', 'Servicio B', 80000),
  ('e3000000-0000-0000-0000-00000000000c', :'M', 'Servicio C', 10005),
  ('e3000000-0000-0000-0000-00000000000d', :'M', 'Servicio D', 1000);
update pascaldent.services set activo = false where id = 'e3000000-0000-0000-0000-00000000000d';
select pg_temp.check('servicios: inactivar no borra y queda en audit_log',
  (select count(*) from pascaldent.services) = 5 and (select count(*) from pascaldent.audit_log where action = 'servicio.inactivar') = 1);

-- ───────── Importación de servicios ─────────
select pascaldent.import_services('[
     {"nombre":"Importado uno","precio_base":50000,"categoria":"Prueba"},
     {"nombre":"servicio b","precio_base":85000},
     {"nombre":"Con CUPS malo","cups_codigo":"ZZZ999","precio_base":1000},
     {"nombre":"Precio negativo","precio_base":-5}]'::jsonb) as imp \gset
select pg_temp.check('importar: crea, actualiza por nombre e informa las filas con error',
  (:'imp'::jsonb ->> 'creados', :'imp'::jsonb ->> 'actualizados', jsonb_array_length(:'imp'::jsonb -> 'errores'))::text = '(1,1,2)'
  and (select precio_base from pascaldent.services where id = 'e3000000-0000-0000-0000-00000000000b') = 85000);
update pascaldent.services set precio_base = 80000 where id = 'e3000000-0000-0000-0000-00000000000b';
select pg_temp.como('e1000000-0000-0000-0000-000000000004');
select pg_temp.check('importar: recepción no importa', pg_temp.err($q$select pascaldent.import_services('[{"nombre":"Nuevo","precio_base":1}]'::jsonb)$q$) = '42501'
  or (select count(*) from pascaldent.services where nombre = 'Nuevo') = 0);

-- ───────── Convenios ─────────
select pg_temp.como('e1000000-0000-0000-0000-000000000006');   -- admin
insert into pascaldent.agreements (id, clinic_id, nombre, entidad, nit, descuento_pct, vigencia_desde, vigencia_hasta)
values ('e4000000-0000-0000-0000-000000000001', :'M', 'Convenio Empresa', 'Empresa SAS', '900123456-7', 10, date '2026-01-01', date '2099-12-31');
insert into pascaldent.agreements (id, clinic_id, nombre, descuento_pct, activo) values ('e4000000-0000-0000-0000-000000000002', :'M', 'Convenio inactivo', 5, false);
insert into pascaldent.agreement_prices (clinic_id, agreement_id, service_id, precio) values (:'M', 'e4000000-0000-0000-0000-000000000001', 'e3000000-0000-0000-0000-00000000000b', 50000);
select pg_temp.check('convenios: NIT, descuento y vigencia se validan',
  pg_temp.err($q$insert into pascaldent.agreements (clinic_id, nombre, nit) values (current_setting('t.m')::uuid, 'Mal NIT', 'abc')$q$) = '23514'
  and pg_temp.err($q$insert into pascaldent.agreements (clinic_id, nombre, descuento_pct) values (current_setting('t.m')::uuid, 'Mucho', 101)$q$) = '23514'
  and pg_temp.err($q$insert into pascaldent.agreements (clinic_id, nombre, vigencia_desde, vigencia_hasta) values (current_setting('t.m')::uuid, 'Fechas', date '2026-02-01', date '2026-01-01')$q$) = '23514');
select pg_temp.como('e1000000-0000-0000-0000-000000000004');   -- recepción: lee convenios (feature convenios) y asigna el del paciente
select pg_temp.check('convenios: recepción los lee pero no los edita',
  (select count(*) from pascaldent.agreements) = 2 and (select count(*) from pascaldent.agreement_prices) = 1
  and pg_temp.err($q$insert into pascaldent.agreements (clinic_id, nombre) values (current_setting('t.m')::uuid, 'Recepción crea')$q$) = '42501'
  and pg_temp.err($q$insert into pascaldent.agreement_prices (clinic_id, agreement_id, service_id, precio) values (current_setting('t.m')::uuid, 'e4000000-0000-0000-0000-000000000001', 'e3000000-0000-0000-0000-00000000000a', 1)$q$) = '42501');
select pg_temp.check('convenios: recepción asigna el convenio al paciente',
  pg_temp.err($q$insert into pascaldent.patient_agreements (clinic_id, patient_id, agreement_id, numero_afiliado) values (current_setting('t.m')::uuid, current_setting('t.p')::uuid, 'e4000000-0000-0000-0000-000000000001', 'AF-1')$q$) = 'ok');
select pg_temp.como('e1000000-0000-0000-0000-000000000005');   -- caja no tiene la feature convenios
select pg_temp.check('convenios: caja (sin la feature) no ve convenios ni asignaciones', (select count(*) from pascaldent.agreements) = 0 and (select count(*) from pascaldent.patient_agreements) = 0);
select pg_temp.como('e1000000-0000-0000-0000-000000000002');   -- profesional sin la feature convenios
select pg_temp.check('convenios: el profesional (sin la feature) no puede aplicar un convenio',
  pg_temp.err($q$select pascaldent.create_treatment_plan(current_setting('t.p')::uuid, jsonb_build_object('agreement_id', 'e4000000-0000-0000-0000-000000000001', 'items', jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000a'))))$q$) = '42501:sin_convenios');
select pg_temp.como('f1000000-0000-0000-0000-000000000001');
select pg_temp.check('convenios: otra clínica no ve nada', (select count(*) from pascaldent.agreements) = 0 and (select count(*) from pascaldent.agreement_prices) = 0);

-- ───────── Presupuesto: cálculo de totales y redondeos ─────────
select pg_temp.como('e1000000-0000-0000-0000-000000000004');   -- recepción crea
select pascaldent.create_treatment_plan(:'P', jsonb_build_object('notas', 'Presupuesto de prueba', 'items', jsonb_build_array(
  jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000a', 'cantidad', 1, 'desc_tipo', 'porcentaje', 'desc_valor', 33.33, 'diente', 16, 'superficie', 'O'),
  jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000c', 'cantidad', 1, 'desc_tipo', 'porcentaje', 'desc_valor', 50),
  jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000b', 'cantidad', 3, 'desc_tipo', 'valor', 'desc_valor', 10000),
  jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000b', 'cantidad', 2)))) as plan1 \gset
select pg_temp.check('totales: 33,33 % de 100.003 redondea a 33.331 (total 66.672)',
  (select (descuento_monto, total)::text = '(33331,66672)' from pascaldent.treatment_plan_items where plan_id = :'plan1' and orden = 1));
select pg_temp.check('totales: la mitad exacta sube (50 % de 10.005 = 5.002,5 -> 5.003; total 5.002)',
  (select (descuento_monto, total)::text = '(5003,5002)' from pascaldent.treatment_plan_items where plan_id = :'plan1' and orden = 2));
select pg_temp.check('totales: descuento por valor (3 x 80.000 - 10.000 = 230.000) y sin descuento (2 x 80.000 = 160.000)',
  (select (bruto, descuento_monto, total)::text = '(240000,10000,230000)' from pascaldent.treatment_plan_items where plan_id = :'plan1' and orden = 3)
  and (select (bruto, descuento_monto, total)::text = '(160000,0,160000)' from pascaldent.treatment_plan_items where plan_id = :'plan1' and orden = 4));
select pg_temp.check('totales: el presupuesto suma los ítems (subtotal 510.008, descuento 48.334, total 461.674)',
  (select (subtotal, descuento_total, total, ahorro_convenio)::text = '(510008,48334,461674,0)' from pascaldent.treatment_plans where id = :'plan1'));
select pg_temp.check('totales: el consecutivo empieza en 1 y el profesional sale del usuario o queda vacío',
  (select (numero, version, estado)::text = '(1,1,borrador)' from pascaldent.treatment_plans where id = :'plan1'));
select pg_temp.check('totales: el descuento mayor que el ítem y el porcentaje mayor a 100 se rechazan',
  pg_temp.err(format($q$select pascaldent.add_plan_items(%L, jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000c', 'desc_tipo', 'valor', 'desc_valor', 10006)))$q$, :'plan1')) = '23514:descuento_excede'
  and pg_temp.err(format($q$select pascaldent.add_plan_items(%L, jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000c', 'desc_tipo', 'porcentaje', 'desc_valor', 100.01)))$q$, :'plan1')) = '23514:descuento_excede'
  and pg_temp.err(format($q$select pascaldent.add_plan_items(%L, jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000c', 'cantidad', 1000)))$q$, :'plan1')) = '23514'
  and (select count(*) from pascaldent.treatment_plan_items where plan_id = :'plan1') = 4);
select pg_temp.check('totales: un servicio inactivo o de otra clínica no se agrega',
  pg_temp.err(format($q$select pascaldent.add_plan_items(%L, jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000d')))$q$, :'plan1')) = '23514:servicio_inactivo'
  and pg_temp.err(format($q$select pascaldent.add_plan_items(%L, jsonb_build_array(jsonb_build_object('service_id', gen_random_uuid())))$q$, :'plan1')) = '23503:servicio_no_existe');
select pg_temp.check('totales: el cliente no puede escribir presupuestos ni ítems directo (ni totales)',
  pg_temp.err($q$update pascaldent.treatment_plans set total = 1$q$) = '42501'
  and pg_temp.err($q$update pascaldent.treatment_plan_items set total = 1$q$) = '42501'
  and pg_temp.err($q$insert into pascaldent.treatment_plan_items (clinic_id, plan_id, patient_id, service_id, descripcion, precio_lista, precio_unitario, total) values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'x', 1, 1, 1)$q$) = '42501'
  and pg_temp.err($q$delete from pascaldent.treatment_plans$q$) = '42501');
-- Los totales que el cliente intente mandar dentro del JSON se ignoran.
select pascaldent.add_plan_items(:'plan1', jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000c', 'total', 1, 'precio_unitario', 1, 'bruto', 1))) as _x \gset
select pg_temp.check('totales: el precio no lo decide el cliente (precio_unitario del JSON se ignora)',
  (select (precio_unitario, total)::text = '(10005,10005)' from pascaldent.treatment_plan_items where plan_id = :'plan1' and orden = 5));
-- Editar un ítem en borrador recalcula y quitar un ítem excluye de los totales.
select id as it4 from pascaldent.treatment_plan_items where plan_id = :'plan1' and orden = 4 \gset
select id as it5 from pascaldent.treatment_plan_items where plan_id = :'plan1' and orden = 5 \gset
select pascaldent.update_plan_item(:'it4', '{"cantidad": 1}'::jsonb) as _u \gset
select pg_temp.check('borrador: cambiar la cantidad recalcula el total', (select total from pascaldent.treatment_plans where id = :'plan1') = 461674 - 80000 + 10005);
select pascaldent.void_plan_item(:'it5') as _v \gset
select pg_temp.check('borrador: quitar un ítem (sin motivo) lo excluye del total y queda anulado, no borrado',
  (select total from pascaldent.treatment_plans where id = :'plan1') = 461674 - 80000
  and (select estado from pascaldent.treatment_plan_items where id = :'it5') = 'anulado');

-- Total del plan = total aceptado más adelante: se fija 466.677 - 80.000 = 386.677.
-- ───────── Convenio: el precio específico prima sobre el descuento general ─────────
select pg_temp.como('e1000000-0000-0000-0000-000000000004');
select pascaldent.create_treatment_plan(:'P', jsonb_build_object('agreement_id', 'e4000000-0000-0000-0000-000000000001', 'items', jsonb_build_array(
  jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000a'),
  jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000b', 'cantidad', 2)))) as plan2 \gset
select pg_temp.check('convenio: precio específico (50.000) prima sobre el 10 % general (72.000); el resto lleva el 10 % redondeado (100.003 -> 90.003)',
  (select (precio_lista, precio_unitario, total)::text = '(100003,90003,90003)' from pascaldent.treatment_plan_items where plan_id = :'plan2' and orden = 1)
  and (select (precio_lista, precio_unitario, total)::text = '(80000,50000,100000)' from pascaldent.treatment_plan_items where plan_id = :'plan2' and orden = 2)
  and (select (total, ahorro_convenio, convenio_nombre)::text = '(190003,70000,"Convenio Empresa")' from pascaldent.treatment_plans where id = :'plan2')
  and (select numero from pascaldent.treatment_plans where id = :'plan2') = 2);
select pg_temp.check('convenio: uno inactivo no se aplica',
  pg_temp.err($q$select pascaldent.create_treatment_plan(current_setting('t.p')::uuid, jsonb_build_object('agreement_id', 'e4000000-0000-0000-0000-000000000002', 'items', jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000a'))))$q$) = '23514:convenio_no_vigente');
-- Cambiar el precio del servicio después NO altera lo ya presupuestado.
reset role;
update pascaldent.services set precio_base = 999999 where id = 'e3000000-0000-0000-0000-00000000000a';
select pg_temp.check('copia al momento: el cambio de precio del servicio no toca el presupuesto',
  (select precio_unitario from pascaldent.treatment_plan_items where plan_id = :'plan2' and orden = 1) = 90003
  and (select total from pascaldent.treatment_plans where id = :'plan2') = 190003);
update pascaldent.services set precio_base = 100003 where id = 'e3000000-0000-0000-0000-00000000000a';
set local role authenticated;

-- ───────── Roles y aislamiento del presupuesto ─────────
select pg_temp.como('e1000000-0000-0000-0000-000000000005');   -- caja: solo lee
select pg_temp.check('roles: caja lee presupuestos e ítems y no crea ni cambia estados',
  (select count(*) from pascaldent.treatment_plans) = 2 and (select count(*) from pascaldent.treatment_plan_items) = 7
  and pg_temp.err(format($q$select pascaldent.create_treatment_plan(%L, jsonb_build_object('items', jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000a'))))$q$, :'P')) = '42501'
  and pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'presentado')$q$, :'plan1')) = '42501'
  and pg_temp.err(format($q$select pascaldent.accept_treatment_plan(%L, '{}'::jsonb)$q$, :'plan1')) = '42501'
  and pg_temp.err(format($q$select pascaldent.add_plan_items(%L, '[]'::jsonb)$q$, :'plan1')) = '42501');
select pg_temp.como('e1000000-0000-0000-0000-000000000003');   -- asistente
select pg_temp.check('roles: el asistente no ve ni usa presupuestos',
  (select count(*) from pascaldent.treatment_plans) = 0 and (select count(*) from pascaldent.treatment_plan_items) = 0
  and pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'presentado')$q$, :'plan1')) = '42501');
select pg_temp.como('f1000000-0000-0000-0000-000000000001');   -- dueño de la clínica N
select pg_temp.check('aislamiento: otra clínica no ve presupuestos, ítems ni aceptaciones',
  (select count(*) from pascaldent.treatment_plans) = 0 and (select count(*) from pascaldent.treatment_plan_items) = 0
  and (select count(*) from pascaldent.treatment_plan_acceptances) = 0 and (select count(*) from pascaldent.treatment_plan_events) = 0);
select pg_temp.check('aislamiento: no crea presupuestos para pacientes ni servicios de M, ni cambia sus estados',
  pg_temp.err(format($q$select pascaldent.create_treatment_plan(%L, jsonb_build_object('items', jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000a'))))$q$, :'P')) = '23503'
  and pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'anulado', 'intento ajeno')$q$, :'plan1')) = '23503'
  and pg_temp.err(format($q$select pascaldent.add_plan_items(%L, jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000a')))$q$, :'plan1')) = '23503'
  and pg_temp.err(format($q$select pascaldent.plan_content_hash(%L)$q$, :'plan1')) = '23503');
-- La clínica N crea los suyos: el consecutivo es propio.
insert into pascaldent.services (id, clinic_id, nombre, precio_base) values ('f3000000-0000-0000-0000-00000000000a', 'f0f0f0f0-0000-0000-0000-00000000000f', 'Servicio N', 20000);
select pascaldent.create_treatment_plan('f2000000-0000-0000-0000-000000000001', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('service_id', 'f3000000-0000-0000-0000-00000000000a')))) as plan_n \gset
select pg_temp.check('consecutivo: cada clínica cuenta desde 1', (select numero from pascaldent.treatment_plans where id = :'plan_n') = 1);
select pg_temp.check('aislamiento: un convenio o servicio de M no entra en un presupuesto de N',
  pg_temp.err($q$select pascaldent.create_treatment_plan('f2000000-0000-0000-0000-000000000001', jsonb_build_object('agreement_id', 'e4000000-0000-0000-0000-000000000001', 'items', jsonb_build_array(jsonb_build_object('service_id', 'f3000000-0000-0000-0000-00000000000a'))))$q$) = '23503');

-- ───────── Estados: transiciones válidas e inválidas ─────────
select pg_temp.como('e1000000-0000-0000-0000-000000000004');   -- recepción
select pg_temp.check('estados: borrador -> presentado -> borrador -> presentado',
  pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'presentado')$q$, :'plan1')) = 'ok'
  and pg_temp.q(format($v$select estado from pascaldent.treatment_plans where id = %L$v$, :'plan1')) = 'presentado'
  and pg_temp.err(format($q$select pascaldent.update_plan_item((select id from pascaldent.treatment_plan_items where plan_id = %L and orden = 1), '{"cantidad": 2}'::jsonb)$q$, :'plan1')) = '42501:plan_inmutable'
  and pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'borrador')$q$, :'plan1')) = 'ok'
  and pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'presentado')$q$, :'plan1')) = 'ok');
select pg_temp.check('estados: presentado no puede saltar a en curso o terminado, ni aceptarse sin la función; aceptado y vencido tienen su función',
  pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'terminado')$q$, :'plan1')) = '42501'
  and pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'aceptado')$q$, :'plan1')) = '23514:transicion_invalida'
  and pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'vencido')$q$, :'plan1')) = '23514:transicion_invalida');
reset role;
select pg_temp.check('estados: el trigger rechaza saltos aunque no pasen por las funciones',
  pg_temp.err(format($q$update pascaldent.treatment_plans set estado = 'en_curso' where id = %L$q$, :'plan1')) = '23514:transicion_invalida'
  and pg_temp.err(format($q$update pascaldent.treatment_plans set estado = 'aceptado' where id = %L$q$, :'plan1')) = '23514:sin_aceptacion'
  and pg_temp.err(format($q$update pascaldent.treatment_plans set estado = 'vencido' where id = %L$q$, :'plan1')) = '23514:aun_vigente'
  and pg_temp.err(format($q$update pascaldent.treatment_plans set total = 1, estado = estado where id = %L$q$, :'plan1')) = 'ok'
  and pg_temp.q(format($v$select total from pascaldent.treatment_plans where id = %L$v$, :'plan1')) = '381674');
select pg_temp.check('estados: DELETE y TRUNCATE bloqueados incluso para el dueño de la tabla',
  pg_temp.err($q$delete from pascaldent.treatment_plans$q$) = '42501' and pg_temp.err($q$delete from pascaldent.treatment_plan_items$q$) = '42501'
  and pg_temp.err($q$truncate pascaldent.treatment_plans cascade$q$) = '42501');
set local role authenticated;
select pg_temp.como('e1000000-0000-0000-0000-000000000004');
select pg_temp.check('estados: anular exige motivo; con motivo queda anulado y es final',
  pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'anulado')$q$, :'plan2')) = '23514:motivo_requerido'
  and pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'anulado', 'ok')$q$, :'plan2')) = '23514:motivo_requerido'
  and pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'anulado', 'Paciente cambió de idea')$q$, :'plan2')) = 'ok'
  and pg_temp.q(format($v$select (estado, estado_motivo)::text from pascaldent.treatment_plans where id = %L$v$, :'plan2')) = '(anulado,"Paciente cambió de idea")'
  and pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'borrador')$q$, :'plan2')) = '23514:transicion_invalida'
  and pg_temp.err(format($q$select pascaldent.add_plan_items(%L, jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000a')))$q$, :'plan2')) = '23514:plan_cerrado');
select pg_temp.check('estados: rechazado y reabrir',
  pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'rechazado', 'Muy caro')$q$, :'plan1')) = 'ok'
  and pg_temp.q(format($v$select estado_motivo from pascaldent.treatment_plans where id = %L$v$, :'plan1')) = 'Muy caro'
  and pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'presentado')$q$, :'plan1')) = 'ok'
  and pg_temp.q(format($v$select coalesce(estado_motivo, '-') from pascaldent.treatment_plans where id = %L$v$, :'plan1')) = '-');

-- ───────── Vencimiento ─────────
reset role;
set local session_replication_role = replica;
update pascaldent.treatment_plans set vigencia_hasta = pascaldent.hoy_co() - 1 where id = :'plan1';
set local session_replication_role = origin;
set local role authenticated;
select pg_temp.como('e1000000-0000-0000-0000-000000000005');   -- caja dispara el vencimiento automático
select pg_temp.check('vencimiento: expire_treatment_plans pasa a vencido los presentados con vigencia pasada',
  pg_temp.q('select pascaldent.expire_treatment_plans()') = '1' and pg_temp.q(format($v$select estado from pascaldent.treatment_plans where id = %L$v$, :'plan1')) = 'vencido');
select pg_temp.como('e1000000-0000-0000-0000-000000000004');
select pg_temp.check('vencimiento: un presupuesto vencido no se presenta ni acepta; vuelve a borrador para editar la vigencia',
  pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'presentado')$q$, :'plan1')) = '23514:transicion_invalida'
  and pg_temp.err(format($q$select pascaldent.accept_treatment_plan(%L, jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(%L)))$q$, :'plan1', :'plan1')) = '23514:transicion_invalida'
  and pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'borrador')$q$, :'plan1')) = 'ok'
  and pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'presentado')$q$, :'plan1')) = '23514:vigencia_vencida'
  and pg_temp.err(format($q$select pascaldent.update_treatment_plan(%L, jsonb_build_object('vigencia_hasta', (pascaldent.hoy_co() + 15)::text, 'notas', 'Con vigencia nueva'))$q$, :'plan1')) = 'ok'
  and pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'presentado')$q$, :'plan1')) = 'ok');

-- ───────── Aceptación: firma opcional, hash y bloqueo del contenido ─────────
select pg_temp.check('aceptar: con un hash viejo no se acepta',
  pg_temp.err(format($q$select pascaldent.accept_treatment_plan(%L, jsonb_build_object('hash_esperado', repeat('a', 64)))$q$, :'plan1')) = '23514:cambio_concurrente');
select pg_temp.check('aceptar: con firma, las rutas deben estar en la carpeta de la clínica y la firma completa',
  pg_temp.err(format($q$select pascaldent.accept_treatment_plan(%L, jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(%L), 'con_firma', true,
      'firmante_nombre', 'Ana Pérez', 'firmante_documento', '11111111', 'firma_metodo', 'dibujada', 'firma_path', 'f0f0f0f0-0000-0000-0000-00000000000f/x.png', 'firma_sha256', repeat('a', 64),
      'pdf_path', current_setting('t.m') || '/x.pdf', 'pdf_sha256', repeat('b', 64), 'pdf_original_sha256', repeat('c', 64)))$q$, :'plan1', :'plan1')) = '23514'
  and pg_temp.err(format($q$select pascaldent.accept_treatment_plan(%L, jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(%L), 'con_firma', true, 'firmante_nombre', 'Ana Pérez'))$q$, :'plan1', :'plan1')) = '23514');
select pascaldent.plan_content_hash(:'plan1') as h1 \gset
select pascaldent.accept_treatment_plan(:'plan1', jsonb_build_object('hash_esperado', :'h1', 'con_firma', true,
  'firmante_nombre', 'Ana Pérez', 'firmante_documento', '11111111', 'firma_metodo', 'dibujada',
  'firma_path', 'e0e0e0e0-0000-0000-0000-00000000000e/e2000000-0000-0000-0000-000000000001/p1-firma.png', 'firma_sha256', repeat('a', 64),
  'pdf_path', 'e0e0e0e0-0000-0000-0000-00000000000e/e2000000-0000-0000-0000-000000000001/p1-presupuesto.pdf', 'pdf_sha256', repeat('b', 64), 'pdf_original_sha256', repeat('c', 64))) as acc1 \gset
select pg_temp.check('aceptar: recepción acepta con firma; queda aceptado con el total y la huella',
  pg_temp.q(format($v$select (estado, total_aceptado, aceptado_en is not null)::text from pascaldent.treatment_plans where id = %L$v$, :'plan1')) = '(aceptado,381674,t)'
  and pg_temp.q(format($v$select (con_firma, contenido_hash = %L, total_aceptado)::text from pascaldent.treatment_plan_acceptances where plan_id = %L$v$, :'h1', :'plan1')) = '(t,t,381674)');
select pg_temp.check('aceptar: solo una aceptación por presupuesto y la aceptación es de solo inserción',
  pg_temp.err(format($q$select pascaldent.accept_treatment_plan(%L, '{}'::jsonb)$q$, :'plan1')) = '23514:transicion_invalida'
  and pg_temp.err($q$update pascaldent.treatment_plan_acceptances set con_firma = false$q$) = '42501'
  and pg_temp.err($q$delete from pascaldent.treatment_plan_acceptances$q$) = '42501');
reset role;
select pg_temp.check('inmutable: un presupuesto aceptado no cambia ítems, precios, cantidades, notas, vigencia ni convenio (ni siquiera el dueño de la tabla)',
  pg_temp.err(format($q$update pascaldent.treatment_plan_items set cantidad = 9 where plan_id = %L and orden = 1$q$, :'plan1')) = '42501:plan_inmutable'
  and pg_temp.err(format($q$update pascaldent.treatment_plan_items set precio_unitario = 1 where plan_id = %L and orden = 1$q$, :'plan1')) = '42501:item_inmutable'
  and pg_temp.err(format($q$update pascaldent.treatment_plan_items set desc_tipo = 'valor', desc_valor = 5 where plan_id = %L and orden = 1$q$, :'plan1')) = '42501:plan_inmutable'
  and pg_temp.err(format($q$update pascaldent.treatment_plans set notas = 'cambio' where id = %L$q$, :'plan1')) = '42501:plan_inmutable'
  and pg_temp.err(format($q$update pascaldent.treatment_plans set vigencia_hasta = date '2099-01-01' where id = %L$q$, :'plan1')) = '42501:plan_inmutable'
  and pg_temp.err(format($q$update pascaldent.treatment_plans set numero = 99 where id = %L$q$, :'plan1')) = '42501:plan_inmutable'
  and pg_temp.err(format($q$update pascaldent.treatment_plans set estado = 'borrador' where id = %L$q$, :'plan1')) = '23514:transicion_invalida');
set local role authenticated;
select pg_temp.como('e1000000-0000-0000-0000-000000000004');
select pg_temp.check('inmutable: por las funciones tampoco se edita; los cambios son ítems adicionales',
  pg_temp.err(format($q$select pascaldent.update_plan_item((select id from pascaldent.treatment_plan_items where plan_id = %L and orden = 1), '{"cantidad": 3}'::jsonb)$q$, :'plan1')) = '42501:plan_inmutable'
  and pg_temp.err(format($q$select pascaldent.update_treatment_plan(%L, '{"notas":"x"}'::jsonb)$q$, :'plan1')) = '42501:plan_inmutable'
  and pg_temp.err(format($q$select pascaldent.add_plan_items(%L, jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000c', 'cantidad', 2)))$q$, :'plan1')) = 'ok'
  and pg_temp.q(format($v$select (adicional, total)::text from pascaldent.treatment_plan_items where plan_id = %L and orden = 6$v$, :'plan1')) = '(t,20010)'
  and pg_temp.q(format($v$select (total, total_aceptado)::text from pascaldent.treatment_plans where id = %L$v$, :'plan1')) = '(401684,381674)'
  and pg_temp.q(format('select pascaldent.plan_content_hash(%L)', :'plan1')) <> :'h1');
select pg_temp.check('inmutable: anular un ítem de un presupuesto aceptado exige motivo',
  pg_temp.err(format($q$select pascaldent.void_plan_item((select id from pascaldent.treatment_plan_items where plan_id = %L and orden = 6))$q$, :'plan1')) = '23514:motivo_requerido'
  and pg_temp.err(format($q$select pascaldent.void_plan_item((select id from pascaldent.treatment_plan_items where plan_id = %L and orden = 6), 'Se pidió por error')$q$, :'plan1')) = 'ok'
  and pg_temp.q(format($v$select total from pascaldent.treatment_plans where id = %L$v$, :'plan1')) = '381674');

-- ───────── Ejecución: solo el equipo clínico marca realizado ─────────
select pg_temp.check('ejecución: recepción y caja no marcan tratamientos realizados',
  pg_temp.err(format($q$select pascaldent.mark_plan_item_done((select id from pascaldent.treatment_plan_items where plan_id = %L and orden = 1))$q$, :'plan1')) = '42501');
select pg_temp.como('e1000000-0000-0000-0000-000000000002');   -- profesional
select pg_temp.check('ejecución: el profesional marca realizado -> en curso; al terminar todo -> terminado',
  pg_temp.err(format($q$select pascaldent.mark_plan_item_done((select id from pascaldent.treatment_plan_items where plan_id = %L and orden = 1))$q$, :'plan1')) = 'ok'
  and pg_temp.q(format($v$select estado from pascaldent.treatment_plans where id = %L$v$, :'plan1')) = 'en_curso'
  and pg_temp.q(format($v$select realizado_en is not null from pascaldent.treatment_plan_items where plan_id = %L and orden = 1$v$, :'plan1')) = 'true'
  and pg_temp.err(format($q$select pascaldent.mark_plan_item_done((select id from pascaldent.treatment_plan_items where plan_id = %L and orden = 1))$q$, :'plan1')) = '23514:transicion_invalida'
  and pg_temp.err(format($q$select pascaldent.mark_plan_item_done((select id from pascaldent.treatment_plan_items where plan_id = %L and orden = 2))$q$, :'plan1')) = 'ok'
  and pg_temp.err(format($q$select pascaldent.mark_plan_item_done((select id from pascaldent.treatment_plan_items where plan_id = %L and orden = 3))$q$, :'plan1')) = 'ok'
  and pg_temp.q(format($v$select estado from pascaldent.treatment_plans where id = %L$v$, :'plan1')) = 'en_curso'
  and pg_temp.err(format($q$select pascaldent.mark_plan_item_done((select id from pascaldent.treatment_plan_items where plan_id = %L and orden = 4))$q$, :'plan1')) = 'ok'
  and pg_temp.q(format($v$select estado from pascaldent.treatment_plans where id = %L$v$, :'plan1')) = 'terminado');
select pg_temp.check('ejecución: un presupuesto terminado es final',
  pg_temp.err(format($q$select pascaldent.set_plan_status(%L, 'borrador')$q$, :'plan1')) = '23514:transicion_invalida'
  and pg_temp.err(format($q$select pascaldent.add_plan_items(%L, jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000a')))$q$, :'plan1')) = '23514:plan_cerrado');

-- ───────── Versiones ─────────
select pg_temp.como('e1000000-0000-0000-0000-000000000004');   -- recepción
select pascaldent.create_treatment_plan(:'P', jsonb_build_object('items', jsonb_build_array(
  jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000b', 'cantidad', 2), jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000c')))) as plan3 \gset
select pascaldent.set_plan_status(:'plan3', 'presentado') as _y \gset
select pg_temp.check('versión: no se crea desde un borrador; desde presentado conserva número y sube la versión',
  pg_temp.err(format($q$select pascaldent.new_plan_version(%L)$q$, :'plan2')) = '23514:transicion_invalida');
select pascaldent.new_plan_version(:'plan3') as plan3v2 \gset
select pg_temp.check('versión: la copia es borrador, mismo número, versión 2, con los mismos ítems y precios',
  pg_temp.q(format($v$select (numero, version, estado, reemplaza_a = %L::uuid, total)::text from pascaldent.treatment_plans where id = %L$v$, :'plan3', :'plan3v2')) = '(3,2,borrador,t,170005)'
  and (select count(*) from pascaldent.treatment_plan_items where plan_id = :'plan3v2') = 2);
select pg_temp.check('versión: la versión nueva se edita y al aceptarla reemplaza (anula con motivo) a la anterior',
  pg_temp.err(format($q$select pascaldent.add_plan_items(%L, jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000c')))$q$, :'plan3v2')) = 'ok'
  and pg_temp.err(format($q$select pascaldent.accept_treatment_plan(%L, jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(%L)))$q$, :'plan3v2', :'plan3v2')) = 'ok'
  and pg_temp.q(format($v$select (p.estado, a.con_firma)::text from pascaldent.treatment_plans p join pascaldent.treatment_plan_acceptances a on a.plan_id = p.id where p.id = %L$v$, :'plan3v2')) = '(aceptado,f)'
  and pg_temp.q(format($v$select (estado, estado_motivo)::text from pascaldent.treatment_plans where id = %L$v$, :'plan3')) = '(anulado,"Reemplazado por la versión 2")');
select pascaldent.create_treatment_plan(:'P', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000a')))) as plan4 \gset
select pg_temp.check('versión: dos versiones del mismo número no chocan y el consecutivo sigue siendo 3, 4…',
  (select count(*) from pascaldent.treatment_plans where numero = 3) = 2 and (select numero from pascaldent.treatment_plans where id = :'plan4') = 4);

-- ───────── Aceptar sin firma (la firma es opcional) ─────────
select pg_temp.check('aceptar sin firma: se registra la aceptación sin firma ni PDF',
  (select count(*) from pascaldent.treatment_plan_acceptances where not con_firma and firma_path is null and pdf_path is null) = 1);

-- ───────── Odontograma: solo quien lee la historia trae tratamientos «plan»; sin contenido clínico ─────────
reset role;
insert into pascaldent.clinical_records (id, clinic_id, patient_id) values ('e5000000-0000-0000-0000-000000000001', :'M', :'P');
insert into pascaldent.odontogram_entries (id, clinic_id, patient_id, record_id, diente, superficie, condition_code, tipo, observacion)
values ('e6000000-0000-0000-0000-000000000001', :'M', :'P', 'e5000000-0000-0000-0000-000000000001', 16, 'O', 'caries', 'plan', 'observación clínica reservada');
set local role authenticated;
select pg_temp.como('e1000000-0000-0000-0000-000000000004');   -- recepción
select pg_temp.check('odontograma: recepción no puede traer entradas del odontograma ni leerlo',
  pg_temp.err(format($q$select pascaldent.create_treatment_plan(%L, jsonb_build_object('items', jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000a', 'origen_odontograma_id', 'e6000000-0000-0000-0000-000000000001'))))$q$, :'P')) = '42501:sin_historia'
  and (select count(*) from pascaldent.odontogram_entries) = 0);
select pg_temp.como('e1000000-0000-0000-0000-000000000002');   -- profesional
select pascaldent.create_treatment_plan(:'P', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000a', 'diente', 16, 'superficie', 'O', 'origen_odontograma_id', 'e6000000-0000-0000-0000-000000000001')))) as plan5 \gset
select pg_temp.check('odontograma: el profesional trae el tratamiento; el ítem solo guarda diente, superficie y el servicio (el profesional queda como responsable)',
  (select (diente, superficie, origen_odontograma_id)::text = '(16,O,e6000000-0000-0000-0000-000000000001)' from pascaldent.treatment_plan_items where plan_id = :'plan5')
  and (select profesional_nombre from pascaldent.treatment_plans where id = :'plan5') = 'Dra. Marta'
  and pg_temp.err(format($q$select pascaldent.add_plan_items(%L, jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000a', 'origen_odontograma_id', 'e6000000-0000-0000-0000-000000000001')))$q$, :'plan5')) = '23505');
select pg_temp.como('e1000000-0000-0000-0000-000000000004');   -- recepción lee el ítem, sin nada clínico más
select pg_temp.check('odontograma: recepción y caja ven el presupuesto (diente y servicio) sin acceso a la historia',
  (select count(*) from pascaldent.treatment_plan_items where plan_id = :'plan5' and diente = 16) = 1
  and (select count(*) from pascaldent.odontogram_entries) = 0
  and (select count(*) from information_schema.columns where table_schema = 'pascaldent' and table_name = 'treatment_plan_items' and column_name in ('observacion', 'condition_code', 'diagnostico', 'condicion')) = 0);

-- ───────── Features: cada módulo se apaga en cascada ─────────
reset role;
select pg_temp.check('features: con «presupuestos» apagada en la clínica nada se lee ni escribe',
  (select count(*) from pascaldent.treatment_plans where clinic_id = :'M') > 0);
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values (:'M', 'presupuestos', false);
set local role authenticated;
select pg_temp.como('e1000000-0000-0000-0000-000000000001');   -- dueño
select pg_temp.check('features: presupuestos apagado -> sin lectura de servicios, planes ni convenios (dependen de presupuestos) y sin funciones',
  (select count(*) from pascaldent.services) = 0 and (select count(*) from pascaldent.treatment_plans) = 0 and (select count(*) from pascaldent.agreements) = 0
  and pg_temp.err(format($q$select pascaldent.create_treatment_plan(%L, jsonb_build_object('items', jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000a'))))$q$, :'P')) = '42501'
  and pg_temp.err($q$insert into pascaldent.services (clinic_id, nombre, precio_base) values (current_setting('t.m')::uuid, 'Apagado', 1)$q$) = '42501');
reset role;
update pascaldent.clinic_features set enabled = true where clinic_id = :'M' and feature_code = 'presupuestos';
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values (:'M', 'convenios', false);
set local role authenticated;
select pg_temp.como('e1000000-0000-0000-0000-000000000006');   -- admin
select pg_temp.check('features: convenios apagado -> los convenios se ocultan pero servicios y presupuestos siguen',
  (select count(*) from pascaldent.agreements) = 0 and (select count(*) from pascaldent.services) = 6 and (select count(*) from pascaldent.treatment_plans) > 0
  and pg_temp.err(format($q$select pascaldent.create_treatment_plan(%L, jsonb_build_object('agreement_id', 'e4000000-0000-0000-0000-000000000001', 'items', jsonb_build_array(jsonb_build_object('service_id', 'e3000000-0000-0000-0000-00000000000a'))))$q$, :'P')) = '42501:sin_convenios');
reset role;
delete from pascaldent.clinic_features where clinic_id = :'M' and feature_code in ('presupuestos', 'convenios');

-- ───────── Auditoría ─────────
select pg_temp.check('auditoría: crear, estados, ítems, aceptación y precios quedaron en audit_log',
  (select count(distinct action) from pascaldent.audit_log where clinic_id = :'M' and action in
    ('presupuesto.crear', 'presupuesto.presentado', 'presupuesto.aceptado', 'presupuesto.anulado', 'presupuesto.aceptacion', 'presupuesto.item_agregar',
     'presupuesto.item_anulado', 'presupuesto.item_realizado', 'presupuesto.terminado', 'presupuesto.en_curso', 'convenio.crear', 'convenio.precio.crear', 'convenio.paciente.crear', 'servicio.crear', 'servicio.inactivar')) = 15
  and (select count(*) from pascaldent.treatment_plan_events where plan_id = :'plan1') >= 7);
select pg_temp.check('auditoría: el audit_log no guarda contenido clínico (solo identificadores y montos)',
  (select count(*) from pascaldent.audit_log where table_name in ('treatment_plans', 'treatment_plan_items') and (new_data::text ilike '%observaci%' or new_data::text ilike '%caries%')) = 0);

-- ───────── Bucket propio de las firmas de presupuestos ─────────
select pg_temp.check('bucket: existe, es privado y acepta PNG y PDF de hasta 3 MB',
  (select (public, allowed_mime_types, file_size_limit) = (false, array['image/png', 'application/pdf'], 3145728::bigint) from storage.buckets where id = 'pascaldent-presupuestos'));
set local role authenticated;
select pg_temp.como('e1000000-0000-0000-0000-000000000004');   -- recepción
select pg_temp.check('bucket: recepción sube la firma del presupuesto a la carpeta de su clínica',
  pg_temp.err($q$insert into storage.objects (bucket_id, name) values ('pascaldent-presupuestos', 'e0e0e0e0-0000-0000-0000-00000000000e/e2000000-0000-0000-0000-000000000001/p1-firma.png')$q$) = 'ok');
select pg_temp.check('bucket: recepción no sube a la carpeta de otra clínica',
  pg_temp.err($q$insert into storage.objects (bucket_id, name) values ('pascaldent-presupuestos', 'f0f0f0f0-0000-0000-0000-00000000000f/x.png')$q$) = '42501'
  and (select count(*) from storage.objects where bucket_id = 'pascaldent-presupuestos') = 1);
select pg_temp.check('bucket: la firma no se edita ni se borra',
  pg_temp.err($q$delete from storage.objects$q$) = 'ok' and pg_temp.err($q$update storage.objects set name = 'e0e0e0e0-0000-0000-0000-00000000000e/otro.png'$q$) = 'ok'
  and (select count(*) from storage.objects where name like '%p1-firma.png') = 1);
select pg_temp.como('e1000000-0000-0000-0000-000000000005');   -- caja lee, no sube
select pg_temp.check('bucket: caja tampoco sube al bucket de consentimientos',
  pg_temp.err($q$insert into storage.objects (bucket_id, name) values ('pascaldent-firmas', 'e0e0e0e0-0000-0000-0000-00000000000e/x.png')$q$) = '42501');
select pg_temp.check('bucket: caja lee pero no sube', (select count(*) from storage.objects where bucket_id = 'pascaldent-presupuestos') = 1
  and pg_temp.err($q$insert into storage.objects (bucket_id, name) values ('pascaldent-presupuestos', 'e0e0e0e0-0000-0000-0000-00000000000e/c.png')$q$) = '42501');
select pg_temp.como('e1000000-0000-0000-0000-000000000003');   -- asistente
select pg_temp.check('bucket: el asistente no lee ni sube', (select count(*) from storage.objects where bucket_id = 'pascaldent-presupuestos') = 0
  and pg_temp.err($q$insert into storage.objects (bucket_id, name) values ('pascaldent-presupuestos', 'e0e0e0e0-0000-0000-0000-00000000000e/a.png')$q$) = '42501');
select pg_temp.como('f1000000-0000-0000-0000-000000000001');
select pg_temp.check('bucket: otra clínica no ve las firmas de M', (select count(*) from storage.objects where bucket_id = 'pascaldent-presupuestos') = 0);

-- ───────── Modelo listo para F3-2 ─────────
reset role;
select pg_temp.check('F3-2: cada ítem tiene su total y llaves compuestas (id, plan, clínica) para repartir un pago',
  exists (select 1 from pg_constraint where conname = 'items_llave_plan' and conrelid = 'pascaldent.treatment_plan_items'::regclass)
  and (select data_type from information_schema.columns where table_schema = 'pascaldent' and table_name = 'treatment_plan_items' and column_name = 'total') = 'bigint');

rollback;
