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

insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select 'a0000000-0000-0000-0000-00000000000a', 'Clínica A', 'clinica-a', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select 'b0000000-0000-0000-0000-00000000000b', 'Clínica B', 'clinica-b', id, 'completo' from pascaldent.plans where code = 'premium';

insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select 'aaaaaaaa-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', id, 'Dueño A' from pascaldent.roles where code = 'owner' and clinic_id is null;
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select 'aaaaaaaa-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-00000000000a', id, 'Recepción A' from pascaldent.roles where code = 'recepcion' and clinic_id is null;
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select 'bbbbbbbb-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', id, 'Dueño B' from pascaldent.roles where code = 'owner' and clinic_id is null;
insert into pascaldent.profiles (user_id, is_platform_admin, full_name)
values ('cccccccc-0000-0000-0000-000000000001', true, 'Super admin');

insert into pascaldent.branches (id, clinic_id, name) values
  ('a1000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', 'Sede A1'),
  ('b1000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', 'Sede B1');
insert into pascaldent.chairs (clinic_id, branch_id, name) values
  ('a0000000-0000-0000-0000-00000000000a', 'a1000000-0000-0000-0000-000000000001', 'Sillón A1'),
  ('b0000000-0000-0000-0000-00000000000b', 'b1000000-0000-0000-0000-000000000001', 'Sillón B1');
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values
  ('a0000000-0000-0000-0000-00000000000a', 'reportes', false),
  ('b0000000-0000-0000-0000-00000000000b', 'reportes', true);
insert into pascaldent.audit_log (clinic_id, user_id, action) values
  ('a0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'login'),
  ('b0000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000001', 'login');

-- 0) RLS activada (y forzada) en TODAS las tablas de pascaldent.
select pg_temp.check('RLS activada en todas las tablas de pascaldent (' || count(*) || ')',
  count(*) > 0 and bool_and(c.relrowsecurity and c.relforcerowsecurity))
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'pascaldent' and c.relkind in ('r', 'p');

-- 1) Dueño de A: solo ve la clínica A.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', true);

select pg_temp.check('A: ve solo su clínica', (select count(*) from pascaldent.clinics) = 1 and (select id from pascaldent.clinics) = 'a0000000-0000-0000-0000-00000000000a');
select pg_temp.check('A: no ve sedes de B', (select count(*) from pascaldent.branches where clinic_id = 'b0000000-0000-0000-0000-00000000000b') = 0 and (select count(*) from pascaldent.branches) = 1);
select pg_temp.check('A: no ve sillones de B', (select count(*) from pascaldent.chairs where clinic_id = 'b0000000-0000-0000-0000-00000000000b') = 0);
select pg_temp.check('A: no ve clinic_features de B', (select count(*) from pascaldent.clinic_features where clinic_id = 'b0000000-0000-0000-0000-00000000000b') = 0);
select pg_temp.check('A: no ve perfiles de B', (select count(*) from pascaldent.profiles where clinic_id = 'b0000000-0000-0000-0000-00000000000b') = 0 and (select count(*) from pascaldent.profiles) = 2);
select pg_temp.check('A: no ve auditoría de B', (select count(*) from pascaldent.audit_log where clinic_id = 'b0000000-0000-0000-0000-00000000000b') = 0);
select pg_temp.check('A: ve catálogo global de planes y features', (select count(*) from pascaldent.plans) = 3 and (select count(*) from pascaldent.features) = 17);
select pg_temp.check('A: current_clinic_id() = A', pascaldent.current_clinic_id() = 'a0000000-0000-0000-0000-00000000000a');
select pg_temp.check('A: no es super admin', not pascaldent.is_platform_admin());

-- Escrituras cruzadas deben fallar o afectar 0 filas.
do $$
declare n int; ok boolean := false;
begin
  update pascaldent.branches set name = 'hackeada' where clinic_id = 'b0000000-0000-0000-0000-00000000000b';
  get diagnostics n = row_count;
  perform pg_temp.check('A: UPDATE de sedes de B afecta 0 filas', n = 0);
  delete from pascaldent.branches where clinic_id = 'b0000000-0000-0000-0000-00000000000b';
  get diagnostics n = row_count;
  perform pg_temp.check('A: DELETE de sedes de B afecta 0 filas', n = 0);
  begin
    insert into pascaldent.branches (clinic_id, name) values ('b0000000-0000-0000-0000-00000000000b', 'intrusa');
  exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('A: INSERT en clínica B rechazado por RLS', ok);
  ok := false;
  begin
    update pascaldent.clinics set plan_id = (select id from pascaldent.plans where code = 'premium') where id = 'a0000000-0000-0000-0000-00000000000a';
  exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('A: el dueño no puede cambiarse el plan', ok);
  ok := false;
  begin
    update pascaldent.profiles set is_platform_admin = true where user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('A: no puede volverse super administrador', ok or not exists (
    select 1 from pascaldent.profiles where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and is_platform_admin));
  ok := false;
  begin
    update pascaldent.audit_log set action = 'borrado';
  exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('audit_log: UPDATE denegado', ok);
  ok := false;
  begin
    delete from pascaldent.audit_log;
  exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('audit_log: DELETE denegado', ok);
  ok := false;
  begin
    insert into pascaldent.audit_log (clinic_id, user_id, action) values ('a0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'accion propia');
  exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('audit_log: nadie de la clínica escribe a mano', ok);
  ok := false;
  begin
    insert into pascaldent.audit_log (clinic_id, user_id, action) values ('b0000000-0000-0000-0000-00000000000b', 'aaaaaaaa-0000-0000-0000-000000000001', 'falsa');
  exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('audit_log: INSERT en clínica B rechazado', ok);
end $$;

-- feature_enabled con guardas: no se consultan flags de otra clínica.
select pg_temp.check('A: feature_enabled(A, yo, agenda) = true', pascaldent.feature_enabled('a0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'agenda'));
select pg_temp.check('A: feature_enabled sobre clínica B = false', not pascaldent.feature_enabled('b0000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000001', 'agenda'));
select pg_temp.check('A: plan pro no incluye rips', not pascaldent.feature_enabled('a0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'rips'));

-- 2) Recepción de A: sin acceso a historia clínica por su rol; no ve flags ajenos.
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}', true);
select pg_temp.check('Recepción: agenda habilitada', pascaldent.feature_enabled('a0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000002', 'agenda'));
select pg_temp.check('Recepción: historia_clinica bloqueada por rol', not pascaldent.feature_enabled('a0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000002', 'historia_clinica'));
select pg_temp.check('Recepción: no puede consultar flags de otro usuario', not pascaldent.feature_enabled('a0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'agenda'));
select pg_temp.check('Recepción: no ve auditoría (no es admin)', (select count(*) from pascaldent.audit_log) = 0);
do $$
declare n int;
begin
  update pascaldent.branches set name = 'x' where clinic_id = 'a0000000-0000-0000-0000-00000000000a';
  get diagnostics n = row_count;
  perform pg_temp.check('Recepción: no puede modificar sedes', n = 0);
end $$;

-- 3) Dueño de B ve solo B; anon no ve nada.
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000001"}', true);
select pg_temp.check('B: ve solo sus sedes', (select count(*) from pascaldent.branches) = 1 and (select name from pascaldent.branches) = 'Sede B1');
reset role;
set local role anon;
select set_config('request.jwt.claims', '', true);
do $$
declare ok boolean := false;
begin
  begin perform count(*) from pascaldent.clinics; exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('anon: sin acceso a clinics', ok);
end $$;

-- 4) Super administrador ve todo.
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000001"}', true);
select pg_temp.check('Super admin: ve las 2 clínicas y las 2 sedes', (select count(*) from pascaldent.clinics) = 2 and (select count(*) from pascaldent.branches) = 2);
select pg_temp.check('Super admin: ve auditoría de ambas', (select count(*) from pascaldent.audit_log) >= 2);
select pg_temp.check('Super admin: feature_enabled sobre B (premium, rips)', pascaldent.feature_enabled('b0000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000001', 'rips'));
reset role;

-- 5) Ni siquiera superusuario/servicio puede alterar la auditoría (trigger).
do $$
declare ok boolean := false;
begin
  begin update pascaldent.audit_log set action = 'x'; exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('audit_log: UPDATE bloqueado incluso para el superusuario', ok);
  ok := false;
  begin delete from pascaldent.audit_log; exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('audit_log: DELETE bloqueado incluso para el superusuario', ok);
  ok := false;
  begin truncate pascaldent.audit_log; exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check('audit_log: TRUNCATE bloqueado', ok);
end $$;

rollback;
