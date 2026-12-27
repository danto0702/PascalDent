-- La base comparte cuentas (auth.users) con otras aplicaciones: tener una cuenta no es tener acceso a PascalDent.
-- Los datos de las clínicas ya estaban cerrados. Aquí se cierran también los catálogos generales a quien no tiene perfil.
-- Son políticas RESTRICTIVAS: se suman a las que ya existen y no le dan a nadie un permiso nuevo.
create or replace function pascaldent.tiene_perfil() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from pascaldent.profiles p where p.user_id = (select auth.uid()))
$$;
revoke all on function pascaldent.tiene_perfil() from public, anon;
grant execute on function pascaldent.tiene_perfil() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['features', 'plans', 'plan_features', 'ui_modes', 'ui_mode_features', 'roles', 'role_features',
    'holidays_co', 'cups_catalog', 'cie10_catalog', 'payment_methods', 'rips_ref_tables', 'rips_ref_values'] loop
    execute format('drop policy if exists solo_con_perfil on pascaldent.%I', t);
    execute format('create policy solo_con_perfil on pascaldent.%I as restrictive for select to authenticated using ((select pascaldent.tiene_perfil()))', t);
  end loop;
end $$;
