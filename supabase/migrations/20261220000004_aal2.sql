begin;

-- F0-3: las escrituras sensibles exigen segundo factor (aal2).
-- is_aal2() lee el nivel de aseguramiento del JWT. Las lecturas siguen con aal1 para que el usuario
-- pueda llegar a la pantalla del código; todo INSERT/UPDATE/DELETE de platform_admin y clinic_admin exige aal2.

create function pascaldent.is_aal2() returns boolean
language sql stable set search_path = pascaldent, pg_temp as $$
  select coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
$$;
revoke all on function pascaldent.is_aal2() from public, anon;
grant execute on function pascaldent.is_aal2() to authenticated;

-- ───────── Catálogos globales: escritura solo del super administrador con aal2 ─────────
do $$
declare t text;
begin
  foreach t in array array['plans', 'features', 'plan_features', 'ui_modes', 'ui_mode_features'] loop
    execute format('drop policy %I on pascaldent.%I', t || '_platform_all', t);
    execute format('create policy %I on pascaldent.%I for all to authenticated using ((select pascaldent.is_platform_admin()) and (select pascaldent.is_aal2())) with check ((select pascaldent.is_platform_admin()) and (select pascaldent.is_aal2()))', t || '_platform_all', t);
  end loop;
end $$;

-- ───────── clinics ─────────
drop policy clinics_platform_all on pascaldent.clinics;
create policy clinics_platform_all on pascaldent.clinics for all to authenticated
  using ((select pascaldent.is_platform_admin()) and (select pascaldent.is_aal2()))
  with check ((select pascaldent.is_platform_admin()) and (select pascaldent.is_aal2()));
drop policy clinics_update_admin on pascaldent.clinics;
create policy clinics_update_admin on pascaldent.clinics for update to authenticated
  using (id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()) and (select pascaldent.is_aal2()))
  with check (id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_aal2()));

-- ───────── Tablas con clinic_id: dueño/admin y super administrador ─────────
do $$
declare t text;
begin
  foreach t in array array['branches', 'chairs', 'clinic_features'] loop
    execute format('drop policy %I on pascaldent.%I', t || '_admin_all', t);
    execute format('drop policy %I on pascaldent.%I', t || '_platform_all', t);
    execute format('create policy %I on pascaldent.%I for all to authenticated using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()) and (select pascaldent.is_aal2())) with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()) and (select pascaldent.is_aal2()))', t || '_admin_all', t);
    execute format('create policy %I on pascaldent.%I for all to authenticated using ((select pascaldent.is_platform_admin()) and (select pascaldent.is_aal2())) with check ((select pascaldent.is_platform_admin()) and (select pascaldent.is_aal2()))', t || '_platform_all', t);
  end loop;
end $$;

-- ───────── roles ─────────
drop policy roles_admin_all on pascaldent.roles;
create policy roles_admin_all on pascaldent.roles for all to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()) and (select pascaldent.is_aal2()))
  with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()) and (select pascaldent.is_aal2()) and not is_system);
drop policy roles_platform_all on pascaldent.roles;
create policy roles_platform_all on pascaldent.roles for all to authenticated
  using ((select pascaldent.is_platform_admin()) and (select pascaldent.is_aal2()))
  with check ((select pascaldent.is_platform_admin()) and (select pascaldent.is_aal2()));

-- ───────── role_features ─────────
drop policy role_features_admin_all on pascaldent.role_features;
create policy role_features_admin_all on pascaldent.role_features for all to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()) and (select pascaldent.is_aal2()))
  with check (
    clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()) and (select pascaldent.is_aal2())
    and exists (select 1 from pascaldent.roles r where r.id = role_id and (r.clinic_id is null or r.clinic_id = role_features.clinic_id))
  );
drop policy role_features_platform_all on pascaldent.role_features;
create policy role_features_platform_all on pascaldent.role_features for all to authenticated
  using ((select pascaldent.is_platform_admin()) and (select pascaldent.is_aal2()))
  with check ((select pascaldent.is_platform_admin()) and (select pascaldent.is_aal2()));

-- ───────── profiles ─────────
drop policy profiles_admin_all on pascaldent.profiles;
create policy profiles_admin_all on pascaldent.profiles for all to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()) and (select pascaldent.is_aal2()) and not is_platform_admin)
  with check (
    clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()) and (select pascaldent.is_aal2()) and not is_platform_admin
    and exists (select 1 from pascaldent.roles r where r.id = role_id and (r.clinic_id is null or r.clinic_id = profiles.clinic_id))
  );
drop policy profiles_platform_all on pascaldent.profiles;
create policy profiles_platform_all on pascaldent.profiles for all to authenticated
  using ((select pascaldent.is_platform_admin()) and (select pascaldent.is_aal2()))
  with check ((select pascaldent.is_platform_admin()) and (select pascaldent.is_aal2()));

-- ───────── user_features ─────────
drop policy user_features_admin_all on pascaldent.user_features;
create policy user_features_admin_all on pascaldent.user_features for all to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()) and (select pascaldent.is_aal2()))
  with check (
    clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()) and (select pascaldent.is_aal2())
    and exists (select 1 from pascaldent.profiles p where p.user_id = user_features.user_id and p.clinic_id = user_features.clinic_id)
  );
drop policy user_features_platform_all on pascaldent.user_features;
create policy user_features_platform_all on pascaldent.user_features for all to authenticated
  using ((select pascaldent.is_platform_admin()) and (select pascaldent.is_aal2()))
  with check ((select pascaldent.is_platform_admin()) and (select pascaldent.is_aal2()));

commit;
