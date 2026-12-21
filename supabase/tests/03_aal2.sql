-- Prueba: las escrituras sensibles de platform_admin y clinic_admin exigen aal2; las lecturas no.
\set ON_ERROR_STOP on
begin;

create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FALLA: %', label; end if;
  raise notice 'OK: %', label;
end $$;
-- Intenta ejecutar una sentencia; true si falla por permisos/RLS o afecta 0 filas.
create function pg_temp.blocked(stmt text) returns boolean language plpgsql as $$
declare n int;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n = 0;
exception when insufficient_privilege then return true;
end $$;
-- La sentencia debe afectar exactamente 1 fila.
create function pg_temp.allowed(stmt text) returns boolean language plpgsql as $$
declare n int;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n = 1;
exception when insufficient_privilege then return false;
end $$;

insert into auth.users (id, email) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'owner-e@test'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'recep-e@test'),
  ('ffffffff-0000-0000-0000-000000000001', 'super-f@test');
insert into pascaldent.clinics (id, name, slug, plan_id)
select 'e0000000-0000-0000-0000-00000000000e', 'Clínica E', 'clinica-e', id from pascaldent.plans where code = 'pro';
insert into pascaldent.profiles (user_id, clinic_id, role_id)
select 'eeeeeeee-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-00000000000e', id from pascaldent.roles where code = 'owner' and clinic_id is null;
insert into pascaldent.profiles (user_id, clinic_id, role_id)
select 'eeeeeeee-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', id from pascaldent.roles where code = 'recepcion' and clinic_id is null;
insert into pascaldent.profiles (user_id, is_platform_admin) values ('ffffffff-0000-0000-0000-000000000001', true);
insert into pascaldent.branches (id, clinic_id, name) values ('e1000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-00000000000e', 'Sede E1');

-- 0) is_aal2() según el claim.
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.check('is_aal2 = true con aal2', pascaldent.is_aal2());
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-0000-0000-000000000001","aal":"aal1"}', true);
select pg_temp.check('is_aal2 = false con aal1', not pascaldent.is_aal2());
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-0000-0000-000000000001"}', true);
select pg_temp.check('is_aal2 = false sin claim aal', not pascaldent.is_aal2());
select set_config('request.jwt.claims', '', true);
select pg_temp.check('is_aal2 = false sin JWT', not pascaldent.is_aal2());

-- 1) Dueño (clinic_admin) con aal1: lee, pero no escribe.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-0000-0000-000000000001","aal":"aal1"}', true);
select pg_temp.check('dueño aal1: puede leer su sede', (select count(*) from pascaldent.branches) = 1);
select pg_temp.check('dueño aal1: UPDATE de sede bloqueado', pg_temp.blocked($$update pascaldent.branches set name = 'x'$$));
select pg_temp.check('dueño aal1: INSERT de sede bloqueado', pg_temp.blocked($$insert into pascaldent.branches (clinic_id, name) values ('e0000000-0000-0000-0000-00000000000e', 'nueva')$$));
select pg_temp.check('dueño aal1: DELETE de sede bloqueado', pg_temp.blocked($$delete from pascaldent.branches$$));
select pg_temp.check('dueño aal1: clinic_features bloqueado', pg_temp.blocked($$insert into pascaldent.clinic_features values ('e0000000-0000-0000-0000-00000000000e', 'reportes', false)$$));
select pg_temp.check('dueño aal1: UPDATE de la clínica bloqueado', pg_temp.blocked($$update pascaldent.clinics set name = 'Otra'$$));
select pg_temp.check('dueño aal1: roles bloqueado', pg_temp.blocked($$insert into pascaldent.roles (clinic_id, code, name) values ('e0000000-0000-0000-0000-00000000000e', 'x', 'X')$$));
select pg_temp.check('dueño aal1: UPDATE de perfiles bloqueado', pg_temp.blocked($$update pascaldent.profiles set full_name = 'x' where clinic_id is not null$$));
select pg_temp.check('dueño aal1: user_features bloqueado', pg_temp.blocked($$insert into pascaldent.user_features values ('eeeeeeee-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-00000000000e', 'agenda', false)$$));

-- 2) Dueño con aal2: escribe.
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.check('dueño aal2: UPDATE de sede permitido', pg_temp.allowed($$update pascaldent.branches set name = 'Sede renovada'$$));
select pg_temp.check('dueño aal2: INSERT de clinic_features permitido', pg_temp.allowed($$insert into pascaldent.clinic_features values ('e0000000-0000-0000-0000-00000000000e', 'reportes', false)$$));
select pg_temp.check('dueño aal2: UPDATE de nombre de la clínica permitido', pg_temp.allowed($$update pascaldent.clinics set name = 'Clínica E Plus'$$));
select pg_temp.check('dueño aal2: sigue sin poder cambiar su plan', (
  select pg_temp.blocked($$update pascaldent.clinics set plan_id = (select id from pascaldent.plans where code = 'premium')$$)
) is not null and exists (select 1 from pascaldent.clinics c join pascaldent.plans p on p.id = c.plan_id where p.code = 'pro'));

-- 3) Recepción con aal2: no es admin, sigue sin escribir.
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-0000-0000-000000000002","aal":"aal2"}', true);
select pg_temp.check('recepción aal2: no escribe sedes', pg_temp.blocked($$update pascaldent.branches set name = 'x'$$));

-- 4) Super administrador con aal1: lee, no escribe.
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-0000-0000-000000000001","aal":"aal1"}', true);
select pg_temp.check('super aal1: ve las clínicas', (select count(*) from pascaldent.clinics) >= 1);
select pg_temp.check('super aal1: ve los planes', (select count(*) from pascaldent.plans) = 3);
select pg_temp.check('super aal1: crear clínica bloqueado', pg_temp.blocked($$insert into pascaldent.clinics (name, slug, plan_id) select 'Nueva', 'nueva', id from pascaldent.plans where code = 'basico'$$));
select pg_temp.check('super aal1: editar clínica bloqueado', pg_temp.blocked($$update pascaldent.clinics set status = 'suspendida'$$));
select pg_temp.check('super aal1: editar precios bloqueado', pg_temp.blocked($$update pascaldent.plans set base_price_cop = 1$$));
select pg_temp.check('super aal1: clinic_features bloqueado', pg_temp.blocked($$update pascaldent.clinic_features set enabled = true$$));
select pg_temp.check('super aal1: plan_features bloqueado', pg_temp.blocked($$delete from pascaldent.plan_features$$));
select pg_temp.check('super aal1: profiles bloqueado', pg_temp.blocked($$update pascaldent.profiles set full_name = 'x'$$));

-- 5) Super administrador con aal2: escribe.
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-0000-0000-000000000001","aal":"aal2"}', true);
select pg_temp.check('super aal2: crea clínica', pg_temp.allowed($$insert into pascaldent.clinics (name, slug, plan_id) select 'Nueva', 'nueva', id from pascaldent.plans where code = 'basico'$$));
select pg_temp.check('super aal2: suspende clínica', pg_temp.allowed($$update pascaldent.clinics set status = 'suspendida' where slug = 'nueva'$$));
select pg_temp.check('super aal2: edita precio del plan', pg_temp.allowed($$update pascaldent.plans set base_price_cop = 99000 where code = 'basico'$$));
select pg_temp.check('super aal2: escribe clinic_features de otra clínica', pg_temp.allowed($$insert into pascaldent.clinic_features values ('e0000000-0000-0000-0000-00000000000e', 'agenda', true)$$));

-- 6) La auditoría sigue siendo de inserción propia, sin UPDATE/DELETE, también con aal2.
select pg_temp.check('super aal2: registra auditoría', pg_temp.allowed($$insert into pascaldent.audit_log (clinic_id, user_id, action) values (null, 'ffffffff-0000-0000-0000-000000000001', 'plan.precio')$$));
select pg_temp.check('super aal2: no puede borrar auditoría', pg_temp.blocked($$delete from pascaldent.audit_log$$));

reset role;
rollback;
