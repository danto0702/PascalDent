-- Funciones de contexto, cascada de feature flags y Row Level Security en TODAS las tablas.

-- ───────── Funciones de contexto (SECURITY DEFINER, search_path fijo) ─────────

create function public.current_clinic_id() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select p.clinic_id from public.profiles p where p.user_id = auth.uid()
$$;

create function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select p.is_platform_admin from public.profiles p where p.user_id = auth.uid()), false)
$$;

-- Dueño o administrador de la clínica actual.
create function public.is_clinic_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((
    select r.code in ('owner', 'admin')
    from public.profiles p join public.roles r on r.id = p.role_id
    where p.user_id = auth.uid() and p.clinic_id is not null
  ), false)
$$;

-- ───────── Cascada de feature flags ─────────
-- Plan (techo) → clínica (o modo de interfaz) → rol → usuario. Gana el nivel más específico con
-- fila explícita, pero nunca se habilita lo que el plan no incluye; además se exigen depends_on.

create function public._feature_enabled_core(p_clinic uuid, p_user uuid, p_code text, p_depth int default 0)
returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_deps text[];
  v_val boolean;
  v_x boolean;
  v_role uuid;
  v_mode text;
  d text;
begin
  if p_depth > 8 or p_clinic is null or p_code is null then return false; end if;

  select f.depends_on into v_deps from public.features f where f.code = p_code;
  if not found then return false; end if;

  -- 1. Plan: techo.
  if not exists (
    select 1 from public.clinics c join public.plan_features pf on pf.plan_id = c.plan_id
    where c.id = p_clinic and pf.feature_code = p_code
  ) then return false; end if;

  -- 2. Clínica: fila explícita; si no hay, el modo de interfaz de la clínica.
  select cf.enabled into v_x from public.clinic_features cf
    where cf.clinic_id = p_clinic and cf.feature_code = p_code;
  if found then
    v_val := v_x;
  else
    select c.ui_mode_code into v_mode from public.clinics c where c.id = p_clinic;
    v_val := exists (select 1 from public.ui_mode_features m where m.mode_code = v_mode and m.feature_code = p_code);
  end if;

  if p_user is not null then
    -- 3. Rol del usuario en esa clínica (la fila de la clínica prevalece sobre el valor global).
    select p.role_id into v_role from public.profiles p where p.user_id = p_user and p.clinic_id = p_clinic;
    if v_role is not null then
      select rf.enabled into v_x from public.role_features rf
        where rf.role_id = v_role and rf.feature_code = p_code
          and (rf.clinic_id is null or rf.clinic_id = p_clinic)
        order by rf.clinic_id nulls last limit 1;
      if found then v_val := v_x; end if;
    end if;

    -- 4. Usuario.
    select uf.enabled into v_x from public.user_features uf
      where uf.user_id = p_user and uf.clinic_id = p_clinic and uf.feature_code = p_code;
    if found then v_val := v_x; end if;
  end if;

  if not v_val then return false; end if;

  -- Dependencias: todas deben estar habilitadas para el mismo usuario.
  foreach d in array v_deps loop
    if not public._feature_enabled_core(p_clinic, p_user, d, p_depth + 1) then return false; end if;
  end loop;
  return true;
end $$;

-- Versión pública con guardas: nadie consulta flags de otra clínica.
create function public.feature_enabled(clinic uuid, "user" uuid, code text) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if public.is_platform_admin() then
    return public._feature_enabled_core(clinic, "user", code);
  elsif clinic is not null and clinic = public.current_clinic_id()
        and ("user" = auth.uid() or public.is_clinic_admin()) then
    return public._feature_enabled_core(clinic, "user", code);
  end if;
  return false;
end $$;

revoke all on function public._feature_enabled_core(uuid, uuid, text, int) from public, anon, authenticated;
revoke all on function public.feature_enabled(uuid, uuid, text) from public, anon;
revoke all on function public.current_clinic_id() from public, anon;
revoke all on function public.is_platform_admin() from public, anon;
revoke all on function public.is_clinic_admin() from public, anon;
grant execute on function public.feature_enabled(uuid, uuid, text) to authenticated;
grant execute on function public.current_clinic_id() to authenticated;
grant execute on function public.is_platform_admin() to authenticated;
grant execute on function public.is_clinic_admin() to authenticated;

-- ───────── Privilegios: anon sin acceso; authenticated filtrado por RLS ─────────

revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;
grant select, insert, update, delete on
  public.plans, public.features, public.plan_features, public.ui_modes, public.ui_mode_features,
  public.clinics, public.branches, public.chairs, public.clinic_features,
  public.roles, public.role_features, public.profiles, public.user_features
  to authenticated;
-- audit_log: solo lectura e inserción.
grant select, insert on public.audit_log to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- ───────── Row Level Security ─────────

alter table public.plans enable row level security;
alter table public.features enable row level security;
alter table public.plan_features enable row level security;
alter table public.ui_modes enable row level security;
alter table public.ui_mode_features enable row level security;
alter table public.clinics enable row level security;
alter table public.branches enable row level security;
alter table public.chairs enable row level security;
alter table public.clinic_features enable row level security;
alter table public.roles enable row level security;
alter table public.role_features enable row level security;
alter table public.profiles enable row level security;
alter table public.user_features enable row level security;
alter table public.audit_log enable row level security;
-- FORCE: ni el dueño de la tabla evita las políticas (service_role y postgres tienen BYPASSRLS).
alter table public.plans force row level security;
alter table public.features force row level security;
alter table public.plan_features force row level security;
alter table public.ui_modes force row level security;
alter table public.ui_mode_features force row level security;
alter table public.clinics force row level security;
alter table public.branches force row level security;
alter table public.chairs force row level security;
alter table public.clinic_features force row level security;
alter table public.roles force row level security;
alter table public.role_features force row level security;
alter table public.profiles force row level security;
alter table public.user_features force row level security;
alter table public.audit_log force row level security;

-- Catálogos globales: lectura para usuarios autenticados, escritura solo super administrador.
do $$
declare t text;
begin
  foreach t in array array['plans', 'features', 'plan_features', 'ui_modes', 'ui_mode_features'] loop
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_select', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()))', t || '_platform_all', t);
  end loop;
end $$;

-- clinics: cada usuario ve su clínica; solo el super administrador crea, borra o cambia plan/modo/estado.
create policy clinics_select on public.clinics for select to authenticated
  using (id = (select public.current_clinic_id()) or (select public.is_platform_admin()));
create policy clinics_platform_all on public.clinics for all to authenticated
  using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));
create policy clinics_update_admin on public.clinics for update to authenticated
  using (id = (select public.current_clinic_id()) and (select public.is_clinic_admin()))
  with check (id = (select public.current_clinic_id()));

create function public.clinics_guard_columns() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_platform_admin()
     and (new.plan_id, new.ui_mode_code, new.status, new.slug)
         is distinct from (old.plan_id, old.ui_mode_code, old.status, old.slug) then
    raise exception 'solo el super administrador puede cambiar plan, modo, estado o slug' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger clinics_guard_columns before update on public.clinics
  for each row execute function public.clinics_guard_columns();

-- Tablas con clinic_id: lectura de la propia clínica; escritura de dueño/admin; super administrador total.
do $$
declare t text;
begin
  foreach t in array array['branches', 'chairs', 'clinic_features'] loop
    execute format('create policy %I on public.%I for select to authenticated using (clinic_id = (select public.current_clinic_id()) or (select public.is_platform_admin()))', t || '_select', t);
    execute format('create policy %I on public.%I for all to authenticated using (clinic_id = (select public.current_clinic_id()) and (select public.is_clinic_admin())) with check (clinic_id = (select public.current_clinic_id()) and (select public.is_clinic_admin()))', t || '_admin_all', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()))', t || '_platform_all', t);
  end loop;
end $$;

-- roles: los de sistema (clinic_id nulo) los ve todo el mundo; los propios, su clínica.
create policy roles_select on public.roles for select to authenticated
  using (clinic_id is null or clinic_id = (select public.current_clinic_id()) or (select public.is_platform_admin()));
create policy roles_admin_all on public.roles for all to authenticated
  using (clinic_id = (select public.current_clinic_id()) and (select public.is_clinic_admin()))
  with check (clinic_id = (select public.current_clinic_id()) and (select public.is_clinic_admin()) and not is_system);
create policy roles_platform_all on public.roles for all to authenticated
  using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));

create policy role_features_select on public.role_features for select to authenticated
  using (clinic_id is null or clinic_id = (select public.current_clinic_id()) or (select public.is_platform_admin()));
create policy role_features_admin_all on public.role_features for all to authenticated
  using (clinic_id = (select public.current_clinic_id()) and (select public.is_clinic_admin()))
  with check (
    clinic_id = (select public.current_clinic_id()) and (select public.is_clinic_admin())
    and exists (select 1 from public.roles r where r.id = role_id and (r.clinic_id is null or r.clinic_id = role_features.clinic_id))
  );
create policy role_features_platform_all on public.role_features for all to authenticated
  using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));

-- profiles: ve a sus compañeros de clínica; dueño/admin gestionan la clínica sin poder crear super administradores.
create policy profiles_select on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or clinic_id = (select public.current_clinic_id()) or (select public.is_platform_admin()));
create policy profiles_admin_all on public.profiles for all to authenticated
  using (clinic_id = (select public.current_clinic_id()) and (select public.is_clinic_admin()) and not is_platform_admin)
  with check (
    clinic_id = (select public.current_clinic_id()) and (select public.is_clinic_admin()) and not is_platform_admin
    and exists (select 1 from public.roles r where r.id = role_id and (r.clinic_id is null or r.clinic_id = profiles.clinic_id))
  );
create policy profiles_platform_all on public.profiles for all to authenticated
  using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));

-- user_features: el usuario ve los suyos; dueño/admin gestionan los de su clínica.
create policy user_features_select on public.user_features for select to authenticated
  using (
    (user_id = (select auth.uid()) and clinic_id = (select public.current_clinic_id()))
    or (clinic_id = (select public.current_clinic_id()) and (select public.is_clinic_admin()))
    or (select public.is_platform_admin())
  );
create policy user_features_admin_all on public.user_features for all to authenticated
  using (clinic_id = (select public.current_clinic_id()) and (select public.is_clinic_admin()))
  with check (
    clinic_id = (select public.current_clinic_id()) and (select public.is_clinic_admin())
    and exists (select 1 from public.profiles p where p.user_id = user_features.user_id and p.clinic_id = user_features.clinic_id)
  );
create policy user_features_platform_all on public.user_features for all to authenticated
  using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));

-- audit_log: solo SELECT (dueño/admin de la clínica o super administrador) e INSERT propio. Sin UPDATE/DELETE.
create policy audit_log_select on public.audit_log for select to authenticated
  using (
    (clinic_id = (select public.current_clinic_id()) and (select public.is_clinic_admin()))
    or (select public.is_platform_admin())
  );
create policy audit_log_insert on public.audit_log for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (clinic_id = (select public.current_clinic_id()) or (select public.is_platform_admin()))
  );
