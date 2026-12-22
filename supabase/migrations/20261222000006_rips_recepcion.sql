begin;

-- Recepción llena los «Datos para RIPS» del paciente (decisión del dueño de la plataforma, 22 de diciembre de 2026).
-- La feature «rips» depende de la historia clínica, que recepción no ve. Por eso NO se le enciende la feature: se crea un permiso
-- propio solo para esos campos de la ficha. El NIT, las sedes, los profesionales y los convenios siguen cerrados.
-- Se apaga con: RIPS apagado en la clínica o una fila false del usuario.
create function pascaldent.can_fill_patient_rips() returns boolean
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent.current_clinic_id();
  v_user uuid := auth.uid();
begin
  if v_clinic is null or v_user is null then return false; end if;
  if pascaldent._feature_enabled_core(v_clinic, v_user, 'rips') then return true; end if;
  return coalesce(pascaldent.current_role_code() = 'recepcion', false)
    and pascaldent._feature_enabled_core(v_clinic, null, 'rips')
    and pascaldent._feature_enabled_core(v_clinic, v_user, 'pacientes')
    and not exists (select 1 from pascaldent.user_features u
                    where u.user_id = v_user and u.clinic_id = v_clinic and u.feature_code = 'rips' and not u.enabled);
end $$;
revoke all on function pascaldent.can_fill_patient_rips() from public, anon;
grant execute on function pascaldent.can_fill_patient_rips() to authenticated;

create or replace function pascaldent.patients_rips_guard() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_tu text; v_pr text; v_po text;
begin
  if tg_op = 'UPDATE' then v_tu := old.tipo_usuario_rips; v_pr := old.pais_residencia; v_po := old.pais_origen; end if;
  if (new.tipo_usuario_rips, new.pais_residencia, new.pais_origen) is distinct from (v_tu, v_pr, v_po) then
    if new.clinic_id is distinct from pascaldent.current_clinic_id() or not pascaldent.can_fill_patient_rips() then
      perform pascaldent._rips_exigir_feature(new.clinic_id);
    end if;
    if new.tipo_usuario_rips is distinct from v_tu then perform pascaldent._rips_exigir_codigo('RIPSTipoUsuarioVersion2', new.tipo_usuario_rips); end if;
    if new.pais_residencia is distinct from v_pr then perform pascaldent._rips_exigir_codigo('Pais', new.pais_residencia); end if;
    if new.pais_origen is distinct from v_po then perform pascaldent._rips_exigir_codigo('Pais', new.pais_origen); end if;
  end if;
  return new;
end $$;

commit;
