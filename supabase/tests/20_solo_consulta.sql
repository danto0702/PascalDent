-- Solo consulta: al pasar la gracia no se escribe por ningún camino, sí se lee, y el pago lo reactiva en el acto.
begin;
create function pg_temp.check(n text, ok boolean) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FALLÓ: %', n; end if; raise notice 'ok: %', n; end $$;
create function pg_temp.falla(q text, h text) returns boolean language plpgsql as $$
declare v text; begin execute q; return false; exception when others then get stacked diagnostics v = pg_exception_hint; return v = h; end $$;

select pg_temp.check('toda tabla de clínica tiene el disparador', not exists (
  select 1 from pg_class c where c.relnamespace = 'pascaldent'::regnamespace and c.relkind = 'r'
    and (c.relname = 'clinics' or exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'clinic_id' and not a.attisdropped))
    and c.relname not in ('audit_log', 'clinic_subscriptions', 'subscription_payments')
    and not exists (select 1 from pg_trigger t where t.tgrelid = c.oid and t.tgname = 'aa_solo_consulta' and t.tgenabled = 'O')));
select pg_temp.check('las 5 subidas de archivos lo revisan', (select count(*) = 5 from pg_policies where schemaname = 'storage' and cmd = 'INSERT' and policyname like 'pascaldent%' and with_check like '%solo_consulta%'));

insert into auth.users (id, email) values ('20202020-0000-0000-0000-000000000001', 'a@z'), ('20202020-0000-0000-0000-000000000003', 'c@z'), ('20202020-0000-0000-0000-000000000004', 'd@z');
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code) select v.i::uuid, v.s, v.s, p.id, 'completo' from pascaldent.plans p,
  (values ('20a00000-0000-0000-0000-00000000000a', 'con-a'), ('20b00000-0000-0000-0000-00000000000b', 'con-b')) v(i, s) where p.code = 'premium';
update pascaldent.plans set base_price_cop = 120000, extra_professional_price_cop = 60000 where code = 'premium';
insert into pascaldent.profiles (user_id, clinic_id, role_id) select v.u::uuid, v.c::uuid, r.id from (values
  ('20202020-0000-0000-0000-000000000001', '20a00000-0000-0000-0000-00000000000a'), ('20202020-0000-0000-0000-000000000003', '20b00000-0000-0000-0000-00000000000b')) v(u, c)
  join pascaldent.roles r on r.code = 'owner' and r.clinic_id is null;
insert into pascaldent.profiles (user_id, is_platform_admin) values ('20202020-0000-0000-0000-000000000004', true);
insert into pascaldent.patients (id, clinic_id, nombres, apellidos, tipo_documento, numero_documento) values
  ('20a00000-0000-0000-0000-0000000000a1', '20a00000-0000-0000-0000-00000000000a', 'Ana', 'Uno', 'CC', '2020001'), ('20b00000-0000-0000-0000-0000000000b1', '20b00000-0000-0000-0000-00000000000b', 'Beto', 'Dos', 'CC', '2020002');
create function pg_temp.soy(u text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', '20202020-0000-0000-0000-00000000000' || u)::text, true) $$;

set local role authenticated;
-- Último día de gracia: todavía trabaja normal.
select pg_temp.soy('4'); select pascaldent.set_subscription('20a00000-0000-0000-0000-00000000000a', pascaldent.hoy_co() - 5, 5, 'último día de gracia');
select pg_temp.soy('1');
update pascaldent.patients set nombres = 'Ana María' where id = '20a00000-0000-0000-0000-0000000000a1';
select pg_temp.check('último día de gracia: escribe', not pascaldent.solo_consulta() and (select nombres = 'Ana María' from pascaldent.patients));
-- Un día después: solo consulta.
select pg_temp.soy('4'); select pascaldent.set_subscription('20a00000-0000-0000-0000-00000000000a', pascaldent.hoy_co() - 6, 5, 'gracia terminada');
select pg_temp.soy('1');
select pg_temp.check('lee pacientes y su suscripción', pascaldent.solo_consulta() and (select count(*) = 1 from pascaldent.patients) and pascaldent.my_subscription() ->> 'estado' = 'vencida');
select pascaldent.log_record_access('20a00000-0000-0000-0000-0000000000a1');
select pg_temp.check('abre la historia y queda en auditoría', (select count(*) = 1 from pascaldent.audit_log where action = 'historia.lectura' and record_id = '20a00000-0000-0000-0000-0000000000a1'));
select pg_temp.check('abrir presupuestos no falla', pascaldent.expire_treatment_plans() = 0);
select pg_temp.check('no edita, no crea, no borra', pg_temp.falla($q$update pascaldent.patients set nombres = 'x'$q$, 'solo_consulta')
  and pg_temp.falla($q$insert into pascaldent.patients (clinic_id, nombres, apellidos) values ('20a00000-0000-0000-0000-00000000000a', 'N', 'N')$q$, 'solo_consulta')
  and pg_temp.falla($q$delete from pascaldent.agreement_prices$q$, 'solo_consulta'));
select pg_temp.check('tampoco por funciones (caja)', pg_temp.falla('select pascaldent.open_cash_session(0)', 'solo_consulta'));
select pg_temp.soy('3');
update pascaldent.patients set nombres = 'Beto B' where id = '20b00000-0000-0000-0000-0000000000b1';
select pg_temp.check('la otra clínica (sin fecha) trabaja normal', (select nombres = 'Beto B' from pascaldent.patients));
select pg_temp.soy('4');
update pascaldent.clinics set name = 'con-a2' where id = '20a00000-0000-0000-0000-00000000000a';
select pg_temp.check('el super administrador sí puede editarla', (select name = 'con-a2' from pascaldent.clinics where id = '20a00000-0000-0000-0000-00000000000a'));
-- Paga: vuelve todo en el acto.
select pascaldent.register_subscription_payment('20a00000-0000-0000-0000-00000000000a', 1, pascaldent.hoy_co(), 120000, 'nequi', null, pascaldent.hoy_co(), true, 'llave-solo-1');
select pg_temp.soy('1');
update pascaldent.patients set nombres = 'Ana paga' where id = '20a00000-0000-0000-0000-0000000000a1';
select pg_temp.check('al pagar escribe de inmediato', not pascaldent.solo_consulta() and (select nombres = 'Ana paga' from pascaldent.patients));
select pascaldent.open_cash_session(0);
rollback;
