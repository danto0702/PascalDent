-- Dos planes en venta. Con el Básico y el modo Simple se puede cobrar por partes, pero no usar lo del plan Completo.
\set ON_ERROR_STOP on
begin;
create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FALLA: %', label; end if;
  raise notice 'OK: %', label;
end $$;
create function pg_temp.err(sql text) returns text language plpgsql as $$
begin execute sql; return 'ok'; exception when others then return sqlstate; end $$;

select pg_temp.check('en venta solo Básico y Completo', (select array_agg(name order by name) from pascaldent.plans where en_venta) = array['Básico', 'Completo']);
select pg_temp.check('el Pro se conserva', exists (select 1 from pascaldent.plans where code = 'pro' and not en_venta));
select pg_temp.check('el Completo trae todo el catálogo', (select count(*) from pascaldent.plan_features f join pascaldent.plans p on p.id = f.plan_id where p.code = 'premium') = (select count(*) from pascaldent.features));
select pg_temp.check('el modo Simple muestra todo lo del Básico, ni más ni menos',
  (select array_agg(feature_code order by feature_code) from pascaldent.ui_mode_features where mode_code = 'simple')
  = (select array_agg(feature_code order by feature_code) from pascaldent.plan_features f join pascaldent.plans p on p.id = f.plan_id where p.code = 'basico'));

\set C '26a00000-0000-4000-8000-00000000000a'
\set U '26000000-0000-4000-8000-000000000001'
\set P '26c00000-0000-4000-8000-000000000001'
insert into auth.users (id, email) values (:'U', 'solo@planes');
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code) select :'C', 'Consultorio propio', 'consultorio-propio', id, 'simple' from pascaldent.plans where code = 'basico';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name) select :'U', :'C', id, 'Dueña sola' from pascaldent.roles where code = 'owner' and clinic_id is null;
insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos) values (:'P', :'C', 'CC', '26260001', 'Ana', 'Sola');
insert into pascaldent.services (id, clinic_id, nombre, precio_base) values ('26d00000-0000-4000-8000-000000000001', :'C', 'Resina', 200000);

select set_config('request.jwt.claims', json_build_object('sub', :'U')::text, true);
set local role authenticated;
select pascaldent.create_treatment_plan(:'P', '{"items":[{"service_id":"26d00000-0000-4000-8000-000000000001","cantidad":1}]}') as plan \gset
select pascaldent.accept_treatment_plan(:'plan', jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(:'plan')));
select pascaldent.open_cash_session(0);
select pascaldent.register_payment(:'P', '[{"medio":"efectivo","monto":50000}]', null, 'key-basico-01');
reset role;
select pg_temp.check('Básico + Simple: presupuesto, abono parcial y recibo', (select count(*) from pascaldent.receipts where clinic_id = :'C') = 1);
set local role authenticated;
select pg_temp.check('Básico: no combina medios de pago', pg_temp.err(format($q$select pascaldent.register_payment(%L, '[{"medio":"efectivo","monto":1000},{"medio":"nequi","monto":1000}]', null, 'key-basico-02')$q$, :'P')) <> 'ok');
select pg_temp.check('Básico: no arma cuotas', pg_temp.err(format($q$select pascaldent.create_installments(%L, '{"cuotas":2,"primera":"2027-02-01","periodicidad":"mensual"}')$q$, :'plan')) <> 'ok');
reset role;
select pg_temp.check('Básico: sin RIPS, reportes, convenios ni QR', not (pascaldent.feature_enabled(:'C', :'U', 'rips') or pascaldent.feature_enabled(:'C', :'U', 'reportes') or pascaldent.feature_enabled(:'C', :'U', 'convenios') or pascaldent.feature_enabled(:'C', :'U', 'pago_qr')));
rollback;
