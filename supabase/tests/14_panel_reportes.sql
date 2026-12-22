-- Prueba del panel de inicio y los reportes (F4-1): aislamiento entre clínicas, bloques según rol y feature (ausentes, no en cero),
-- bordes de medianoche en Colombia, cuadre de cartera con accounts_receivable y de recaudo con collection_report, presupuestos con
-- versiones y anon sin acceso.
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
-- Instante de una fecha (relativa a hoy) y hora de Colombia.
create function pg_temp.co(p_dias int, p_hora text) returns timestamptz language sql stable as $$
  select (((now() at time zone 'America/Bogota')::date + p_dias) + p_hora::time) at time zone 'America/Bogota' $$;
create function pg_temp.claves(j jsonb) returns text language sql immutable as $$
  select coalesce(string_agg(k, ',' order by k), '') from jsonb_object_keys(j) k $$;

\set C 'e0e0e0e0-0000-0000-0000-00000000000e'
\set D 'f0f0f0f0-0000-0000-0000-00000000000f'
\set OWNER 'e1000000-0000-0000-0000-000000000001'
\set PROF 'e1000000-0000-0000-0000-000000000002'
\set ASIST 'e1000000-0000-0000-0000-000000000003'
\set RECEP 'e1000000-0000-0000-0000-000000000004'
\set CAJA 'e1000000-0000-0000-0000-000000000005'
\set ADMIN 'e1000000-0000-0000-0000-000000000006'
\set OWNERD 'f1000000-0000-0000-0000-000000000001'
\set NADIE 'f1000000-0000-0000-0000-000000000009'
\set P1 'e2000000-0000-0000-0000-000000000001'
\set P2 'e2000000-0000-0000-0000-000000000002'
\set PD 'f2000000-0000-0000-0000-000000000001'
\set S1 'e3000000-0000-0000-0000-00000000000a'
\set S2 'e3000000-0000-0000-0000-00000000000b'
\set B 'e4000000-0000-0000-0000-000000000001'
\set BD 'f4000000-0000-0000-0000-000000000001'
\set PR1 'e5000000-0000-0000-0000-000000000001'
\set PR2 'e5000000-0000-0000-0000-000000000002'
\set PRD 'f5000000-0000-0000-0000-000000000001'

insert into auth.users (id, email) values
  (:'OWNER', 'owner-e@test'), (:'PROF', 'prof-e@test'), (:'ASIST', 'asist-e@test'), (:'RECEP', 'recep-e@test'),
  (:'CAJA', 'caja-e@test'), (:'ADMIN', 'admin-e@test'), (:'OWNERD', 'owner-f@test'), (:'NADIE', 'nadie-f@test');
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select :'C', 'Clínica E', 'clinica-e', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select :'D', 'Clínica F', 'clinica-f', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select u.uid::uuid, u.clinic::uuid, r.id, u.nombre
from (values
  (:'OWNER', :'C', 'owner', 'Dueño E'), (:'PROF', :'C', 'profesional', 'Dra. E'), (:'ASIST', :'C', 'asistente', 'Asistente E'),
  (:'RECEP', :'C', 'recepcion', 'Recepción E'), (:'CAJA', :'C', 'caja', 'Caja E'), (:'ADMIN', :'C', 'admin', 'Admin E'),
  (:'OWNERD', :'D', 'owner', 'Dueño F')) as u(uid, clinic, rol, nombre)
join pascaldent.roles r on r.code = u.rol and r.clinic_id is null;

-- ───────── Clínica nueva: primeros pasos ─────────
set local role authenticated;
select pg_temp.como(:'OWNER');
select pg_temp.check('clínica nueva: los pasos dicen que no hay nada todavía',
  pascaldent.home_summary() -> 'pasos' = '{"profesionales": false, "servicios": false, "pacientes": false, "citas": false}'::jsonb);
reset role;

insert into pascaldent.branches (id, clinic_id, name) values (:'B', :'C', 'Sede'), (:'BD', :'D', 'Sede');
insert into pascaldent.professionals (id, clinic_id, profile_id, nombre) values
  (:'PR1', :'C', :'PROF', 'Dra. Ana'), (:'PR2', :'C', null, 'Dr. Beto'), (:'PRD', :'D', null, 'Dr. de F');
insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos, telefono_movil) values
  (:'P1', :'C', 'CC', '81111111', 'Ana', 'Pérez', '3001112233'),
  (:'P2', :'C', 'CC', '82222222', 'Luis', 'Gómez', '3002223344'),
  (:'PD', :'D', 'CC', '83333333', 'Eva', 'Otra', '3003334455');
insert into pascaldent.services (id, clinic_id, nombre, precio_base) values
  (:'S1', :'C', 'Resina compuesta', 100000), (:'S2', :'C', 'Limpieza profunda', 50000),
  ('f3000000-0000-0000-0000-00000000000a', :'D', 'Servicio de F', 70000);

-- Citas. Hoy: 00:01 (PR1, atendida) y 23:59 (PR2, agendada). Ayer 23:59 y mañana 00:01 no son de hoy. Hace 10 días: la mezcla del reporte.
insert into pascaldent.appointments (clinic_id, branch_id, professional_id, patient_id, inicio, fin, estado, sobrecupo, motivo_cancelacion)
select :'C', :'B', x.pr::uuid, :'P1', pg_temp.co(x.d, x.h), pg_temp.co(x.d, x.h) + interval '1 minute', x.e, true, case when x.e = 'cancelada' then 'No puede' end
from (values
  (:'PR1', 0, '00:01', 'atendida'), (:'PR2', 0, '23:59', 'agendada'),
  (:'PR1', -1, '23:59', 'atendida'), (:'PR1', 1, '00:01', 'agendada'), (:'PR2', 1, '09:00', 'confirmada'), (:'PR2', 1, '10:00', 'agendada'),
  (:'PR1', -10, '08:00', 'atendida'), (:'PR1', -10, '09:00', 'no_asistio'), (:'PR1', -10, '10:00', 'cancelada'),
  (:'PR1', -10, '11:00', 'agendada'), (:'PR1', -10, '12:00', 'reprogramada'), (:'PR1', -10, '13:00', 'atendida'),
  (:'PR2', -10, '08:00', 'cancelada')) as x(pr, d, h, e);
insert into pascaldent.appointments (clinic_id, branch_id, professional_id, patient_id, inicio, fin, sobrecupo)
values (:'D', :'BD', :'PRD', :'PD', pg_temp.co(0, '23:58'), pg_temp.co(0, '23:58') + interval '1 minute', true);

set local role authenticated;
-- ───────── Presupuestos ─────────
select pg_temp.como(:'RECEP');
-- A: aceptado (100.000 + 2 × 50.000), sin profesional. B: con profesional PR2 (queda un ítem pendiente). V: presentado, versión 2 aceptada. R: rechazado.
-- W: presentado esperando respuesta (vence en 3 días). X: presentado, vence en 20 días. Z: borrador.
select pascaldent.create_treatment_plan(:'P1', jsonb_build_object('items', jsonb_build_array(
  jsonb_build_object('service_id', :'S1', 'cantidad', 1), jsonb_build_object('service_id', :'S2', 'cantidad', 2)))) as pa \gset
select pascaldent.create_treatment_plan(:'P2', jsonb_build_object('professional_id', :'PR2', 'items', jsonb_build_array(jsonb_build_object('service_id', :'S1', 'cantidad', 1), jsonb_build_object('service_id', :'S2', 'cantidad', 1)))) as pb \gset
select pascaldent.create_treatment_plan(:'P2', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('service_id', :'S2', 'cantidad', 1)))) as pv \gset
select pascaldent.create_treatment_plan(:'P2', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('service_id', :'S2', 'cantidad', 1)))) as pr \gset
select pascaldent.create_treatment_plan(:'P2', jsonb_build_object('vigencia_hasta', pascaldent.hoy_co() + 3, 'items', jsonb_build_array(jsonb_build_object('service_id', :'S2', 'cantidad', 1)))) as pw \gset
select pascaldent.create_treatment_plan(:'P2', jsonb_build_object('vigencia_hasta', pascaldent.hoy_co() + 20, 'items', jsonb_build_array(jsonb_build_object('service_id', :'S2', 'cantidad', 1)))) as px \gset
select pascaldent.create_treatment_plan(:'P2', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('service_id', :'S2', 'cantidad', 1)))) as pz \gset
select pascaldent.accept_treatment_plan(:'pa', jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(:'pa')));
select pascaldent.accept_treatment_plan(:'pb', jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(:'pb')));
select pascaldent.set_plan_status(:'pv', 'presentado');
select pascaldent.new_plan_version(:'pv') as pv2 \gset
select pascaldent.set_plan_status(:'pv2', 'presentado');
select pg_temp.check('dos versiones presentadas del mismo presupuesto cuentan como una',
  (pascaldent.home_summary() #>> '{presupuestos,esperando_respuesta}')::int = 1);
select pascaldent.accept_treatment_plan(:'pv2', jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(:'pv2')));
select pascaldent.set_plan_status(:'pr', 'presentado');
select pascaldent.set_plan_status(:'pr', 'rechazado', 'Muy costoso');
select pascaldent.set_plan_status(:'pw', 'presentado');
select pascaldent.set_plan_status(:'px', 'presentado');
select id as a1 from pascaldent.treatment_plan_items where plan_id = :'pa' and orden = 1 \gset
select id as a2 from pascaldent.treatment_plan_items where plan_id = :'pa' and orden = 2 \gset
select id as b1 from pascaldent.treatment_plan_items where plan_id = :'pb' and orden = 1 \gset

-- ───────── Realizado ─────────
select pg_temp.como(:'PROF');
select pascaldent.mark_plan_item_done(:'a1');
select pg_temp.como(:'ADMIN');
select pascaldent.mark_plan_item_done(:'b1');
select pascaldent.mark_plan_item_done(:'a2');

-- ───────── Cobros ─────────
select pg_temp.como(:'CAJA');
select pascaldent.open_cash_session(10000);
select pascaldent.register_payment(:'P1', '[{"medio":"efectivo","monto":30000}]', null, 'panel-pago-0001') ->> 'payment_id' as pago1 \gset
select pascaldent.register_payment(:'P1', '[{"medio":"efectivo","monto":7000}]', null, 'panel-pago-0002') ->> 'payment_id' as pago_ayer \gset
select pascaldent.register_payment(:'P1', '[{"medio":"efectivo","monto":5000}]', null, 'panel-pago-0003') ->> 'payment_id' as pago_0001 \gset
select pascaldent.register_payment(:'P1', '[{"medio":"efectivo","monto":1000}]', null, 'panel-pago-0007') ->> 'payment_id' as pago_mes_ant \gset
select pascaldent.register_payment(:'P1', '[{"medio":"transferencia","monto":20000,"referencia":"TRX-1"}]', null, 'panel-pago-0004');
select pascaldent.add_cash_movement('ingreso', 999, 'Ingreso anotado a mano', 'efectivo', 'panel-mov-0001');
select pascaldent.add_cash_movement('egreso', 111, 'Egreso anotado a mano', 'efectivo', 'panel-mov-0002');
select pg_temp.como(:'RECEP');
select pascaldent.open_cash_session(0);
select pascaldent.register_payment(:'P1', '[{"medio":"efectivo","monto":4000}]', null, 'panel-pago-0005');
select pg_temp.como(:'ADMIN');
select pascaldent.open_cash_session(0);
select pascaldent.register_payment(:'P1', '[{"medio":"efectivo","monto":3000}]', null, 'panel-pago-0006') ->> 'payment_id' as pago_anular \gset
select pascaldent.void_payment(:'pago_anular', 'Cobro equivocado');
select pg_temp.como(:'CAJA');
select pascaldent.create_installments(:'pb', '{"cuotas":2}') as inst \gset

-- Se simula el paso del tiempo (solo el superusuario puede saltarse la inmutabilidad en la prueba).
reset role;
alter table pascaldent.cash_movements disable trigger movements_inmutable;
update pascaldent.cash_movements set created_at = pg_temp.co(-1, '23:59') where payment_id = :'pago_ayer';
update pascaldent.cash_movements set created_at = pg_temp.co(0, '00:01') where payment_id = :'pago_0001';
-- El primer día del mes anterior entra siempre en el «mismo tramo».
update pascaldent.cash_movements set created_at = (date_trunc('month', pascaldent.hoy_co()) - interval '1 month' + interval '10 hours') at time zone 'America/Bogota' where payment_id = :'pago_mes_ant';
alter table pascaldent.cash_movements enable trigger movements_inmutable;
alter table pascaldent.installments disable trigger installments_inmutable;
update pascaldent.installments set fecha_vencimiento = pascaldent.hoy_co() - 5 where installment_plan_id = :'inst' and numero = 1;
alter table pascaldent.installments enable trigger installments_inmutable;
set local role authenticated;

-- ───────── Panel: dueño ─────────
select pg_temp.como(:'OWNER');
select pascaldent.home_summary() as h \gset
select pg_temp.check('dueño: todos los bloques', pg_temp.claves(:'h') = 'agenda,caja,cartera,fecha,mes,pasos,presupuestos');
select pg_temp.check('agenda de hoy con bordes de medianoche de Colombia: 00:01 y 23:59 sí; ayer 23:59 y mañana 00:01 no; nada de otra clínica',
  (:'h'::jsonb #>> '{agenda,total}')::int = 2 and :'h'::jsonb #> '{agenda,por_estado}' = '{"atendida": 1, "agendada": 1}'::jsonb
  and jsonb_array_length(:'h'::jsonb #> '{agenda,proximas}') = 1 and :'h'::jsonb #>> '{agenda,proximas,0,hora}' = '23:59'
  and :'h'::jsonb #>> '{agenda,proximas,0,profesional}' = 'Dr. Beto' and :'h'::jsonb #>> '{agenda,proximas,0,paciente}' = 'Ana Pérez');
select pg_temp.check('mañana sin confirmar: solo las agendadas (no la confirmada)', (:'h'::jsonb #>> '{agenda,manana_sin_confirmar}')::int = 2);
select pg_temp.check('recaudo de hoy: 30.000 + 5.000 (00:01) + 20.000 + 4.000; sin ayer 23:59, sin el anulado, sin manuales ni base',
  (:'h'::jsonb #>> '{caja,recaudo_hoy}')::bigint = 59000);
select pg_temp.check('recaudo de hoy cuadra con collection_report sin los movimientos manuales',
  (:'h'::jsonb #>> '{caja,recaudo_hoy}')::bigint = (select sum(case when tipo = 'ingreso' then monto else -monto end)
    from pascaldent.collection_report(pascaldent.hoy_co(), pascaldent.hoy_co()) where origen <> 'manual'));
select pg_temp.check('pagos por verificar y caja del dueño sin abrir',
  (:'h'::jsonb #>> '{caja,por_verificar,cantidad}')::int = 1 and (:'h'::jsonb #>> '{caja,por_verificar,total}')::bigint = 20000
  and (:'h'::jsonb #>> '{caja,caja_abierta}')::boolean = false and (:'h'::jsonb #>> '{caja,solo_mi_caja}')::boolean = false);
select pg_temp.check('cartera cuadra con accounts_receivable (deuda, pacientes y cuotas vencidas)',
  (select (:'h'::jsonb #>> '{cartera,deuda_total}')::bigint = sum(deuda)
      and (:'h'::jsonb #>> '{cartera,pacientes_con_deuda}')::int = count(*) filter (where deuda > 0)
      and (:'h'::jsonb #>> '{cartera,cuotas_vencidas}')::int = sum(cuotas_vencidas)
      and (:'h'::jsonb #>> '{cartera,valor_vencido}')::bigint = sum(valor_vencido)
   from pascaldent.accounts_receivable())
  and (:'h'::jsonb #>> '{cartera,cuotas_vencidas}')::int = 1 and (:'h'::jsonb #>> '{cartera,valor_vencido}')::bigint = 75000);
select pg_temp.check('presupuestos esperando respuesta y por vencer en 7 días',
  :'h'::jsonb -> 'presupuestos' = '{"esperando_respuesta": 2, "por_vencer": 1}'::jsonb);
select pg_temp.check('mes: recaudo del mes y el mismo tramo del mes anterior',
  (:'h'::jsonb #>> '{mes,recaudo}')::bigint = 59000 + case when extract(day from pascaldent.hoy_co()) > 1 then 7000 else 0 end
  and (:'h'::jsonb #>> '{mes,recaudo_anterior}')::bigint = 1000
  and (:'h'::jsonb #>> '{mes,pacientes_nuevos}')::int = 2
  and (:'h'::jsonb #>> '{mes,anterior_desde}')::date = (date_trunc('month', pascaldent.hoy_co()) - interval '1 month')::date
  and (:'h'::jsonb #>> '{mes,anterior_hasta}')::date < date_trunc('month', pascaldent.hoy_co())::date);
select pg_temp.check('pasos completos', :'h'::jsonb -> 'pasos' = '{"profesionales": true, "servicios": true, "pacientes": true, "citas": true}'::jsonb);

-- ───────── Panel: otros roles ─────────
select pg_temp.como(:'ADMIN');
select pg_temp.check('admin: los mismos bloques que el dueño, con su caja abierta',
  pg_temp.claves(pascaldent.home_summary()) = 'agenda,caja,cartera,fecha,mes,pasos,presupuestos'
  and (pascaldent.home_summary() #>> '{caja,caja_abierta}')::boolean);
select pg_temp.como(:'RECEP');
select pascaldent.home_summary() as h \gset
select pg_temp.check('recepción: sin cartera ni mes; ve solo el recaudo de su caja y no confirma pagos',
  pg_temp.claves(:'h') = 'agenda,caja,fecha,pasos,presupuestos' and (:'h'::jsonb #>> '{caja,recaudo_hoy}')::bigint = 4000
  and (:'h'::jsonb #>> '{caja,solo_mi_caja}')::boolean and not (:'h'::jsonb -> 'caja') ? 'por_verificar'
  and pg_temp.claves(:'h'::jsonb -> 'pasos') = 'citas,pacientes');
select pg_temp.como(:'PROF');
select pascaldent.home_summary() as h \gset
select pg_temp.check('profesional: solo sus citas; sin caja, cartera, mes ni pasos',
  pg_temp.claves(:'h') = 'agenda,fecha,presupuestos' and (:'h'::jsonb #>> '{agenda,solo_mias}')::boolean and not (:'h'::jsonb #>> '{agenda,sin_profesional}')::boolean
  and (:'h'::jsonb #>> '{agenda,total}')::int = 1 and jsonb_array_length(:'h'::jsonb #> '{agenda,proximas}') = 0
  and (:'h'::jsonb #>> '{agenda,manana_sin_confirmar}')::int = 1);
select pg_temp.como(:'ASIST');
select pg_temp.check('asistente: solo la agenda', pg_temp.claves(pascaldent.home_summary()) = 'agenda,fecha');
select pg_temp.como(:'CAJA');
select pascaldent.home_summary() as h \gset
select pg_temp.check('caja: caja con pagos por verificar, cartera y presupuestos; sin agenda ni mes',
  pg_temp.claves(:'h') = 'caja,cartera,fecha,presupuestos' and (:'h'::jsonb #>> '{caja,recaudo_hoy}')::bigint = 59000 and (:'h'::jsonb -> 'caja') ? 'por_verificar');
select pg_temp.como(:'OWNERD');
select pascaldent.home_summary() as h \gset
select pg_temp.check('otra clínica: solo lo suyo',
  (:'h'::jsonb #>> '{agenda,total}')::int = 1 and (:'h'::jsonb #>> '{caja,recaudo_hoy}')::bigint = 0 and (:'h'::jsonb #>> '{cartera,deuda_total}')::bigint = 0
  and (:'h'::jsonb #>> '{presupuestos,esperando_respuesta}')::int = 0 and (:'h'::jsonb #>> '{mes,pacientes_nuevos}')::int = 1);
select pg_temp.como(:'NADIE');
select pg_temp.check('sin clínica no hay resumen', pg_temp.err('select pascaldent.home_summary()') = '42501:sin_permiso');

-- ───────── Reportes ─────────
select pg_temp.como(:'OWNER');
select pg_temp.check('producción: por quien marcó si es profesional; si no, el del presupuesto; si no, sin profesional',
  (select string_agg(profesional || ':' || items || ':' || valor, ' | ' order by profesional) from pascaldent.report_production(pascaldent.hoy_co(), pascaldent.hoy_co()))
  = 'Dr. Beto:1:100000 | Dra. Ana:1:100000 | Sin profesional:1:100000');
select pg_temp.check('servicios: cantidad y valor',
  (select string_agg(servicio || ':' || cantidad || ':' || valor, ' | ' order by servicio) from pascaldent.report_services(pascaldent.hoy_co(), pascaldent.hoy_co()))
  = 'Limpieza profunda:2:100000 | Resina compuesta:2:200000');
select pg_temp.check('citas de hace 10 días: la base de inasistencia son las pasadas sin canceladas ni reprogramadas',
  (select (total, atendidas, canceladas, no_asistio, base_inasistencia, pct_inasistencia)::text
     from pascaldent.report_appointments(pascaldent.hoy_co() - 10, pascaldent.hoy_co() - 10) where professional_id = :'PR1') = '(6,2,1,1,4,25.0)'
  and (select (total, base_inasistencia, pct_inasistencia is null)::text
     from pascaldent.report_appointments(pascaldent.hoy_co() - 10, pascaldent.hoy_co() - 10) where professional_id = :'PR2') = '(1,0,t)');
select pg_temp.check('citas: el borde de medianoche usa el día de Colombia',
  (select sum(total) from pascaldent.report_appointments(pascaldent.hoy_co(), pascaldent.hoy_co())) = 2
  and (select sum(total) from pascaldent.report_appointments(pascaldent.hoy_co() - 1, pascaldent.hoy_co() - 1)) = 1
  and (select sum(total) from pascaldent.report_appointments(pascaldent.hoy_co() + 1, pascaldent.hoy_co() + 1)) = 3);
-- 7 presupuestos (V con dos versiones cuenta una vez). Presentados: A, B, V, R, W, X = 6. Aceptados: A (200.000), B (150.000), V (50.000).
select pg_temp.check('presupuestos sin contar dos veces las versiones',
  (select (creados, presentados, aceptados, rechazados, valor_aceptado, tasa_aceptacion)::text from pascaldent.report_plans(pascaldent.hoy_co(), pascaldent.hoy_co()))
  = '(7,6,3,1,400000,50.0)');
select pg_temp.check('rango sin datos: cero presupuestos y tasa nula',
  (select (creados, valor_aceptado, tasa_aceptacion is null)::text from pascaldent.report_plans(pascaldent.hoy_co() - 30, pascaldent.hoy_co() - 20)) = '(0,0,t)');
select pg_temp.check('rango obligatorio, en orden y de hasta un año',
  pg_temp.err('select * from pascaldent.report_plans(null, current_date)') = '23514:fechas_invalidas'
  and pg_temp.err('select * from pascaldent.report_production(current_date, current_date - 1)') = '23514:fechas_invalidas'
  and pg_temp.err('select * from pascaldent.report_services(current_date - 400, current_date)') = '23514:rango_largo'
  and pg_temp.err('select * from pascaldent.report_appointments(current_date - 366, current_date)') = 'ok');

-- Bordes de medianoche de lo realizado.
reset role;
alter table pascaldent.treatment_plan_items disable trigger plan_items_before_write;
update pascaldent.treatment_plan_items set realizado_en = pg_temp.co(-1, '23:59') where id = :'a1';
update pascaldent.treatment_plan_items set realizado_en = pg_temp.co(0, '00:01') where id = :'b1';
alter table pascaldent.treatment_plan_items enable trigger plan_items_before_write;
set local role authenticated;
select pg_temp.como(:'ADMIN');
select pg_temp.check('producción: 23:59 es de ayer y 00:01 es de hoy',
  (select sum(items) from pascaldent.report_production(pascaldent.hoy_co(), pascaldent.hoy_co())) = 2
  and (select sum(items) from pascaldent.report_production(pascaldent.hoy_co() - 1, pascaldent.hoy_co() - 1)) = 1);

select pg_temp.como(:'OWNERD');
select pg_temp.check('reportes de otra clínica: vacíos',
  (select count(*) from pascaldent.report_production(pascaldent.hoy_co() - 30, pascaldent.hoy_co())) = 0
  and (select count(*) from pascaldent.report_services(pascaldent.hoy_co() - 30, pascaldent.hoy_co())) = 0
  and (select sum(total) from pascaldent.report_appointments(pascaldent.hoy_co() - 30, pascaldent.hoy_co())) = 1
  and (select creados from pascaldent.report_plans(pascaldent.hoy_co() - 30, pascaldent.hoy_co())) = 0);

do $$
declare u text;
begin
  foreach u in array array['e1000000-0000-0000-0000-000000000002', 'e1000000-0000-0000-0000-000000000003', 'e1000000-0000-0000-0000-000000000004', 'e1000000-0000-0000-0000-000000000005'] loop
    perform pg_temp.como(u);
    perform pg_temp.check('reportes: rechazados para profesional, asistente, recepción y caja (' || right(u, 1) || ')',
      pg_temp.err('select * from pascaldent.report_production(current_date, current_date)') = '42501:sin_permiso'
      and pg_temp.err('select * from pascaldent.report_services(current_date, current_date)') = '42501:sin_permiso'
      and pg_temp.err('select * from pascaldent.report_appointments(current_date, current_date)') = '42501:sin_permiso'
      and pg_temp.err('select * from pascaldent.report_plans(current_date, current_date)') = '42501:sin_permiso');
  end loop;
end $$;

-- ───────── Features apagadas ─────────
reset role;
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values (:'C', 'agenda', false);
set local role authenticated;
select pg_temp.como(:'OWNER');
select pg_temp.check('sin agenda: no hay bloque ni paso de citas, y el reporte de citas se rechaza',
  pg_temp.claves(pascaldent.home_summary()) = 'caja,cartera,fecha,mes,pasos,presupuestos'
  and pg_temp.claves(pascaldent.home_summary() -> 'pasos') = 'pacientes,servicios'
  and pg_temp.err('select * from pascaldent.report_appointments(current_date, current_date)') = '42501:modulo_apagado');
reset role;
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values (:'C', 'caja', false), (:'C', 'presupuestos', false);
set local role authenticated;
select pg_temp.check('sin caja ni presupuestos: sin caja, cartera ni presupuestos; el mes no trae recaudo',
  pg_temp.claves(pascaldent.home_summary()) = 'fecha,mes,pasos'
  and not (pascaldent.home_summary() -> 'mes') ? 'recaudo' and (pascaldent.home_summary() -> 'mes') ? 'pacientes_nuevos'
  and pg_temp.err('select * from pascaldent.report_production(current_date, current_date)') = '42501:modulo_apagado'
  and pg_temp.err('select * from pascaldent.report_plans(current_date, current_date)') = '42501:modulo_apagado');
reset role;
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values (:'C', 'reportes', false);
set local role authenticated;
select pg_temp.check('sin reportes: el panel no trae el mes y los reportes se rechazan',
  not pascaldent.home_summary() ? 'mes' and pg_temp.err('select * from pascaldent.report_services(current_date, current_date)') = '42501:sin_permiso');

-- ───────── anon ─────────
reset role;
select pg_temp.check('anon no ejecuta nada del panel ni de los reportes; las funciones internas no las ejecuta nadie de la app',
  not exists (select 1 from pg_proc p where p.pronamespace = 'pascaldent'::regnamespace
    and p.proname in ('home_summary', 'report_production', 'report_services', 'report_appointments', 'report_plans', '_recaudo_neto', '_reporte_actor')
    and (has_function_privilege('anon', p.oid, 'execute') or not p.prosecdef or not coalesce(p.proconfig::text ilike '%search_path=pascaldent, pg_temp%', false)))
  and not has_function_privilege('authenticated', 'pascaldent._recaudo_neto(uuid, date, date, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'pascaldent._reporte_actor(text, date, date)', 'execute'));

rollback;
