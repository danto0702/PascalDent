-- Suscripciones: valor por profesionales, periodos, anulación, ajuste, estados y permisos.
begin;
create function pg_temp.check(n text, ok boolean) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FALLÓ: %', n; end if; raise notice 'ok: %', n; end $$;
create function pg_temp.falla(q text, h text) returns boolean language plpgsql as $$
declare v text; s text; begin execute q; return false;
exception when others then get stacked diagnostics v = pg_exception_hint, s = returned_sqlstate; return h in (v, s); end $$;
insert into auth.users (id, email) values ('19191919-0000-0000-0000-000000000001', 'a@y'), ('19191919-0000-0000-0000-000000000002', 'b@y'), ('19191919-0000-0000-0000-000000000003', 'c@y'), ('19191919-0000-0000-0000-000000000004', 'd@y');
update pascaldent.plans set base_price_cop = 100000, extra_professional_price_cop = 40000, included_professionals = 1 where code = 'pro';
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code) select v.i::uuid, v.s, v.s, p.id, 'completo' from pascaldent.plans p,
  (values ('19a00000-0000-0000-0000-00000000000a', 'sus-a'), ('19b00000-0000-0000-0000-00000000000b', 'sus-b')) v(i, s) where p.code = 'pro';
insert into pascaldent.profiles (user_id, clinic_id, role_id) select v.u::uuid, v.c::uuid, r.id from (values
  ('19191919-0000-0000-0000-000000000001', '19a00000-0000-0000-0000-00000000000a', 'owner'),
  ('19191919-0000-0000-0000-000000000002', '19a00000-0000-0000-0000-00000000000a', 'recepcion'),
  ('19191919-0000-0000-0000-000000000003', '19b00000-0000-0000-0000-00000000000b', 'owner')) v(u, c, r) join pascaldent.roles r on r.code = v.r and r.clinic_id is null;
insert into pascaldent.profiles (user_id, is_platform_admin) values ('19191919-0000-0000-0000-000000000004', true);
insert into pascaldent.professionals (clinic_id, nombre, activo) values ('19a00000-0000-0000-0000-00000000000a', 'P1', true), ('19a00000-0000-0000-0000-00000000000a', 'P2', true),
  ('19a00000-0000-0000-0000-00000000000a', 'P3', true), ('19a00000-0000-0000-0000-00000000000a', 'P4', false);
create temp view hoy as select pascaldent.hoy_co() h; grant select on hoy to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"19191919-0000-0000-0000-000000000004"}', true);
select pg_temp.check('sin iniciar; 3 activos = 100.000 + 2 x 40.000', (select estado = 'sin_iniciar' and adicionales = 2 and valor_mes = 180000 from pascaldent.subscriptions_overview('19a00000-0000-0000-0000-00000000000a')));
select pg_temp.check('sin profesionales no resta', (select valor_mes = 100000 from pascaldent.subscriptions_overview('19b00000-0000-0000-0000-00000000000b')));
select pascaldent.register_subscription_payment('19a00000-0000-0000-0000-00000000000a', 1, h, 180000, 'nequi', ' R1 ', h, false, 'llave-0001') as p1 from hoy \gset
select pg_temp.check('cubre un mes', (select vence = (h + interval '1 month')::date - 1 and estado = 'al_dia' from hoy, pascaldent.subscriptions_overview('19a00000-0000-0000-0000-00000000000a')));
select pg_temp.check('misma llave: el mismo pago', (select pascaldent.register_subscription_payment('19a00000-0000-0000-0000-00000000000a', 1, h, 180000, 'nequi', null, h, false, 'llave-0001') = :'p1' from hoy) and (select count(*) = 1 from pascaldent.subscription_payments where clinic_id = '19a00000-0000-0000-0000-00000000000a'));
select pg_temp.check('no se cruzan periodos', pg_temp.falla($q$select pascaldent.register_subscription_payment('19a00000-0000-0000-0000-00000000000a', 1, h + 5, 1, 'nequi', null, h, false, 'llave-0002') from hoy$q$, 'periodo_cruzado'));
select pg_temp.check('pago futuro rechazado', pg_temp.falla($q$select pascaldent.register_subscription_payment('19b00000-0000-0000-0000-00000000000b', 1, h, 1, 'nequi', null, h + 1, false, 'llave-0003') from hoy$q$, 'fecha_pago'));
select vence + 1 as sig from pascaldent.clinic_subscriptions where clinic_id = '19a00000-0000-0000-0000-00000000000a' \gset
select pascaldent.register_subscription_payment('19a00000-0000-0000-0000-00000000000a', 12, :'sig', 2000000, 'transferencia', null, h, false, 'llave-0004') as p2 from hoy \gset
select pg_temp.check('la foto guarda lo calculado y lo pagado', (select valor_calculado = 2160000 and valor = 2000000 and adicionales = 2 from pascaldent.subscription_payments where id = :'p2'));
select pg_temp.check('no se anula un pago viejo', pg_temp.falla(format('select pascaldent.void_subscription_payment(%L, ''error de digitación'')', :'p1'), 'no_es_el_ultimo'));
select pascaldent.void_subscription_payment(:'p2', 'error de digitación');
select pg_temp.check('anular devuelve el vencimiento', (select vence + 1 = :'sig'::date from pascaldent.clinic_subscriptions where clinic_id = '19a00000-0000-0000-0000-00000000000a'));
select pascaldent.void_subscription_payment(:'p1', 'error de digitación');
select pg_temp.check('anular el primero deja sin iniciar', (select estado = 'sin_iniciar' from pascaldent.subscriptions_overview('19a00000-0000-0000-0000-00000000000a')));
select pg_temp.check('no se anula dos veces', pg_temp.falla(format('select pascaldent.void_subscription_payment(%L, ''otra vez'')', :'p1'), 'ya_anulado'));

-- Estados según la fecha (gracia de 5 días).
do $$
declare r record;
begin
  for r in select * from (values (8, 'al_dia'), (7, 'por_vencer'), (0, 'por_vencer'), (-1, 'en_gracia'), (-5, 'en_gracia'), (-6, 'vencida')) v(d, e) loop
    perform pascaldent.set_subscription('19a00000-0000-0000-0000-00000000000a', pascaldent.hoy_co() + r.d, 5, 'prueba de estados');
    perform pg_temp.check(r.d || ' días: ' || r.e, (select estado = r.e and dias = r.d from pascaldent.subscriptions_overview('19a00000-0000-0000-0000-00000000000a')));
  end loop;
end $$;
select pg_temp.check('ajustar exige motivo', pg_temp.falla($q$select pascaldent.set_subscription('19a00000-0000-0000-0000-00000000000a', h, 5, ' ') from hoy$q$, 'motivo_requerido'));
select pascaldent.set_payment_instructions(' Llave Bre-B de prueba ');

-- Clínica: vencida sigue entrando; el dueño ve lo suyo y nada más; no escribe.
select set_config('request.jwt.claims', '{"sub":"19191919-0000-0000-0000-000000000001"}', true);
select pg_temp.check('vencida no corta el acceso', pascaldent.current_clinic_id() is not null);
select pg_temp.check('dueño ve su estado e instrucciones', (select m ->> 'estado' = 'vencida' and m ->> 'instrucciones_pago' = 'Llave Bre-B de prueba' from pascaldent.my_subscription() m));
select pg_temp.check('dueño ve sus 2 pagos', (select count(*) = 2 from pascaldent.subscription_payments));
select pg_temp.check('dueño no lista la plataforma', pg_temp.falla('select * from pascaldent.subscriptions_overview()', '42501'));
select pg_temp.check('dueño no registra pagos', pg_temp.falla($q$select pascaldent.register_subscription_payment('19a00000-0000-0000-0000-00000000000a', 1, h, 0, 'otro', null, h, true, 'llave-0009') from hoy$q$, '42501'));
select pg_temp.check('dueño no mueve la fecha', pg_temp.falla($q$select pascaldent.set_subscription('19a00000-0000-0000-0000-00000000000a', h + 900, 5, 'gratis para mí') from hoy$q$, '42501')
  and pg_temp.falla($q$update pascaldent.clinic_subscriptions set vence = vence + 900$q$, '42501') and pg_temp.falla($q$select pascaldent.set_payment_instructions('x')$q$, '42501'));
select set_config('request.jwt.claims', '{"sub":"19191919-0000-0000-0000-000000000002"}', true);
select pg_temp.check('recepción no ve nada', pascaldent.my_subscription() is null and (select count(*) = 0 from pascaldent.subscription_payments));
select set_config('request.jwt.claims', '{"sub":"19191919-0000-0000-0000-000000000003"}', true);
select pg_temp.check('otra clínica no ve los pagos', (select count(*) = 0 from pascaldent.subscription_payments) and (select count(*) = 0 from pascaldent.clinic_subscriptions) and pascaldent.my_subscription() ->> 'estado' = 'sin_iniciar');

-- Pagar reactiva solo si se pide y solo si está suspendida.
select set_config('request.jwt.claims', '{"sub":"19191919-0000-0000-0000-000000000004"}', true);
update pascaldent.clinics set status = 'suspendida' where id = '19b00000-0000-0000-0000-00000000000b';
select pascaldent.register_subscription_payment('19b00000-0000-0000-0000-00000000000b', 1, h, 100000, 'efectivo', null, h, false, 'llave-0010') from hoy;
select pg_temp.check('sin pedirlo sigue suspendida', (select status = 'suspendida' from pascaldent.clinics where id = '19b00000-0000-0000-0000-00000000000b'));
select pascaldent.register_subscription_payment('19b00000-0000-0000-0000-00000000000b', 1, vence + 1, 100000, 'efectivo', null, h, true, 'llave-0011') from hoy, pascaldent.clinic_subscriptions where clinic_id = '19b00000-0000-0000-0000-00000000000b';
select pg_temp.check('al pedirlo se reactiva', (select status = 'activa' from pascaldent.clinics where id = '19b00000-0000-0000-0000-00000000000b'));
select pg_temp.check('todo queda en auditoría', (select count(*) >= 12 from pascaldent.audit_log where action like 'suscripcion.%'));
rollback;
