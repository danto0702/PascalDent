-- Prueba: un usuario de la clínica A no puede leer ni escribir filas de la clínica B; RLS en todas las tablas;
-- audit_log append-only; cascada feature_enabled. Falla (exit != 0) ante cualquier aserción incumplida.
\set ON_ERROR_STOP on
begin;

create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FALLA: %', label; end if;
  raise notice 'OK: %', label;
end $$;

-- Datos (como superusuario, que ignora RLS).
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'owner-a@test'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'recep-a@test'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'owner-b@test'),
  ('cccccccc-0000-0000-0000-000000000001', 'super@test');

insert into public.clinics (id, name, slug, plan_id, ui_mode_code)
select 'a0000000-0000-0000-0000-00000000000a', 'Clínica A', 'clinica-a', id, 'completo' from public.plans where code = 'pro';
insert into public.clinics (id, name, slug, plan_id, ui_mode_code)
select 'b0000000-0000-0000-0000-00000000000b', 'Clínica B', 'clinica-b', id, 'completo' from public.plans where code = 'premium';

insert into public.profiles (user_id, clinic_id, role_id, full_name)
select 'aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', id, 'Dueño A' from public.roles where code = 'owner' and clinic_id is null;
insert into public.profiles (user_id, clinic_id, role_id, full_name)
select 'aaaaaaaa-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-00000000000a', id, 'Recepción A' from public.roles where code = 'recepcion' and clinic_id is null;
insert into public.profiles (user_id, clinic_id, role_id, full_name)
select 'bbbbbbbb-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', id, 'Dueño B' from public.roles where code = 'owner' and clinic_id is null;
insert into public.profiles (user_id, is_platform_admin, full_name)
values ('cccccccc-0000-0000-0000-000000000001', true, 'Super admin');

insert into public.branches (id, clinic_id, name) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'Sede A1'),
  ('b1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'Sede B1');
insert into public.chairs (clinic_id, branch_id, name) values
  ('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001', 'Sillón A1'),
  ('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001', 'Sillón B1');
insert into public.clinic_features (clinic_id, feature_code, enabled) values
  ('a0000000-0000-0000-0000-00000000000a', 'reportes', false),
  ('b0000000-0000-0000-0000-00000000000b', 'reportes', true);
insert into public.audit_log (clinic_id, user_id, action) values
  ('a0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'login'),
  ('b0000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000001', 'login');

-- 0) RLS activada (y forzada) en TODAS las tablas de public.
select pg_temp.check('RLS activada en todas las tablas de public (' || count(*) || ')',
  count(*) > 0 and bool_and(c.relrowsecurity and c.relforcerowsecurity))
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p');

-- 1) Dueño de A: solo ve la clínica A.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', true);

select pg_temp.check('A: ve solo su clínica', (select count(*) from public.clinics) = 1 and (select id from public.clinics) = 'a0000000-0000-0000-0000-00000000000a');
select pg_temp.check('A: no ve sedes de B', (select count(*) from public.branches where clinic_id = 'b0000000-0000-0000-0000-00000000000b') = 0 and (select count(*) from public.branches) = 1);
select pg_temp.check('A: no ve sillones de B', (select count(*) from public.chairs where clinic_id = 'b0000000-0000-0000-0000-00000000000b') = 0);
select pg_temp.check('A: no ve clinic_features de B', (select count(*) from public.clinic_features where clinic_id = 'b0000000-0000-0000-0000-00000000000b') = 0);
select pg_temp.check('A: no ve perfiles de B', (select count(*) from public.profiles where clinic_id = 'b0000000-0000-0000-0000-00000000000b') = 0 and (select count(*) from public.profiles) = 2);
select pg_temp.check('A: no ve auditoría de B', (select count(*) from public.audit_log where clinic_id = 'b0000000-0000-0000-0000-00000000000b') = 0);
select pg_temp.check('A: ve catálogo global de planes y features', (select count(*) from public.plans) = 3 and (select count(*) from public.features) = 17);
select pg_temp.check('A: current_clinic_id() = A', public.current_clinic_id() = 'a0000000-0000-0000-0000-00000000000a');
select pg_temp.check('A: no es super admin', not public.is_platform_admin());

-- Escrituras cruzadas deben fallar o afectar 0 filas.
do $$
declare n int; ok boolean := false;
begin
  update public.branches set name = 'hackeada' where clinic_id = 'b0000000-0000-0000-0000-00000000000b';
  get diagnostics n = row_count;
  perform pg_temp.check('A: UPDATE de sedes de B afecta 0 filas', n = 0);
  delete from public.branches where clinic_id = 'b0000000-0000-0000-0000-00000000000b';
  get diagnostics n = row_count;
  perform pg_temp.check('A: DELETE de sedes de B afecta 0 filas', n = 0);
  begin
    insert into public.branches (clinic_id, name) values ('b0000000-0000-0000-0000-00000000000b', 'intrusa');
  exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('A: INSERT en clínica B rechazado por RLS', ok);
  ok := false;
  begin
    update public.clinics set plan_id = (select id from public.plans where code = 'premium') where id = 'a0000000-0000-0000-0000-00000000000a';
  exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('A: el dueño no puede cambiarse el plan', ok);
  ok := false;
  begin
    update public.profiles set is_platform_admin = true where user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('A: no puede volverse super administrador', ok);
  ok := false;
  begin
    update public.audit_log set action = 'borrado';
  exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('audit_log: UPDATE denegado', ok);
  ok := false;
  begin
    delete from public.audit_log;
  exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('audit_log: DELETE denegado', ok);
  insert into public.audit_log (clinic_id, user_id, action) values ('a0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'accion propia');
  perform pg_temp.check('audit_log: INSERT propio permitido', true);
  ok := false;
  begin
    insert into public.audit_log (clinic_id, user_id, action) values ('b0000000-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-000000000001', 'falsa');
  exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('audit_log: INSERT en clínica B rechazado', ok);
end $$;

-- feature_enabled con guardas: no se consultan flags de otra clínica.
select pg_temp.check('A: feature_enabled(A, yo, agenda) = true', public.feature_enabled('a0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'agenda'));
select pg_temp.check('A: feature_enabled sobre clínica B = false', not public.feature_enabled('b0000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000001', 'agenda'));
select pg_temp.check('A: plan pro no incluye rips', not public.feature_enabled('a0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'rips'));

-- 2) Recepción de A: sin acceso a historia clínica por su rol; no ve flags ajenos.
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}', true);
select pg_temp.check('Recepción: agenda habilitada', public.feature_enabled('a0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000002', 'agenda'));
select pg_temp.check('Recepción: historia_clinica bloqueada por rol', not public.feature_enabled('a0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000002', 'historia_clinica'));
select pg_temp.check('Recepción: no puede consultar flags de otro usuario', not public.feature_enabled('a0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'agenda'));
select pg_temp.check('Recepción: no ve auditoría (no es admin)', (select count(*) from public.audit_log) = 0);
do $$
declare n int;
begin
  update public.branches set name = 'x' where clinic_id = 'a0000000-0000-0000-0000-00000000000a';
  get diagnostics n = row_count;
  perform pg_temp.check('Recepción: no puede modificar sedes', n = 0);
end $$;

-- 3) Dueño de B ve solo B; anon no ve nada.
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000001"}', true);
select pg_temp.check('B: ve solo sus sedes', (select count(*) from public.branches) = 1 and (select name from public.branches) = 'Sede B1');
reset role;
set local role anon;
select set_config('request.jwt.claims', '', true);
do $$
declare ok boolean := false;
begin
  begin perform count(*) from public.clinics; exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('anon: sin acceso a clinics', ok);
end $$;

-- 4) Super administrador ve todo.
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000001"}', true);
select pg_temp.check('Super admin: ve las 2 clínicas y las 2 sedes', (select count(*) from public.clinics) = 2 and (select count(*) from public.branches) = 2);
select pg_temp.check('Super admin: ve auditoría de ambas', (select count(*) from public.audit_log) >= 2);
select pg_temp.check('Super admin: feature_enabled sobre B (premium, rips)', public.feature_enabled('b0000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000001', 'rips'));
reset role;

-- 5) Ni siquiera superusuario/servicio puede alterar la auditoría (trigger).
do $$
declare ok boolean := false;
begin
  begin update public.audit_log set action = 'x'; exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('audit_log: UPDATE bloqueado incluso para el superusuario', ok);
  ok := false;
  begin delete from public.audit_log; exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('audit_log: DELETE bloqueado incluso para el superusuario', ok);
  ok := false;
  begin truncate public.audit_log; exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('audit_log: TRUNCATE bloqueado', ok);
end $$;

rollback;
