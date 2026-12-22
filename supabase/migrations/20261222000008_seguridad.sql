begin;

-- Revisión de seguridad.
-- * Clínica suspendida o cancelada, o usuario desactivado: pierde el acceso en el acto (antes, el usuario desactivado conservaba
--   el acceso hasta que vencía su sesión, y suspender la clínica no cortaba nada).
-- * Usuarios, roles y funciones los cambia solo el super administrador. La app nunca ofreció otra cosa, pero la base lo permitía.
-- * La auditoría no se escribe a mano: solo las funciones de la base y el super administrador.

create function pascaldent._cuenta_activa() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select exists (select 1 from auth.users u where u.id = auth.uid() and (u.banned_until is null or u.banned_until <= now()))
$$;
revoke all on function pascaldent._cuenta_activa() from public, anon, authenticated;

create or replace function pascaldent.current_clinic_id() returns uuid
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select p.clinic_id from pascaldent.profiles p join pascaldent.clinics c on c.id = p.clinic_id
  where p.user_id = auth.uid() and c.status = 'activa' and pascaldent._cuenta_activa()
$$;

create or replace function pascaldent.is_platform_admin() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce((select p.is_platform_admin from pascaldent.profiles p where p.user_id = auth.uid()), false) and pascaldent._cuenta_activa()
$$;

create or replace function pascaldent.is_clinic_admin() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce((
    select r.code in ('owner', 'admin')
    from pascaldent.profiles p join pascaldent.roles r on r.id = p.role_id
    where p.user_id = auth.uid() and p.clinic_id = pascaldent.current_clinic_id()
  ), false)
$$;

create or replace function pascaldent.current_role_code() returns text
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select r.code from pascaldent.profiles p join pascaldent.roles r on r.id = p.role_id
  where p.user_id = auth.uid() and p.clinic_id = pascaldent.current_clinic_id()
$$;

drop policy profiles_admin_all on pascaldent.profiles;
drop policy clinic_features_admin_all on pascaldent.clinic_features;
drop policy role_features_admin_all on pascaldent.role_features;
drop policy user_features_admin_all on pascaldent.user_features;
drop policy roles_admin_all on pascaldent.roles;

drop policy audit_log_insert on pascaldent.audit_log;
create policy audit_log_insert on pascaldent.audit_log for insert to authenticated
  with check (user_id = (select auth.uid()) and (select pascaldent.is_platform_admin()));

commit;
