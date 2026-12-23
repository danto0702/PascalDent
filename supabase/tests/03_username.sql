-- Prueba: profiles.username es único y tiene formato válido (minúsculas, números, punto y guion; 3 a 30).
\set ON_ERROR_STOP on
begin;

create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FALLA: %', label; end if;
  raise notice 'OK: %', label;
end $$;

insert into auth.users (id, email) values
  ('dddddddd-0000-0000-0000-000000000001', 'ana.perez@usuarios.pascaldent.pascalia.lat'),
  ('dddddddd-0000-0000-0000-000000000002', 'otro@usuarios.pascaldent.pascalia.lat'),
  ('dddddddd-0000-0000-0000-000000000003', 'sin@usuarios.pascaldent.pascalia.lat'),
  ('dddddddd-0000-0000-0000-000000000004', 'sin2@usuarios.pascaldent.pascalia.lat');
insert into pascaldent.profiles (user_id, is_platform_admin, full_name, username) values
  ('dddddddd-0000-0000-0000-000000000001', true, 'Ana Pérez', 'ana.perez');

create function pg_temp.falla(sql text) returns boolean language plpgsql as $$
begin
  execute sql;
  return false;
exception when unique_violation or check_violation then return true;
end $$;

select pg_temp.check('usuario repetido se rechaza',
  pg_temp.falla($q$insert into pascaldent.profiles (user_id, is_platform_admin, username) values ('dddddddd-0000-0000-0000-000000000002', true, 'ana.perez')$q$));
select pg_temp.check('mayúsculas se rechazan',
  pg_temp.falla($q$insert into pascaldent.profiles (user_id, is_platform_admin, username) values ('dddddddd-0000-0000-0000-000000000002', true, 'Ana.Perez')$q$));
select pg_temp.check('menos de 3 caracteres se rechaza',
  pg_temp.falla($q$insert into pascaldent.profiles (user_id, is_platform_admin, username) values ('dddddddd-0000-0000-0000-000000000002', true, 'ab')$q$));
select pg_temp.check('más de 30 caracteres se rechaza',
  pg_temp.falla($q$insert into pascaldent.profiles (user_id, is_platform_admin, username) values ('dddddddd-0000-0000-0000-000000000002', true, repeat('a', 31))$q$));
select pg_temp.check('caracteres no permitidos se rechazan',
  pg_temp.falla($q$insert into pascaldent.profiles (user_id, is_platform_admin, username) values ('dddddddd-0000-0000-0000-000000000002', true, 'ana_perez')$q$));
insert into pascaldent.profiles (user_id, is_platform_admin) values
  ('dddddddd-0000-0000-0000-000000000003', true),
  ('dddddddd-0000-0000-0000-000000000004', true);
select pg_temp.check('varias cuentas sin usuario son válidas',
  (select count(*) from pascaldent.profiles where username is null and user_id::text like 'dddddddd%') = 2);

rollback;
