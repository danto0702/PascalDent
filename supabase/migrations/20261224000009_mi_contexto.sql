-- PascalDent · migración 32: sesión, clínica y permisos en una sola consulta.
-- Cada pantalla preguntaba por separado el perfil, la clínica y cada función (hasta 25 viajes a la base).
-- No abre nada nuevo: corre con los permisos de quien pregunta (RLS) y reutiliza las mismas funciones que ya decidían cada cosa.
begin;

create function pascaldent.my_context() returns jsonb
language sql stable security invoker set search_path = pascaldent, pg_temp as $$
  select jsonb_build_object(
    'user_id', p.user_id,
    'clinic_id', p.clinic_id,
    'full_name', p.full_name,
    'is_platform_admin', p.is_platform_admin,
    'role_code', r.code,
    -- null con clinic_id presente: clínica suspendida o usuario desactivado.
    'clinica', case when c.id is null then null else jsonb_build_object('name', c.name, 'ui_mode_code', c.ui_mode_code) end,
    'funciones', case when p.clinic_id is null then '{}'::jsonb else
      (select coalesce(jsonb_object_agg(f.code, pascaldent.feature_enabled(p.clinic_id, p.user_id, f.code)), '{}'::jsonb) from pascaldent.features f) end,
    'admin_clinica', pascaldent.is_clinic_admin(),
    'atiende', pascaldent.atiende_pacientes(),
    'firma_recepcion', pascaldent.can_reception_sign(),
    'llena_rips', pascaldent.can_fill_patient_rips(),
    'solo_consulta', pascaldent.solo_consulta(),
    'suscripcion', case when p.clinic_id is null then null else pascaldent.my_subscription() end)
  from pascaldent.profiles p
  left join pascaldent.roles r on r.id = p.role_id
  left join pascaldent.clinics c on c.id = p.clinic_id
  where p.user_id = (select auth.uid())
$$;
revoke all on function pascaldent.my_context() from public, anon;
grant execute on function pascaldent.my_context() to authenticated;

commit;
