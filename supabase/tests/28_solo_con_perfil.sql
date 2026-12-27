-- Una cuenta de otra aplicación (sin perfil) no lee nada de PascalDent, ni siquiera los catálogos generales.
\set ON_ERROR_STOP on
begin;
create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FALLA: %', label; end if;
  raise notice 'OK: %', label;
end $$;
-- Tablas de pascaldent en las que el usuario n puede leer al menos una fila.
create function pg_temp.legibles(n int) returns text[] language plpgsql as $$
declare t record; hay boolean; r text[] := '{}';
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '28000000-0000-4000-8000-00000000000' || n)::text, true);
  set local role authenticated;
  for t in select tablename from pg_tables where schemaname = 'pascaldent' order by 1 loop
    begin
      execute format('select exists (select 1 from pascaldent.%I)', t.tablename) into hay;
      if hay then r := r || t.tablename::text; end if;
    exception when insufficient_privilege then null;
    end;
  end loop;
  reset role;
  return r;
end $$;

insert into auth.users (id, email) select ('28000000-0000-4000-8000-00000000000' || n)::uuid, 'u' || n || '@perfil' from generate_series(1, 4) n;
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code, status)
select x.id::uuid, x.s, x.s, p.id, 'simple', x.e from pascaldent.plans p,
  (values ('28a00000-0000-4000-8000-00000000000a', 'perfil-activa', 'activa'), ('28b00000-0000-4000-8000-00000000000b', 'perfil-cancelada', 'cancelada')) x(id, s, e) where p.code = 'basico';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select ('28000000-0000-4000-8000-00000000000' || u.n)::uuid, u.c::uuid, r.id, 'Dueña' from pascaldent.roles r,
  (values (1, '28a00000-0000-4000-8000-00000000000a'), (3, '28b00000-0000-4000-8000-00000000000b')) u(n, c) where r.code = 'owner' and r.clinic_id is null;
insert into pascaldent.profiles (user_id, is_platform_admin, full_name) values ('28000000-0000-4000-8000-000000000004', true, 'Plataforma');

select pg_temp.check('sin perfil no se lee ninguna tabla', pg_temp.legibles(2) = '{}');
select pg_temp.check('con perfil se leen los catálogos', pg_temp.legibles(1) @> array['features', 'plans', 'roles', 'ui_modes', 'holidays_co', 'payment_methods', 'clinics', 'profiles']);
select pg_temp.check('la plataforma también', pg_temp.legibles(4) @> array['features', 'plans', 'roles', 'clinics']);
select pg_temp.check('la clínica cancelada sigue sin ver clínicas ni pacientes', not pg_temp.legibles(3) && array['clinics', 'patients']);
select pg_temp.check('sin sesión no se puede preguntar por el perfil', not has_function_privilege('anon', 'pascaldent.tiene_perfil()', 'execute'));
rollback;
