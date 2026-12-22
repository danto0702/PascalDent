-- Revisión de seguridad: suspensión, desactivación, escalada de permisos y aislamiento de TODAS las tablas.
begin;
create function pg_temp.check(n text, ok boolean) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FALLÓ: %', n; end if; raise notice 'ok: %', n; end $$;

insert into auth.users (id, email) values
  ('18181818-0000-0000-0000-000000000001', 'd1@x.co'), ('18181818-0000-0000-0000-000000000002', 'r1@x.co'),
  ('18181818-0000-0000-0000-000000000003', 'd2@x.co'), ('18181818-0000-0000-0000-000000000004', 'ajeno@x.co'),
  ('18181818-0000-0000-0000-000000000005', 'super@x.co');
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select v.id::uuid, v.n, v.s, p.id, 'completo' from pascaldent.plans p,
  (values ('18a00000-0000-0000-0000-00000000000a', 'Seg A', 'seg-a'), ('18b00000-0000-0000-0000-00000000000b', 'Seg B', 'seg-b')) v(id, n, s) where p.code = 'premium';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select v.u::uuid, v.c::uuid, r.id, v.r from (values
  ('18181818-0000-0000-0000-000000000001', '18a00000-0000-0000-0000-00000000000a', 'owner'),
  ('18181818-0000-0000-0000-000000000002', '18a00000-0000-0000-0000-00000000000a', 'recepcion'),
  ('18181818-0000-0000-0000-000000000003', '18b00000-0000-0000-0000-00000000000b', 'owner')) v(u, c, r)
  join pascaldent.roles r on r.code = v.r and r.clinic_id is null;
insert into pascaldent.profiles (user_id, is_platform_admin, full_name) values ('18181818-0000-0000-0000-000000000005', true, 'Super');
insert into pascaldent.patients (clinic_id, nombres, apellidos, tipo_documento, numero_documento) values
  ('18a00000-0000-0000-0000-00000000000a', 'Ana', 'Prueba', 'CC', '1810001'), ('18b00000-0000-0000-0000-00000000000b', 'Beto', 'Prueba', 'CC', '1810002');

-- 1) Toda tabla con clinic_id tiene RLS forzada, y el dueño de A no ve una sola fila de otra clínica en ninguna.
do $$
declare t text; n bigint; k int := 0;
begin
  perform pg_temp.check('RLS activa y forzada en todas las tablas', not exists (
    select 1 from pg_class where relnamespace = 'pascaldent'::regnamespace and relkind in ('r', 'p') and not (relrowsecurity and relforcerowsecurity)));
  perform set_config('request.jwt.claims', '{"sub":"18181818-0000-0000-0000-000000000001"}', true);
  set local role authenticated;
  for t in select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'clinic_id' and not a.attisdropped
           where c.relnamespace = 'pascaldent'::regnamespace and c.relkind = 'r' and has_table_privilege(c.oid, 'select') loop
    execute format('select count(*) from pascaldent.%I where clinic_id <> %L', t, '18a00000-0000-0000-0000-00000000000a') into n;
    if n <> 0 then raise exception 'FALLÓ: % deja ver % filas de otra clínica', t, n; end if;
    k := k + 1;
  end loop;
  reset role;
  perform pg_temp.check('se revisaron al menos 40 tablas (' || k || ')', k >= 40);
end $$;

-- 2) El dueño no se sube permisos, no agrega ni borra usuarios, no enciende funciones ni toca la auditoría.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"18181818-0000-0000-0000-000000000001"}', true);
select pg_temp.check('dueño activo: ve a su paciente y solo a él', (select count(*) from pascaldent.patients) = 1);
do $$
declare n int; q text; ok boolean;
begin
  foreach q in array array[
    $q$insert into pascaldent.profiles (user_id, clinic_id, role_id) select '18181818-0000-0000-0000-000000000004', '18a00000-0000-0000-0000-00000000000a', id from pascaldent.roles where code = 'admin' and clinic_id is null$q$,
    $q$insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values ('18a00000-0000-0000-0000-00000000000a', 'rips', true)$q$,
    $q$insert into pascaldent.user_features (user_id, clinic_id, feature_code, enabled) values ('18181818-0000-0000-0000-000000000002', '18a00000-0000-0000-0000-00000000000a', 'historia_clinica', true)$q$,
    $q$insert into pascaldent.roles (clinic_id, code, name) values ('18a00000-0000-0000-0000-00000000000a', 'inventado', 'Inventado')$q$,
    $q$insert into pascaldent.audit_log (clinic_id, user_id, action) values ('18a00000-0000-0000-0000-00000000000a', '18181818-0000-0000-0000-000000000001', 'falsa')$q$] loop
    ok := false;
    begin execute q; exception when insufficient_privilege then ok := true; end;
    perform pg_temp.check('dueño rechazado: ' || left(q, 45), ok);
  end loop;
  update pascaldent.profiles set full_name = 'x' where user_id = '18181818-0000-0000-0000-000000000002'; get diagnostics n = row_count;
  perform pg_temp.check('dueño no edita perfiles', n = 0);
  delete from pascaldent.profiles where clinic_id = '18a00000-0000-0000-0000-00000000000a'; get diagnostics n = row_count;
  perform pg_temp.check('dueño no borra perfiles', n = 0);
end $$;

-- 3) Usuario desactivado: pierde el acceso en el acto aunque su sesión siga viva; los demás no.
reset role;
update auth.users set banned_until = now() + interval '100 years' where id = '18181818-0000-0000-0000-000000000002';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"18181818-0000-0000-0000-000000000002"}', true);
select pg_temp.check('desactivado: sin clínica, rol, pacientes ni funciones', pascaldent.current_clinic_id() is null and pascaldent.current_role_code() is null
  and (select count(*) from pascaldent.patients) = 0 and not pascaldent.feature_enabled('18a00000-0000-0000-0000-00000000000a', '18181818-0000-0000-0000-000000000002', 'agenda'));
select set_config('request.jwt.claims', '{"sub":"18181818-0000-0000-0000-000000000001"}', true);
select pg_temp.check('el dueño sigue entrando', (select count(*) from pascaldent.patients) = 1);
reset role;
update auth.users set banned_until = now() - interval '1 day' where id = '18181818-0000-0000-0000-000000000002';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"18181818-0000-0000-0000-000000000002"}', true);
select pg_temp.check('sanción vencida: vuelve a entrar', pascaldent.current_clinic_id() is not null);

-- 4) Clínica suspendida o cancelada: nadie de ella entra; el super administrador sí; al reactivarla vuelve todo.
do $$
declare e text;
begin
  foreach e in array array['suspendida', 'cancelada'] loop
    reset role;
    update pascaldent.clinics set status = e where id = '18a00000-0000-0000-0000-00000000000a';
    set local role authenticated;
    perform set_config('request.jwt.claims', '{"sub":"18181818-0000-0000-0000-000000000001"}', true);
    perform pg_temp.check(e || ': el dueño no ve nada', pascaldent.current_clinic_id() is null and not pascaldent.is_clinic_admin()
      and (select count(*) from pascaldent.patients) = 0 and (select count(*) from pascaldent.audit_log) = 0);
    perform pg_temp.check(e || ': conserva su propio perfil (para mostrar el aviso)', (select count(*) from pascaldent.profiles) = 1);
    perform set_config('request.jwt.claims', '{"sub":"18181818-0000-0000-0000-000000000003"}', true);
    perform pg_temp.check(e || ': la otra clínica sigue igual', (select count(*) from pascaldent.patients) = 1);
    perform set_config('request.jwt.claims', '{"sub":"18181818-0000-0000-0000-000000000005"}', true);
    perform pg_temp.check(e || ': el super administrador la ve', exists (select 1 from pascaldent.clinics where id = '18a00000-0000-0000-0000-00000000000a'));
  end loop;
  update pascaldent.clinics set status = 'activa' where id = '18a00000-0000-0000-0000-00000000000a';
  perform set_config('request.jwt.claims', '{"sub":"18181818-0000-0000-0000-000000000001"}', true);
  perform pg_temp.check('reactivada: el dueño recupera todo', pascaldent.is_clinic_admin() and (select count(*) from pascaldent.patients) = 1);
end $$;

-- 5) Una cuenta de otro producto de la misma base, sin perfil aquí, no ve nada de ninguna clínica.
select set_config('request.jwt.claims', '{"sub":"18181818-0000-0000-0000-000000000004"}', true);
select pg_temp.check('sin perfil: no ve clínicas, perfiles ni pacientes', (select count(*) from pascaldent.clinics) = 0 and (select count(*) from pascaldent.profiles) = 0 and (select count(*) from pascaldent.patients) = 0);
rollback;
