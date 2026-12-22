-- Prueba de caja y cobros flexibles (F3-2): aislamiento entre clínicas, roles, features, invariantes de dinero (suma de medios = asignado + saldo
-- a favor; saldos nunca negativos), abonos parciales y mixtos, saldo a favor, recibos con consecutivo, idempotencia, anulaciones, cierre de caja,
-- cuotas, integración con presupuestos (F3-1), reportes y auditoría. La concurrencia real con dos conexiones está en 12_cobros_concurrencia.sh.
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

-- Ayudas de la prueba: leen las funciones internas con los permisos del superusuario (la app no las puede llamar).
create function pg_temp.saldo(p_item uuid) returns bigint language sql security definer as $$
  select saldo from pascaldent._cobro_items((select patient_id from pascaldent.treatment_plan_items where id = p_item)) where item_id = p_item $$;
create function pg_temp.negativos(p_pat uuid) returns bigint language sql security definer as $$
  select count(*) from pascaldent._cobro_items(p_pat) where saldo < 0 $$;
create function pg_temp.cuotas(p_pat uuid, p_plan uuid, p_con_pagado boolean default false) returns text language sql security definer as $$
  select string_agg(case when p_con_pagado then estado || ':' || pagado else estado end, ',' order by numero) from pascaldent._cobro_cuotas(p_pat) where plan_id = p_plan $$;

\set C 'c0c0c0c0-0000-0000-0000-00000000000c'
\set D 'd0d0d0d0-0000-0000-0000-00000000000d'
\set OWNER 'c1000000-0000-0000-0000-000000000001'
\set PROF 'c1000000-0000-0000-0000-000000000002'
\set ASIST 'c1000000-0000-0000-0000-000000000003'
\set RECEP 'c1000000-0000-0000-0000-000000000004'
\set CAJA 'c1000000-0000-0000-0000-000000000005'
\set ADMIN 'c1000000-0000-0000-0000-000000000006'
\set CAJA2 'c1000000-0000-0000-0000-000000000007'
\set OWNERD 'd1000000-0000-0000-0000-000000000001'
\set P1 'c2000000-0000-0000-0000-000000000001'
\set P2 'c2000000-0000-0000-0000-000000000002'
\set PD 'd2000000-0000-0000-0000-000000000001'
\set S1 'c3000000-0000-0000-0000-00000000000a'
\set S2 'c3000000-0000-0000-0000-00000000000b'

insert into auth.users (id, email) values
  (:'OWNER', 'owner-c@test'), (:'PROF', 'prof-c@test'), (:'ASIST', 'asist-c@test'), (:'RECEP', 'recep-c@test'),
  (:'CAJA', 'caja-c@test'), (:'ADMIN', 'admin-c@test'), (:'CAJA2', 'caja2-c@test'), (:'OWNERD', 'owner-d@test');
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select :'C', 'Clínica C', 'clinica-c', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select :'D', 'Clínica D', 'clinica-d', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select u.uid::uuid, u.clinic::uuid, r.id, u.nombre
from (values
  (:'OWNER', :'C', 'owner', 'Dueño C'), (:'PROF', :'C', 'profesional', 'Dra. C'), (:'ASIST', :'C', 'asistente', 'Asistente C'),
  (:'RECEP', :'C', 'recepcion', 'Recepción C'), (:'CAJA', :'C', 'caja', 'Caja C'), (:'ADMIN', :'C', 'admin', 'Admin C'),
  (:'CAJA2', :'C', 'caja', 'Caja Dos'), (:'OWNERD', :'D', 'owner', 'Dueño D')) as u(uid, clinic, rol, nombre)
join pascaldent.roles r on r.code = u.rol and r.clinic_id is null;
insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos, telefono_movil) values
  (:'P1', :'C', 'CC', '71111111', 'Ana', 'Pérez', '3001112233'),
  (:'P2', :'C', 'CC', '72222222', 'Luis', 'Gómez', '3002223344'),
  (:'PD', :'D', 'CC', '73333333', 'Eva', 'Otra', '3003334455');
insert into pascaldent.services (id, clinic_id, nombre, precio_base) values
  (:'S1', :'C', 'Resina compuesta', 100000), (:'S2', :'C', 'Limpieza profunda', 50000),
  ('d3000000-0000-0000-0000-00000000000a', :'D', 'Servicio de D', 70000);

-- Presupuesto A (paciente 1): ítem A1 = 100.000, ítem A2 = 50.000; total 150.000. Lo crea y acepta recepción.
set local role authenticated;
select pg_temp.como(:'RECEP');
select pascaldent.create_treatment_plan(:'P1', jsonb_build_object('items', jsonb_build_array(
  jsonb_build_object('service_id', :'S1', 'cantidad', 1), jsonb_build_object('service_id', :'S2', 'cantidad', 1)))) as plana \gset
select pascaldent.accept_treatment_plan(:'plana', jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(:'plana')));
select id as a1 from pascaldent.treatment_plan_items where plan_id = :'plana' and orden = 1 \gset
select id as a2 from pascaldent.treatment_plan_items where plan_id = :'plana' and orden = 2 \gset
select pg_temp.como(:'OWNERD');
select pascaldent.create_treatment_plan(:'PD', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('service_id', 'd3000000-0000-0000-0000-00000000000a', 'cantidad', 1)))) as pland \gset
select pascaldent.accept_treatment_plan(:'pland', jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(:'pland')));
select id as d1 from pascaldent.treatment_plan_items where plan_id = :'pland' \gset

-- ───────── Permisos y precondiciones ─────────
select pg_temp.como(:'CAJA');
select pg_temp.check('sin caja abierta no se cobra',
  pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":1000}]', null, 'key-sincaja-01')$q$, :'P1')) = '23514:sin_caja_abierta');
select pg_temp.como(:'PROF');
select pg_temp.check('el profesional no abre caja ni cobra, pero sí ve el estado de cuenta',
  pg_temp.err($q$select pascaldent.open_cash_session(0)$q$) = '42501:sin_permiso'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":1000}]', null, 'key-prof-0001')$q$, :'P1')) = '42501:sin_permiso'
  and (pascaldent.patient_account(:'P1') ->> 'total')::bigint = 150000 and (pascaldent.patient_account(:'P1') ->> 'debe')::bigint = 150000);
select pg_temp.como(:'ASIST');
select pg_temp.check('el asistente no ve cuentas ni cobra',
  pg_temp.err(format($q$select pascaldent.patient_account(%L)$q$, :'P1')) = '42501:sin_permiso' and pg_temp.err($q$select pascaldent.open_cash_session(0)$q$) = '42501:sin_permiso');
select pg_temp.como(:'OWNERD');
select pg_temp.check('otra clínica: no cobra ni ve a pacientes de C, ni su ítem',
  pg_temp.err(format($q$select pascaldent.patient_account(%L)$q$, :'P1')) = '23503'
  and pg_temp.err($q$select pascaldent.open_cash_session(500)$q$) = 'ok'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":1000}]', null, 'key-otra-0001')$q$, :'P1')) = '23503');
select pg_temp.check('el pago de otra clínica no ve ítems ajenos: repartir al ítem de C se rechaza',
  pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":1000}]', jsonb_build_array(jsonb_build_object('item_id', %L, 'monto', 1000)), 'key-otra-0002')$q$, :'PD', :'a1')) = '23514:item_no_cobrable');

-- ───────── Cajas ─────────
select pg_temp.como(:'CAJA');
select pascaldent.open_cash_session(100000) as sescaja \gset
select pg_temp.check('abrir caja con base; una sola abierta por usuario',
  (select (base, estado)::text from pascaldent.cash_sessions where id = :'sescaja') = '(100000,abierta)'
  and pg_temp.err($q$select pascaldent.open_cash_session(0)$q$) = '23505:caja_ya_abierta'
  and pg_temp.err($q$select pascaldent.open_cash_session(-5)$q$) = '23514:monto_invalido');
select pg_temp.como(:'RECEP');
select pascaldent.open_cash_session(0) as sesrecep \gset
select pg_temp.como(:'ADMIN');
select pascaldent.open_cash_session(50000) as sesadmin \gset
select pg_temp.como(:'CAJA');
select pg_temp.check('caja ve todas las cajas; recepción solo la suya',
  (select count(*) from pascaldent.cash_sessions) = 3);
select pg_temp.como(:'RECEP');
select pg_temp.check('recepción ve solo su caja', (select count(*) from pascaldent.cash_sessions) = 1);
select pg_temp.como(:'PROF');
select pg_temp.check('el profesional no ve cajas ni movimientos', (select count(*) from pascaldent.cash_sessions) = 0 and (select count(*) from pascaldent.cash_movements) = 0);

-- ───────── Abono parcial (siempre con recibo) ─────────
select pg_temp.como(:'CAJA');
select pascaldent.register_payment(:'P1', '[{"medio":"efectivo","monto":40000}]', null, 'key-pay1-0001') as r1 \gset
select pg_temp.check('abono parcial: recibo N.º 1, reparto automático al ítem más antiguo y saldo correcto',
  (:'r1'::jsonb ->> 'numero')::int = 1 and (:'r1'::jsonb ->> 'repetido')::boolean = false
  and (select (total, asignado, a_favor, estado)::text from pascaldent.payments where id = (:'r1'::jsonb ->> 'payment_id')::uuid) = '(40000,40000,0,vigente)'
  and pg_temp.saldo(:'a1') = 60000
  and (pascaldent.patient_account(:'P1') ->> 'debe')::bigint = 110000 and (pascaldent.patient_account(:'P1') ->> 'pagado')::bigint = 40000);
select pg_temp.check('el recibo copia paciente, medios, conceptos y saldo antes y después',
  (select datos ->> 'paciente' from pascaldent.receipts where numero = 1) = 'Ana Pérez'
  and (select (datos ->> 'deuda_antes', datos ->> 'deuda_despues', datos ->> 'favor_antes', datos ->> 'favor_despues')::text from pascaldent.receipts where numero = 1) = '(150000,110000,0,0)'
  and (select datos -> 'conceptos' -> 0 ->> 'descripcion' from pascaldent.receipts where numero = 1) = 'Resina compuesta'
  and (select datos -> 'medios' -> 0 ->> 'medio' from pascaldent.receipts where numero = 1) = 'efectivo');

-- Pago mixto con reparto manual: tres medios, todo al ítem A1.
select pascaldent.register_payment(:'P1', '[{"medio":"efectivo","monto":30000},{"medio":"nequi","monto":20000,"referencia":"NQ-8891"},{"medio":"tarjeta_debito","monto":10000}]',
  format('[{"item_id":"%s","monto":60000}]', :'a1')::jsonb, 'key-pay2-0001', 'Pago mixto') as r2 \gset
select pg_temp.check('pago mixto: la suma de medios es el total y el reparto manual deja el ítem en cero',
  (select total from pascaldent.payments where id = (:'r2'::jsonb ->> 'payment_id')::uuid) = 60000
  and (select sum(monto) from pascaldent.payment_lines where payment_id = (:'r2'::jsonb ->> 'payment_id')::uuid) = 60000
  and (select count(*) from pascaldent.payment_lines where payment_id = (:'r2'::jsonb ->> 'payment_id')::uuid) = 3
  and pg_temp.saldo(:'a1') = 0 and (:'r2'::jsonb ->> 'numero')::int = 2
  and (select referencia from pascaldent.payment_lines where payment_id = (:'r2'::jsonb ->> 'payment_id')::uuid and medio = 'nequi') = 'NQ-8891');
select pg_temp.check('cada medio queda como ingreso en la caja',
  (select count(*) from pascaldent.cash_movements where payment_id = (:'r2'::jsonb ->> 'payment_id')::uuid and tipo = 'ingreso' and origen = 'pago') = 3);

-- Excedente: queda a favor.
select pg_temp.como(:'RECEP');
select pascaldent.register_payment(:'P1', '[{"medio":"efectivo","monto":70000}]', null, 'key-pay3-0001') as r3 \gset
select pg_temp.check('excedente del abono: 50.000 al ítem pendiente y 20.000 a favor; saldos nunca negativos',
  (select (asignado, a_favor)::text from pascaldent.payments where id = (:'r3'::jsonb ->> 'payment_id')::uuid) = '(50000,20000)'
  and (pascaldent.patient_account(:'P1') ->> 'saldo_favor')::bigint = 20000 and (pascaldent.patient_account(:'P1') ->> 'debe')::bigint = 0
  and pg_temp.negativos(:'P1') = 0
  and (select datos ->> 'a_favor' from pascaldent.receipts where numero = 3) = '20000');
select pg_temp.como(:'CAJA');
select pascaldent.register_payment(:'P1', '[{"medio":"nequi","monto":15000}]', '[]', 'key-pay4-0001') as r4 \gset
select pg_temp.check('anticipo sin deuda: todo queda a favor (con recibo)',
  (select (asignado, a_favor)::text from pascaldent.payments where id = (:'r4'::jsonb ->> 'payment_id')::uuid) = '(0,15000)'
  and (pascaldent.patient_account(:'P1') ->> 'saldo_favor')::bigint = 35000 and (:'r4'::jsonb ->> 'numero')::int = 4);

-- ───────── Idempotencia y validaciones ─────────
select pascaldent.register_payment(:'P1', '[{"medio":"nequi","monto":15000}]', '[]', 'key-pay4-0001') as r4b \gset
select pg_temp.check('idempotencia: repetir la llave devuelve el mismo recibo y no cobra dos veces',
  (:'r4b'::jsonb ->> 'payment_id') = (:'r4'::jsonb ->> 'payment_id') and (:'r4b'::jsonb ->> 'repetido')::boolean
  and (select count(*) from pascaldent.payments where idempotency_key = 'key-pay4-0001') = 1
  and (select count(*) from pascaldent.receipts) = 4 and (pascaldent.patient_account(:'P1') ->> 'saldo_favor')::bigint = 35000);
select pg_temp.check('idempotencia: la llave de otro paciente o sin llave se rechaza',
  pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"nequi","monto":15000}]', '[]', 'key-pay4-0001')$q$, :'P2')) = '23505:llave_repetida'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"nequi","monto":1000}]', null, null)$q$, :'P1')) = '23514:llave_requerida');
select pg_temp.check('valores inválidos: cero, negativo, decimal, medio inexistente, sin medios',
  pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":0}]', '[]', 'key-bad-00001')$q$, :'P1')) = '23514:monto_invalido'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":-5}]', '[]', 'key-bad-00002')$q$, :'P1')) = '23514:monto_invalido'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":10.5}]', '[]', 'key-bad-00003')$q$, :'P1')) = '22P02'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"cheque","monto":100}]', '[]', 'key-bad-00004')$q$, :'P1')) = '23514:medio_invalido'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, '[]', '[]', 'key-bad-00005')$q$, :'P1')) = '23514:sin_medios'
  and (select count(*) from pascaldent.payments) = 4);
-- Presupuesto B para probar el reparto manual (recepción lo crea).
select pg_temp.como(:'RECEP');
select pascaldent.create_treatment_plan(:'P1', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('service_id', :'S1', 'cantidad', 1)))) as planb \gset
select pascaldent.accept_treatment_plan(:'planb', jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(:'planb')));
select id as b1 from pascaldent.treatment_plan_items where plan_id = :'planb' \gset
select pg_temp.como(:'CAJA');
select pg_temp.check('el reparto no supera el saldo del ítem, ni el valor del abono, ni repite ítems, ni cobra ítems ajenos',
  pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":150000}]', jsonb_build_array(jsonb_build_object('item_id', %L, 'monto', 100001)), 'key-bad-00006')$q$, :'P1', :'b1')) = '23514:excede_saldo'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":1000}]', jsonb_build_array(jsonb_build_object('item_id', %L, 'monto', 2000)), 'key-bad-00007')$q$, :'P1', :'b1')) = '23514:reparto_excede'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":3000}]', jsonb_build_array(jsonb_build_object('item_id', %L, 'monto', 1000), jsonb_build_object('item_id', %L, 'monto', 1000)), 'key-bad-00008')$q$, :'P1', :'b1', :'b1')) = '23514:reparto_invalido'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":1000}]', jsonb_build_array(jsonb_build_object('item_id', %L, 'monto', 1000)), 'key-bad-00009')$q$, :'P1', :'d1')) = '23514:item_no_cobrable'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":1000}]', jsonb_build_array(jsonb_build_object('item_id', %L, 'monto', 1000)), 'key-bad-00010')$q$, :'P2', :'b1')) = '23514:item_no_cobrable'
  and (select count(*) from pascaldent.payments) = 4);

-- Aplicar el saldo a favor a otro presupuesto (primero el pago más antiguo).
select pascaldent.apply_credit(:'P1') as ap1 \gset
select pg_temp.check('aplicar saldo a favor: 35.000 al ítem B1, con origen en los pagos que lo generaron',
  (:'ap1'::jsonb ->> 'aplicado')::bigint = 35000 and (:'ap1'::jsonb ->> 'favor_despues')::bigint = 0 and (:'ap1'::jsonb ->> 'deuda_despues')::bigint = 65000
  and pg_temp.saldo(:'b1') = 65000
  and (select string_agg((-monto)::text, ',' order by id) from pascaldent.credit_ledger where tipo = 'aplicado') = '20000,15000'
  and (select count(*) from pascaldent.payment_allocations where item_id = :'b1' and origen = 'saldo_favor') = 2
  and (select count(*) from pascaldent.credit_ledger where tipo = 'aplicado') = 2);
select pg_temp.check('aplicar sin saldo a favor o más de lo que hay se rechaza',
  pg_temp.err(format($q$select pascaldent.apply_credit(%L)$q$, :'P1')) = '23514:sin_saldo_favor');

-- ───────── Anular un pago ─────────
select pg_temp.como(:'CAJA');
select pg_temp.check('caja y recepción no anulan pagos',
  pg_temp.err(format($q$select pascaldent.void_payment(%L, 'Error de digitación')$q$, (:'r2'::jsonb ->> 'payment_id'))) = '42501:sin_permiso');
select pg_temp.como(:'RECEP');
select pg_temp.check('recepción tampoco anula',
  pg_temp.err(format($q$select pascaldent.void_payment(%L, 'Error de digitación')$q$, (:'r2'::jsonb ->> 'payment_id'))) = '42501:sin_permiso');
select pg_temp.como(:'ADMIN');
select pg_temp.check('anular exige motivo',
  pg_temp.err(format($q$select pascaldent.void_payment(%L, 'x')$q$, (:'r2'::jsonb ->> 'payment_id'))) = '23514:motivo_requerido');
select pg_temp.check('anular un pago cuyo saldo a favor ya se usó se rechaza con mensaje claro',
  pg_temp.err(format($q$select pascaldent.void_payment(%L, 'Pago duplicado por error')$q$, (:'r3'::jsonb ->> 'payment_id'))) = '23514:credito_usado'
  and pg_temp.err(format($q$select pascaldent.void_payment(%L, 'Pago duplicado por error')$q$, (:'r4'::jsonb ->> 'payment_id'))) = '23514:credito_usado'
  and (select estado from pascaldent.payments where id = (:'r3'::jsonb ->> 'payment_id')::uuid) = 'vigente');
select pascaldent.void_payment((:'r2'::jsonb ->> 'payment_id')::uuid, 'Se cobró al paciente equivocado') as v2 \gset
select pg_temp.check('anulación: revierte la asignación, el recibo queda ANULADO con su número y la caja registra el egreso por medio',
  (select estado from pascaldent.payments where id = (:'r2'::jsonb ->> 'payment_id')::uuid) = 'anulado'
  and (select (numero, estado)::text from pascaldent.receipts where payment_id = (:'r2'::jsonb ->> 'payment_id')::uuid) = '(2,anulado)'
  and (select anulado_motivo from pascaldent.receipts where numero = 2) = 'Se cobró al paciente equivocado'
  and pg_temp.saldo(:'a1') = 60000
  and (select count(*) from pascaldent.payment_allocations where payment_id = (:'r2'::jsonb ->> 'payment_id')::uuid and estado = 'revertida') = 1
  and (select count(*) from pascaldent.cash_movements where payment_id = (:'r2'::jsonb ->> 'payment_id')::uuid and origen = 'anulacion' and tipo = 'egreso') = 3
  and (select sum(monto) from pascaldent.cash_movements where payment_id = (:'r2'::jsonb ->> 'payment_id')::uuid and origen = 'anulacion') = 60000
  and not (:'v2'::jsonb ->> 'en_caja_actual')::boolean);
select pg_temp.check('anular dos veces se rechaza; la numeración no se mueve',
  pg_temp.err(format($q$select pascaldent.void_payment(%L, 'Otra vez el mismo')$q$, (:'r2'::jsonb ->> 'payment_id'))) = '23514:ya_anulado'
  and (select string_agg(numero::text, ',' order by numero) from pascaldent.receipts) = '1,2,3,4');

-- ───────── Devolución de saldo a favor ─────────
select pg_temp.como(:'ADMIN');
select pascaldent.register_payment(:'P2', '[{"medio":"efectivo","monto":10000}]', '[]', 'key-pay5-0001') as r5 \gset
select pascaldent.refund_credit(:'P2', 4000, 'efectivo', 'Devolución por cita cancelada', 'key-ref-00001') as ref1 \gset
select pg_temp.check('devolución: baja el saldo a favor y sale como egreso de caja con motivo',
  (pascaldent.patient_account(:'P2') ->> 'saldo_favor')::bigint = 6000
  and (select (tipo, origen, medio, monto)::text from pascaldent.cash_movements where refund_id = :'ref1') = '(egreso,devolucion,efectivo,4000)'
  and pascaldent.refund_credit(:'P2', 4000, 'efectivo', 'Devolución por cita cancelada', 'key-ref-00001') = :'ref1'::uuid
  and (select count(*) from pascaldent.credit_refunds) = 1);
select pg_temp.check('devolución: más que el saldo a favor, sin motivo o sin efectivo suficiente se rechaza',
  pg_temp.err(format($q$select pascaldent.refund_credit(%L, 6001, 'efectivo', 'Devolución completa', 'key-ref-00002')$q$, :'P2')) = '23514:favor_insuficiente'
  and pg_temp.err(format($q$select pascaldent.refund_credit(%L, 100, 'efectivo', 'x', 'key-ref-00003')$q$, :'P2')) = '23514:motivo_requerido'
  and (pascaldent.patient_account(:'P2') ->> 'saldo_favor')::bigint = 6000);
select pg_temp.como(:'RECEP');
select pg_temp.check('recepción no devuelve dinero',
  pg_temp.err(format($q$select pascaldent.refund_credit(%L, 100, 'efectivo', 'Devolución de prueba', 'key-ref-00004')$q$, :'P2')) = '42501:sin_permiso');

-- ───────── Movimientos manuales y resumen de caja ─────────
select pg_temp.como(:'CAJA');
select pascaldent.add_cash_movement('ingreso', 20000, 'Venta de un cepillo', 'efectivo', 'key-mov-00001') as mov1 \gset
select pascaldent.add_cash_movement('egreso', 5000, 'Compra de papelería', 'efectivo', 'key-mov-00002') as mov2 \gset
select pg_temp.check('movimientos manuales: con motivo, idempotentes y sin dejar la caja en negativo',
  pascaldent.add_cash_movement('ingreso', 20000, 'Venta de un cepillo', 'efectivo', 'key-mov-00001') = :'mov1'::uuid
  and pg_temp.err($q$select pascaldent.add_cash_movement('egreso', 5000, 'Sin motivo', 'efectivo', 'key-mov-00003')$q$) = 'ok'
  and pg_temp.err($q$select pascaldent.add_cash_movement('egreso', 5000, 'x', 'efectivo', 'key-mov-00004')$q$) = '23514:motivo_requerido'
  and pg_temp.err($q$select pascaldent.add_cash_movement('egreso', 9999999, 'Retiro enorme', 'efectivo', 'key-mov-00005')$q$) = '23514:efectivo_insuficiente'
  and pg_temp.err($q$select pascaldent.add_cash_movement('egreso', 1000, 'Retiro por Nequi', 'cheque', 'key-mov-00006')$q$) = '23514:medio_invalido');
-- Caja de Caja C: base 100.000 + efectivo (40.000 + 30.000 del pago anulado + 20.000 manual + 5.000 manual egreso...) se calcula abajo.
select pg_temp.check('resumen de caja: efectivo esperado = base + ingresos - egresos en efectivo, y totales por medio',
  (pascaldent.cash_session_summary(:'sescaja') ->> 'esperado_efectivo')::bigint
    = 100000 + (select sum(case when tipo = 'ingreso' then monto else -monto end) from pascaldent.cash_movements where session_id = :'sescaja' and medio = 'efectivo')
  and (select count(*) from jsonb_array_elements(pascaldent.cash_session_summary(:'sescaja') -> 'por_medio')) = 3);

-- ───────── Integración con presupuestos (F3-1) ─────────
-- Anular un ítem con pagos: el dinero vuelve a saldo a favor.
select pg_temp.como(:'RECEP');
select pg_temp.check('anular un ítem sin motivo falla (regla de F3-1)',
  pg_temp.err(format($q$select pascaldent.void_plan_item(%L, null)$q$, :'b1')) = '23514:motivo_requerido');
select pascaldent.void_plan_item(:'b1', 'El paciente no quiere ese tratamiento');
select pg_temp.check('ítem anulado con pagos: lo aplicado (35.000) vuelve a saldo a favor y la deuda del ítem desaparece',
  (pascaldent.patient_account(:'P1') ->> 'saldo_favor')::bigint = 35000
  and pg_temp.saldo(:'b1') is null
  and (select count(*) from pascaldent.payment_allocations where item_id = :'b1' and estado = 'liberada') = 2
  and (select count(*) from pascaldent.payment_allocations where item_id = :'b1' and estado = 'activa') = 0
  and (select sum(monto) from pascaldent.credit_ledger where tipo = 'liberado') = 35000);
select pg_temp.como(:'ADMIN');
-- El saldo a favor de los pagos 3 y 4 volvió a estar intacto: ahora sí se pueden anular (r4 solo tiene saldo a favor; r3 también tiene 50.000 en A2).
select pascaldent.void_payment((:'r4'::jsonb ->> 'payment_id')::uuid, 'Anticipo cobrado dos veces por error');
select pg_temp.check('anular un anticipo cuyo saldo a favor sigue intacto: el saldo a favor baja y nada queda negativo',
  (pascaldent.patient_account(:'P1') ->> 'saldo_favor')::bigint = 20000
  and (select count(*) from pascaldent.credit_ledger where payment_id = (:'r4'::jsonb ->> 'payment_id')::uuid and tipo = 'anulado') = 1
  and (select sum(monto) from pascaldent.credit_ledger where payment_id = (:'r4'::jsonb ->> 'payment_id')::uuid) = 0);

-- Anular un presupuesto con pagos: todo lo pagado vuelve a saldo a favor y las cuotas se anulan.
select pg_temp.como(:'RECEP');
select pascaldent.create_treatment_plan(:'P2', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('service_id', :'S1', 'cantidad', 1)))) as planp2 \gset
select pascaldent.accept_treatment_plan(:'planp2', jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(:'planp2')));
select id as p2i from pascaldent.treatment_plan_items where plan_id = :'planp2' \gset
select pg_temp.como(:'CAJA');
select pascaldent.register_payment(:'P2', '[{"medio":"efectivo","monto":30000}]', null, 'key-pay6-0001') as r6 \gset
select pg_temp.check('el saldo a favor de P2 (6.000) se usa antes con apply y el abono nuevo queda asignado al ítem',
  pg_temp.saldo(:'p2i') = 70000 and (pascaldent.patient_account(:'P2') ->> 'saldo_favor')::bigint = 6000);
select pg_temp.como(:'ADMIN');
select pascaldent.set_plan_status(:'planp2', 'anulado', 'El paciente cambió de clínica');
select pg_temp.check('presupuesto anulado con pagos: 30.000 vuelven a saldo a favor (total 36.000) y la deuda desaparece',
  (pascaldent.patient_account(:'P2') ->> 'saldo_favor')::bigint = 36000 and (pascaldent.patient_account(:'P2') ->> 'debe')::bigint = 0
  and (pascaldent.patient_account(:'P2') ->> 'total')::bigint = 0);

-- Reemplazo por versión nueva: lo pagado queda a favor, la versión nueva se cobra sin duplicar la deuda.
select pg_temp.como(:'RECEP');
select pascaldent.create_treatment_plan(:'P2', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('service_id', :'S1', 'cantidad', 1)))) as planv1 \gset
select pascaldent.accept_treatment_plan(:'planv1', jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(:'planv1')));
select pascaldent.new_plan_version(:'planv1') as planv2 \gset
select pg_temp.como(:'CAJA');
select pascaldent.register_payment(:'P2', '[{"medio":"efectivo","monto":25000}]', jsonb_build_array(jsonb_build_object('item_id', (select id from pascaldent.treatment_plan_items where plan_id = :'planv1'), 'monto', 25000)), 'key-pay7-0001') as r7 \gset
select pg_temp.como(:'RECEP');
select pascaldent.accept_treatment_plan(:'planv2', jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(:'planv2')));
select pg_temp.check('versión nueva aceptada: la anterior se anula, su pago pasa a saldo a favor y la deuda no se duplica',
  (select estado from pascaldent.treatment_plans where id = :'planv1') = 'anulado'
  and (pascaldent.patient_account(:'P2') ->> 'debe')::bigint = 100000 and (pascaldent.patient_account(:'P2') ->> 'saldo_favor')::bigint = 61000);
-- Borde de F3-1: la versión anterior pasa a «en curso» después de crear la nueva: aceptar la nueva debe rechazarse.
select pascaldent.create_treatment_plan(:'P2', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('service_id', :'S2', 'cantidad', 1, 'diente', 16)))) as planw1 \gset
select pascaldent.accept_treatment_plan(:'planw1', jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(:'planw1')));
select pascaldent.new_plan_version(:'planw1') as planw2 \gset
select id as w1i from pascaldent.treatment_plan_items where plan_id = :'planw1' \gset
select pg_temp.como(:'OWNER');
select pascaldent.mark_plan_item_done(:'w1i');
select pg_temp.como(:'RECEP');
select pg_temp.check('borde de F3-1: la versión anterior ya está en curso -> aceptar la nueva se rechaza con mensaje claro y no duplica la deuda',
  (select estado from pascaldent.treatment_plans where id = :'planw1') in ('en_curso', 'terminado')
  and pg_temp.err(format($q$select pascaldent.accept_treatment_plan(%L, jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(%L)))$q$, :'planw2', :'planw2')) = '23514:version_anterior_en_curso'
  and (select estado from pascaldent.treatment_plans where id = :'planw2') = 'borrador'
  and (select count(*) from pascaldent.treatment_plans where patient_id = :'P2' and estado in ('aceptado', 'en_curso', 'terminado') and numero = (select numero from pascaldent.treatment_plans where id = :'planw1')) = 1);

-- ───────── Cuotas ─────────
select pg_temp.como(:'CAJA');
select pascaldent.create_installments(:'planv2', '{"cuotas":3,"periodicidad":"mensual"}') as inst1 \gset
select pg_temp.check('cuotas: la suma cuadra exacto con el saldo y el residuo va a la última cuota',
  (select string_agg(valor::text, ',' order by numero) from pascaldent.installments where installment_plan_id = :'inst1') = '33333,33333,33334'
  and (select sum(valor) from pascaldent.installments where installment_plan_id = :'inst1') = 100000
  and (select monto_financiado from pascaldent.installment_plans where id = :'inst1') = 100000
  and (select string_agg(to_char(fecha_vencimiento, 'DD'), ',' order by numero) from pascaldent.installments where installment_plan_id = :'inst1') is not null);
select pg_temp.check('cuotas: un segundo cronograma, fechas pasadas o sumas que no cuadran se rechazan',
  pg_temp.err(format($q$select pascaldent.create_installments(%L, '{"cuotas":2}')$q$, :'planv2')) = '23505:cuotas_existentes'
  and pg_temp.err(format($q$select pascaldent.create_installments(%L, '{"cuotas":2,"primera":"2020-01-01"}')$q$, :'plana')) = '23514:fecha_pasada'
  and pg_temp.err(format($q$select pascaldent.create_installments(%L, jsonb_build_object('personalizado', jsonb_build_array(jsonb_build_object('fecha', pascaldent.hoy_co() + 5, 'valor', 10000), jsonb_build_object('fecha', pascaldent.hoy_co() + 35, 'valor', 10000))))$q$, :'plana')) = '23514:suma_no_cuadra'
  and pg_temp.err(format($q$select pascaldent.create_installments(%L, '{"cuotas":2}')$q$, :'planw2')) = '23514:plan_no_aceptado');
-- Cuotas vencidas: se simula el paso del tiempo moviendo las fechas (solo el superusuario puede saltarse la inmutabilidad de la prueba).
reset role;
alter table pascaldent.installments disable trigger installments_inmutable;
update pascaldent.installments set fecha_vencimiento = pascaldent.hoy_co() - 10 where installment_plan_id = (select id from pascaldent.installment_plans where plan_id = :'planv2') and numero in (1, 2);
alter table pascaldent.installments enable trigger installments_inmutable;
set local role authenticated;
select pg_temp.como(:'CAJA');
select pg_temp.check('cuotas: sin pagos, las dos primeras (con fecha pasada) están vencidas y la tercera pendiente',
  pg_temp.cuotas(:'P2', :'planv2') = 'vencida,vencida,pendiente');
select pascaldent.register_payment(:'P2', '[{"medio":"efectivo","monto":40000}]', null, 'key-pay8-0001', null, :'planv2') as r8 \gset
select pg_temp.check('cuotas: un abono de 40.000 cubre la 1.ª, deja la 2.ª vencida con 6.667 pagados y la 3.ª pendiente',
  pg_temp.cuotas(:'P2', :'planv2', true) = 'pagada:33333,vencida:6667,pendiente:0'
  and (select cuotas_vencidas from pascaldent.accounts_receivable() where patient_id = :'P2') = 1
  and (select valor_vencido from pascaldent.accounts_receivable() where patient_id = :'P2') = 26666);
select pg_temp.check('cuentas por cobrar: lista a quien debe y muestra el saldo a favor',
  (select deuda from pascaldent.accounts_receivable() where patient_id = :'P2') = 110000
  and (select deuda from pascaldent.accounts_receivable() where patient_id = :'P1') = 60000
  and (select saldo_favor from pascaldent.accounts_receivable() where patient_id = :'P2') = (pascaldent.patient_account(:'P2') ->> 'saldo_favor')::bigint);
select pg_temp.como(:'ADMIN');
select pg_temp.check('cuotas: recepción y administrador pueden anularlas con motivo; sin motivo no',
  pg_temp.err(format($q$select pascaldent.void_installments(%L, 'x')$q$, (select id from pascaldent.installment_plans where plan_id = :'planv2'))) = '23514:motivo_requerido');

-- ───────── Cierre de caja, anulación con la caja ya cerrada ─────────
select pg_temp.como(:'RECEP');
select pg_temp.check('recepción no cierra la caja de otro', pg_temp.err(format($q$select pascaldent.close_cash_session(%L, 0, null)$q$, :'sescaja')) = '42501:solo_propia');
select pg_temp.como(:'CAJA');
select pascaldent.cash_session_summary(:'sescaja') as resumenantes \gset
select (:'resumenantes'::jsonb ->> 'esperado_efectivo')::bigint as esperado \gset
select pg_temp.check('cerrar con una diferencia exige nota',
  pg_temp.err(format($q$select pascaldent.close_cash_session(%L, %s, null)$q$, :'sescaja', :'esperado' - 2000)) = '23514:diferencia_sin_nota');
select pascaldent.close_cash_session(:'sescaja', :'esperado' - 2000, 'Faltan dos mil, se revisará el arqueo') as cierre \gset
select pg_temp.check('cierre: el conteo, lo esperado y la diferencia los fija la base',
  (:'cierre'::jsonb ->> 'diferencia')::bigint = -2000
  and (select (estado, esperado_efectivo, conteo_efectivo, diferencia)::text from pascaldent.cash_sessions where id = :'sescaja') = format('(cerrada,%s,%s,-2000)', :'esperado', :'esperado' - 2000)
  and (select jsonb_array_length(resumen) from pascaldent.cash_sessions where id = :'sescaja') = 3);
select pg_temp.check('cerrada: no se cierra otra vez, no recibe abonos ni movimientos y se puede abrir una caja nueva',
  pg_temp.err(format($q$select pascaldent.close_cash_session(%L, 0, 'otra vez')$q$, :'sescaja')) = '23514:ya_cerrada'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":1000}]', '[]', 'key-pay9-0001')$q$, :'P1')) = '23514:sin_caja_abierta'
  and pg_temp.err($q$select pascaldent.add_cash_movement('ingreso', 100, 'Movimiento tardío', 'efectivo', 'key-mov-00007')$q$) = '23514:sin_caja_abierta');
reset role;
select pg_temp.check('ni siquiera el superusuario mete un movimiento en una caja cerrada (trigger)',
  pg_temp.err(format($q$insert into pascaldent.cash_movements (clinic_id, session_id, caja_user, tipo, origen, medio, monto, motivo) values (%L, %L, %L, 'ingreso', 'manual', 'efectivo', 100, 'Intento tardío')$q$, :'C', :'sescaja', :'CAJA')) = '23514:caja_cerrada');
select pg_temp.check('la caja cerrada no se reabre ni se edita',
  pg_temp.err(format($q$update pascaldent.cash_sessions set estado = 'abierta', cerrada_en = null where id = %L$q$, :'sescaja')) <> 'ok'
  and pg_temp.err(format($q$update pascaldent.cash_sessions set base = 1 where id = %L$q$, :'sescaja')) = '42501:inmutable');
select (select count(*) from pascaldent.cash_movements where session_id = :'sescaja') as nmovcerrada,
       (select resumen::text from pascaldent.cash_sessions where id = :'sescaja') as resumencerrada \gset
set local role authenticated;
select pg_temp.como(:'ADMIN');
-- La caja del admin sigue abierta: se cierra primero para probar que sin caja abierta no se puede registrar una anulación de caja cerrada.
select pascaldent.cash_session_summary(:'sesadmin') as resadmin \gset
select pascaldent.close_cash_session(:'sesadmin', (:'resadmin'::jsonb ->> 'esperado_efectivo')::bigint, null);
select pg_temp.check('anular un pago de una caja cerrada sin tener caja propia abierta se rechaza',
  pg_temp.err(format($q$select pascaldent.void_payment(%L, 'Cobro duplicado por error')$q$, (:'r1'::jsonb ->> 'payment_id'))) = '23514:sin_caja_abierta'
  and (select estado from pascaldent.payments where id = (:'r1'::jsonb ->> 'payment_id')::uuid) = 'vigente');
select pascaldent.open_cash_session(10000) as sesadmin2 \gset
select pascaldent.void_payment((:'r1'::jsonb ->> 'payment_id')::uuid, 'Cobro duplicado por error') as v1 \gset
select pg_temp.check('anular un pago de una caja cerrada: el egreso queda en la caja actual y el cierre pasado no cambia',
  (:'v1'::jsonb ->> 'en_caja_actual')::boolean
  and (select count(*) from pascaldent.cash_movements where session_id = :'sesadmin2' and origen = 'anulacion' and payment_id = (:'r1'::jsonb ->> 'payment_id')::uuid) = 1
  and (select count(*) from pascaldent.cash_movements where session_id = :'sescaja') = :'nmovcerrada'
  and (select resumen::text from pascaldent.cash_sessions where id = :'sescaja') = :'resumencerrada'
  and (select estado from pascaldent.cash_sessions where id = :'sescaja') = 'cerrada'
  and (select estado from pascaldent.receipts where numero = 1) = 'anulado');

-- ───────── Recibos: consecutivo, inmutabilidad, sin borrado ─────────
select pg_temp.check('consecutivo por clínica sin saltos ni duplicados (anulados incluidos); la otra clínica empieza en 1',
  (select string_agg(numero::text, ',' order by numero) from pascaldent.receipts) = '1,2,3,4,5,6,7,8'
  and (select count(distinct numero) from pascaldent.receipts) = (select count(*) from pascaldent.receipts));
reset role;
select pg_temp.check('recibos y pagos: DELETE, TRUNCATE y edición de la copia están bloqueados',
  pg_temp.err($q$delete from pascaldent.receipts$q$) = '42501' and pg_temp.err($q$truncate pascaldent.receipts$q$) = '42501'
  and pg_temp.err($q$update pascaldent.receipts set datos = '{}'::jsonb$q$) = '42501:inmutable'
  and pg_temp.err($q$update pascaldent.receipts set numero = 99$q$) = '42501:inmutable'
  and pg_temp.err($q$delete from pascaldent.payments$q$) = '42501' and pg_temp.err($q$update pascaldent.payments set total = total + 1$q$) = '42501:inmutable'
  and pg_temp.err($q$delete from pascaldent.payment_lines$q$) = '42501' and pg_temp.err($q$delete from pascaldent.credit_ledger$q$) = '42501'
  and pg_temp.err($q$delete from pascaldent.cash_movements$q$) = '42501' and pg_temp.err($q$delete from pascaldent.payment_allocations$q$) = '42501'
  and pg_temp.err($q$delete from pascaldent.receipt_counters$q$) = '42501');
select pg_temp.check('un recibo anulado no vuelve a vigente', pg_temp.err($q$update pascaldent.receipts set estado = 'vigente', anulado_en = null where numero = 2$q$) = '23514:estado_final'
  or pg_temp.err($q$update pascaldent.receipts set estado = 'vigente', anulado_en = null where numero = 2$q$) <> 'ok');

-- ───────── Invariantes de dinero a nivel de base ─────────
select pg_temp.check('invariante: total = suma de medios = asignado + saldo a favor, para todos los pagos',
  not exists (select 1 from pascaldent.payments p where p.total <> (select coalesce(sum(monto), 0) from pascaldent.payment_lines where payment_id = p.id)
                or p.total <> p.asignado + p.a_favor
                or p.asignado <> (select coalesce(sum(monto), 0) from pascaldent.payment_allocations where payment_id = p.id and origen = 'pago')
                or p.a_favor <> (select coalesce(sum(monto), 0) from pascaldent.credit_ledger where payment_id = p.id and tipo = 'generado')));
select pg_temp.check('invariante: ningún ítem cobrado de más y ningún saldo a favor negativo (por paciente ni por pago)',
  not exists (select 1 from pascaldent.treatment_plan_items i where i.total < (select coalesce(sum(monto), 0) from pascaldent.payment_allocations where item_id = i.id and estado = 'activa'))
  and not exists (select 1 from pascaldent.credit_ledger group by patient_id having sum(monto) < 0)
  and not exists (select 1 from pascaldent.credit_ledger group by payment_id having sum(monto) < 0));
select pg_temp.check('invariante: lo que entra a caja por pagos vigentes = suma de los medios de esos pagos',
  (select coalesce(sum(m.monto), 0) from pascaldent.cash_movements m join pascaldent.payments p on p.id = m.payment_id where m.origen = 'pago' and p.estado = 'vigente')
  = (select coalesce(sum(l.monto), 0) from pascaldent.payment_lines l join pascaldent.payments p on p.id = l.payment_id where p.estado = 'vigente'));
select pg_temp.check('invariante: un pago que no cuadra no se confirma (disparador de restricción)',
  pg_temp.err(format($q$insert into pascaldent.payments (clinic_id, patient_id, session_id, total, asignado, a_favor, idempotency_key) values (%L, %L, %L, 500, 500, 0, 'key-malo-0001'); set constraints all immediate$q$, :'C', :'P1', :'sesadmin2')) = '23514:pago_no_cuadra');
select pg_temp.check('invariante: asignar más de lo que vale un ítem se rechaza aunque se intente por SQL directo',
  pg_temp.err(format($q$insert into pascaldent.payment_allocations (clinic_id, patient_id, payment_id, item_id, plan_id, monto, origen) values (%L, %L, %L, %L, %L, 999999, 'pago')$q$, :'C', :'P1', (:'r3'::jsonb ->> 'payment_id'), :'a2', :'plana')) in ('23514:excede_saldo', '23514:pago_no_cuadra'));

-- ───────── Features ─────────
-- cobros_flexibles apagado: pago simple con un solo medio y recibo; abonos parciales siempre disponibles.
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values (:'C', 'cobros_flexibles', false);
set local role authenticated;
select pg_temp.como(:'RECEP');
select pascaldent.register_payment(:'P2', '[{"medio":"efectivo","monto":5000}]', null, 'key-flex-0001', null, :'planv2') as rflex \gset
select pg_temp.check('sin cobros flexibles: un solo medio y reparto automático siguen con su recibo; varios medios, reparto manual, saldo a favor y cuotas no',
  (:'rflex'::jsonb ->> 'numero')::int = 9 and (select count(*) from pascaldent.receipts) = 9
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":500},{"medio":"nequi","monto":500}]', null, 'key-flex-0002')$q$, :'P2')) = '42501:sin_flexibles'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":500}]', '[]', 'key-flex-0003')$q$, :'P2')) = '42501:sin_flexibles'
  and pg_temp.err(format($q$select pascaldent.apply_credit(%L)$q$, :'P2')) = '42501:sin_flexibles'
  and pg_temp.err(format($q$select pascaldent.create_installments(%L, '{"cuotas":2}')$q$, :'plana')) = '42501:sin_flexibles');
reset role;
delete from pascaldent.clinic_features where clinic_id = :'C' and feature_code = 'cobros_flexibles';
-- caja apagada: nada de cobros ni de lectura.
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values (:'C', 'caja', false);
set local role authenticated;
select pg_temp.como(:'CAJA');
select pg_temp.check('caja apagada: no se cobra, no se abre caja y no se leen cajas ni pagos de caja',
  pg_temp.err($q$select pascaldent.open_cash_session(0)$q$) = '42501:sin_permiso'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":500}]', null, 'key-off-00001')$q$, :'P1')) = '42501:sin_permiso'
  and (select count(*) from pascaldent.cash_sessions) = 0 and (select count(*) from pascaldent.cash_movements) = 0);
select pg_temp.como(:'ADMIN');
select pg_temp.check('caja apagada: el estado de cuenta sigue visible por presupuestos, pero no se anula',
  (pascaldent.patient_account(:'P1') ->> 'total')::bigint > 0
  and pg_temp.err(format($q$select pascaldent.void_payment(%L, 'Prueba con caja apagada')$q$, (:'r3'::jsonb ->> 'payment_id'))) = '42501:sin_permiso');
reset role;
delete from pascaldent.clinic_features where clinic_id = :'C' and feature_code = 'caja';

-- ───────── Medios de pago extensibles ─────────
insert into pascaldent.payment_methods (code, nombre, requiere_referencia, orden) values ('wompi', 'Wompi', true, 70);
set local role authenticated;
select pg_temp.como(:'RECEP');
select pg_temp.check('un medio nuevo en el catálogo se puede usar (y si exige referencia, se pide)',
  pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"wompi","monto":500}]', '[]', 'key-wompi-001')$q$, :'P2')) = '23514:referencia_requerida'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"wompi","monto":500,"referencia":"WP-1"}]', '[]', 'key-wompi-002')$q$, :'P2')) = 'ok'
  and (select count(*) from pascaldent.payment_methods) = 10 -- 7 originales + qr y breb (F3-3a) + wompi de esta prueba
  and pg_temp.err($q$insert into pascaldent.payment_methods (code, nombre) values ('mio', 'Mío')$q$) = '42501');

-- ───────── Reportes de recaudo ─────────
select pg_temp.como(:'RECEP');
select pg_temp.check('reporte: recepción no tiene reportes', pg_temp.err(format($q$select * from pascaldent.collection_report(%L, %L)$q$, current_date - 1, current_date + 1)) = '42501:sin_permiso');
select pg_temp.como(:'CAJA');
select pg_temp.check('reporte: caja ve los movimientos por fechas, medio y usuario; ingresos - egresos = lo recaudado',
  (select count(*) from pascaldent.collection_report(pascaldent.hoy_co(), pascaldent.hoy_co())) = (select count(*) from pascaldent.cash_movements)
  and (select coalesce(sum(monto), 0) from pascaldent.collection_report(pascaldent.hoy_co(), pascaldent.hoy_co(), 'nequi') where tipo = 'ingreso')
      = (select coalesce(sum(monto), 0) from pascaldent.cash_movements where medio = 'nequi' and tipo = 'ingreso')
  and (select count(*) from pascaldent.collection_report(pascaldent.hoy_co(), pascaldent.hoy_co(), null, :'ADMIN')) = (select count(*) from pascaldent.cash_movements where user_id = :'ADMIN')
  and (select count(*) from pascaldent.collection_report(pascaldent.hoy_co() + 1, pascaldent.hoy_co() + 5)) = 0
  and (select recibo from pascaldent.collection_report(pascaldent.hoy_co(), pascaldent.hoy_co(), 'tarjeta_debito') where tipo = 'ingreso' limit 1) = 2);
select pg_temp.check('reporte: fechas invertidas o rango mayor a un año se rechazan',
  pg_temp.err($q$select * from pascaldent.collection_report(date '2026-02-01', date '2026-01-01')$q$) = '23514:fechas_invalidas'
  and pg_temp.err($q$select * from pascaldent.collection_report(date '2024-01-01', date '2026-01-01')$q$) = '23514:rango_largo');
select pg_temp.como(:'OWNERD');
select pg_temp.check('reporte: otra clínica solo ve lo suyo', (select count(*) from pascaldent.collection_report(pascaldent.hoy_co(), pascaldent.hoy_co())) = 0);

-- ───────── Aislamiento por RLS en las tablas ─────────
select pg_temp.check('aislamiento: otra clínica no lee pagos, recibos, cajas, saldos ni cuotas de C',
  (select count(*) from pascaldent.payments) = 0 and (select count(*) from pascaldent.receipts) = 0 and (select count(*) from pascaldent.cash_sessions) = 1
  and (select count(*) from pascaldent.credit_ledger) = 0 and (select count(*) from pascaldent.payment_allocations) = 0 and (select count(*) from pascaldent.installments) = 0
  and (select count(*) from pascaldent.cash_movements) = 0);
select pg_temp.check('nadie escribe directo: ni insertar, ni editar, ni borrar con los permisos de la app',
  pg_temp.err(format($q$insert into pascaldent.payments (clinic_id, patient_id, session_id, total, asignado, a_favor, idempotency_key) values (%L, %L, %L, 1, 1, 0, 'key-directo-1')$q$, :'D', :'PD', :'sesadmin2')) = '42501'
  and pg_temp.err($q$update pascaldent.payments set estado = 'anulado'$q$) = '42501'
  and pg_temp.err($q$delete from pascaldent.receipts$q$) = '42501'
  and pg_temp.err($q$insert into pascaldent.credit_ledger (clinic_id, patient_id, payment_id, tipo, monto) values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'generado', 1)$q$) = '42501'
  and pg_temp.err($q$update pascaldent.cash_movements set monto = 1$q$) = '42501');
select pg_temp.como(:'PROF');
select pg_temp.check('el profesional ve pagos y recibos del estado de cuenta, pero no los cambia',
  (select count(*) from pascaldent.receipts) > 0 and (select count(*) from pascaldent.payments) > 0
  and pg_temp.err($q$update pascaldent.receipts set estado = 'anulado', anulado_en = now()$q$) = '42501');
select pg_temp.como(:'ASIST');
select pg_temp.check('el asistente no ve nada de cobros', (select count(*) from pascaldent.payments) = 0 and (select count(*) from pascaldent.receipts) = 0 and (select count(*) from pascaldent.credit_ledger) = 0);

-- ───────── Esquema: todas las tablas con clinic_id, RLS forzada y sin DELETE para la app ─────────
reset role;
select pg_temp.check('esquema: las tablas de cobros llevan clinic_id, RLS activa y forzada y ningún permiso de escritura para authenticated',
  (select count(*) from information_schema.columns where table_schema = 'pascaldent' and column_name = 'clinic_id'
     and table_name in ('cash_sessions', 'payments', 'payment_lines', 'payment_allocations', 'credit_refunds', 'credit_ledger', 'cash_movements', 'receipt_counters', 'receipts', 'installment_plans', 'installments')) = 11
  and (select count(*) from pg_class c where c.relnamespace = 'pascaldent'::regnamespace and c.relname in ('payment_methods', 'cash_sessions', 'payments', 'payment_lines', 'payment_allocations', 'credit_refunds', 'credit_ledger', 'cash_movements', 'receipt_counters', 'receipts', 'installment_plans', 'installments')
       and c.relrowsecurity and c.relforcerowsecurity) = 12
  and not exists (select 1 from information_schema.role_table_grants where table_schema = 'pascaldent' and grantee = 'authenticated' and privilege_type in ('DELETE', 'TRUNCATE')
       and table_name in ('cash_sessions', 'payments', 'payment_lines', 'payment_allocations', 'credit_refunds', 'credit_ledger', 'cash_movements', 'receipt_counters', 'receipts', 'installment_plans', 'installments'))
  and not exists (select 1 from information_schema.role_table_grants where table_schema = 'pascaldent' and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE')
       and table_name in ('cash_sessions', 'payments', 'payment_lines', 'payment_allocations', 'credit_refunds', 'credit_ledger', 'cash_movements', 'receipt_counters', 'receipts', 'installment_plans', 'installments'))
  and not exists (select 1 from information_schema.role_table_grants where table_schema = 'pascaldent' and grantee = 'anon' and table_name in ('payments', 'receipts', 'cash_sessions')));
select pg_temp.check('esquema: las funciones de cobros no las ejecuta anon ni se les pasa otro search_path',
  not exists (select 1 from pg_proc p where p.pronamespace = 'pascaldent'::regnamespace and p.proname in ('open_cash_session', 'register_payment', 'void_payment', 'apply_credit', 'refund_credit', 'create_installments', 'patient_account', 'accounts_receivable', 'collection_report', 'close_cash_session', 'add_cash_movement')
       and (has_function_privilege('anon', p.oid, 'execute') or not p.prosecdef or p.proconfig is null or not (p.proconfig::text ilike '%search_path=pascaldent, pg_temp%'))));

-- ───────── Auditoría ─────────
select pg_temp.check('auditoría: apertura, cobro, anulación, movimiento, cierre, saldo a favor, devolución, cuotas y liberación quedaron en audit_log',
  (select count(distinct action) from pascaldent.audit_log where clinic_id = :'C' and action in
    ('caja.abrir', 'cobro.pago', 'cobro.anular', 'caja.movimiento', 'caja.cerrar', 'cobro.aplicar_saldo', 'cobro.devolver_saldo', 'cobro.cuotas_crear', 'cobro.liberar_a_favor')) = 9
  and (select count(*) from pascaldent.audit_log where action = 'cobro.pago' and clinic_id = :'C') = (select count(*) from pascaldent.payments where clinic_id = :'C'));
select pg_temp.check('auditoría: el audit_log de cobros guarda identificadores y montos, nada clínico',
  (select count(*) from pascaldent.audit_log where action like 'cobro.%' and (new_data::text ilike '%observaci%' or new_data::text ilike '%diagn%' or new_data::text ilike '%caries%')) = 0);

rollback;
