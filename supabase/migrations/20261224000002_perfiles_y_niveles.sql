begin;

-- Perfiles y niveles.
--   * «También atiende pacientes» no es una columna nueva: es tener un profesional ACTIVO vinculado a la cuenta (una sola verdad).
--   * El administrador solo entra a la historia clínica si atiende pacientes. El dueño la conserva siempre.
--   * Rol «Auxiliar integral»: recepción, caja y apoyo en la historia, que consulta pero no escribe ni firma.
--   * clinics.nivel (1 a 4): cómo es el consultorio. Solo orienta al armar la clínica; no da ni quita permisos ni cambia el precio.

create function pascaldent.atiende_pacientes() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select exists (select 1 from pascaldent.professionals x
                 where x.clinic_id = pascaldent.current_clinic_id() and x.profile_id = auth.uid() and x.activo)
$$;
revoke all on function pascaldent.atiende_pacientes() from public, anon;
grant execute on function pascaldent.atiende_pacientes() to authenticated;

-- ───────── Historia clínica ─────────
create or replace function pascaldent.can_read_history() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(r in ('owner', 'profesional', 'asistente', 'auxiliar') or (r = 'admin' and pascaldent.atiende_pacientes()), false)
  from (select pascaldent.current_role_code() as r) x
$$;
create or replace function pascaldent.can_write_history() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(r in ('owner', 'profesional') or (r = 'admin' and pascaldent.atiende_pacientes()), false)
  from (select pascaldent.current_role_code() as r) x
$$;

-- ───────── Auxiliar integral: lo de recepción (que ya cobra) más la consulta de la historia, como el asistente ─────────
insert into pascaldent.roles (clinic_id, code, name, is_system) values (null, 'auxiliar', 'Auxiliar integral', true);
insert into pascaldent.role_features (role_id, clinic_id, feature_code, enabled)
select a.id, null, rf.feature_code, false
from pascaldent.roles a, pascaldent.role_features rf join pascaldent.roles r on r.id = rf.role_id
where a.code = 'auxiliar' and a.clinic_id is null and r.code = 'recepcion' and r.clinic_id is null and rf.clinic_id is null and not rf.enabled
  and rf.feature_code not in ('historia_clinica', 'odontograma', 'evoluciones', 'recetas', 'consentimientos');

create or replace function pascaldent.can_read_budgets() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(pascaldent.current_role_code() in ('owner', 'admin', 'profesional', 'recepcion', 'auxiliar', 'caja'), false)
$$;
create or replace function pascaldent.can_write_budgets() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(pascaldent.current_role_code() in ('owner', 'admin', 'profesional', 'recepcion', 'auxiliar'), false)
$$;
create or replace function pascaldent.can_collect() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(pascaldent.current_role_code() in ('owner', 'admin', 'recepcion', 'auxiliar', 'caja'), false)
$$;
create or replace function pascaldent.can_view_account() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(pascaldent.current_role_code() in ('owner', 'admin', 'profesional', 'recepcion', 'auxiliar', 'caja'), false)
$$;

-- Funciones largas donde solo cambia la condición del rol: se reemplaza esa condición y nada más. Si no aparece, la migración falla.
do $$
declare
  v_def text; v_nueva text; c record;
begin
  for c in select * from (values
    ('pascaldent.can_fill_patient_rips()', $a$pascaldent.current_role_code() = 'recepcion'$a$, $b$pascaldent.current_role_code() in ('recepcion', 'auxiliar')$b$),
    -- El administrador que no atiende hace firmar como recepción: elige al profesional y no ve la historia.
    ('pascaldent.can_reception_sign()', $a$pascaldent.current_role_code() = 'recepcion'$a$,
     $b$pascaldent.current_role_code() in ('recepcion', 'auxiliar') or (pascaldent.current_role_code() = 'admin' and not pascaldent.atiende_pacientes())$b$),
    ('pascaldent.home_summary()', $a$v_admin or v_rol = 'recepcion'$a$, $b$v_admin or v_rol in ('recepcion', 'auxiliar')$b$)
  ) as t(fn, antes, despues) loop
    v_def := pg_get_functiondef(c.fn::regprocedure);
    v_nueva := replace(v_def, c.antes, c.despues);
    if v_nueva = v_def then raise exception 'no se encontró la condición del rol en %', c.fn; end if;
    execute v_nueva;
  end loop;
end $$;

-- ───────── Un administrador no se da la historia a sí mismo ─────────
-- Vincular o activar un profesional con la cuenta de un administrador le abre la historia: solo el dueño o la plataforma.
create function pascaldent.professionals_atiende_guard() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  if new.profile_id is null or not new.activo then return new; end if;
  if tg_op = 'UPDATE' and new.profile_id is not distinct from old.profile_id and old.activo then return new; end if;
  if auth.uid() is null or pascaldent.is_platform_admin() or pascaldent.current_role_code() = 'owner' then return new; end if;
  if exists (select 1 from pascaldent.profiles p join pascaldent.roles r on r.id = p.role_id where p.user_id = new.profile_id and r.code = 'admin') then
    raise exception 'solo el dueño decide si un administrador atiende pacientes' using errcode = '42501', hint = 'solo_dueno_atiende';
  end if;
  return new;
end $$;
revoke all on function pascaldent.professionals_atiende_guard() from public, anon, authenticated;
create trigger professionals_atiende_guard before insert or update on pascaldent.professionals
  for each row execute function pascaldent.professionals_atiende_guard();

-- ───────── Perfil de un usuario: rol y «también atiende pacientes» (solo la plataforma) ─────────
-- Profesional siempre atiende; dueño y administrador, si se marca; los demás, nunca.
-- Quitar la marca desactiva al profesional: conserva su historial y sus citas, pero ya no recibe nuevas.
create function pascaldent.set_user_profile(p_user uuid, p_role uuid, p_atiende boolean) returns jsonb
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  p pascaldent.profiles; r pascaldent.roles; v_antes text; x pascaldent.professionals;
  v_atiende boolean; v_citas int := 0; v_nombre text;
begin
  if not pascaldent.is_platform_admin() then raise exception 'solo el super administrador' using errcode = '42501', hint = 'sin_permiso'; end if;
  select * into p from pascaldent.profiles where user_id = p_user for update;
  if p.user_id is null or p.clinic_id is null or p.is_platform_admin then
    raise exception 'ese usuario no pertenece a una clínica' using errcode = '23503', hint = 'no_existe';
  end if;
  select * into r from pascaldent.roles where id = p_role and (clinic_id is null or clinic_id = p.clinic_id);
  if r.id is null then raise exception 'ese rol no existe' using errcode = '23503', hint = 'rol_no_existe'; end if;
  perform 1 from pascaldent.clinics where id = p.clinic_id for update; -- dos cambios a la vez no dejan la clínica sin dueño
  select code into v_antes from pascaldent.roles where id = p.role_id;
  if v_antes = 'owner' and r.code <> 'owner' and not exists (
    select 1 from pascaldent.profiles o join pascaldent.roles ro on ro.id = o.role_id
    where o.clinic_id = p.clinic_id and o.user_id <> p_user and ro.code = 'owner') then
    raise exception 'la clínica se quedaría sin dueño' using errcode = '23514', hint = 'ultimo_dueno';
  end if;
  v_atiende := case r.code when 'profesional' then true when 'owner' then coalesce(p_atiende, false) when 'admin' then coalesce(p_atiende, false) else false end;

  update pascaldent.profiles set role_id = r.id where user_id = p_user;
  select * into x from pascaldent.professionals where clinic_id = p.clinic_id and profile_id = p_user;
  if v_atiende then
    v_nombre := left(coalesce(nullif(btrim(p.full_name), ''), p.username, 'Profesional'), 120);
    if x.id is null then
      -- Si la clínica ya lo tenía en la agenda sin cuenta, se usa ese registro en vez de duplicarlo.
      select * into x from pascaldent.professionals
      where clinic_id = p.clinic_id and profile_id is null and lower(btrim(nombre)) = lower(v_nombre) order by activo desc, created_at limit 1;
    end if;
    if x.id is null then
      insert into pascaldent.professionals (clinic_id, profile_id, nombre, color)
      values (p.clinic_id, p_user, v_nombre, (array['#2A5C91', '#0F766E', '#7A5100', '#6B3FA0', '#A12F29', '#1D6A44', '#B45309', '#475A6E'])
        [1 + (select count(*) from pascaldent.professionals where clinic_id = p.clinic_id)::int % 8]);
    else
      update pascaldent.professionals set profile_id = p_user, activo = true where id = x.id and (profile_id is null or not activo);
    end if;
  elsif x.id is not null and x.activo then
    update pascaldent.professionals set activo = false where id = x.id;
    select count(*) into v_citas from pascaldent.appointments a
    where a.clinic_id = p.clinic_id and a.professional_id = x.id and a.inicio > now() and a.estado in ('agendada', 'confirmada');
  end if;

  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
  values (p.clinic_id, auth.uid(), 'usuario.perfil', 'profiles', p_user::text,
          jsonb_build_object('rol', v_antes, 'atiende', coalesce(x.activo and x.profile_id = p_user, false)), jsonb_build_object('rol', r.code, 'atiende', v_atiende));
  return jsonb_build_object('rol', r.code, 'atiende', v_atiende, 'citas_futuras', v_citas);
end $$;
revoke all on function pascaldent.set_user_profile(uuid, uuid, boolean) from public, anon;
grant execute on function pascaldent.set_user_profile(uuid, uuid, boolean) to authenticated;

-- Quiénes atienden, para la lista de usuarios de la plataforma (que no lee la agenda de las clínicas).
create function pascaldent.usuarios_que_atienden() returns setof uuid
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select x.profile_id from pascaldent.professionals x join pascaldent.profiles p on p.user_id = x.profile_id and p.clinic_id = x.clinic_id
  where x.activo and pascaldent.is_platform_admin()
$$;
revoke all on function pascaldent.usuarios_que_atienden() from public, anon;
grant execute on function pascaldent.usuarios_que_atienden() to authenticated;

-- ───────── Nivel del consultorio ─────────
alter table pascaldent.clinics add column nivel smallint check (nivel between 1 and 4);
comment on column pascaldent.clinics.nivel is '1 consultorio propio, 2 con apoyo, 3 en equipo, 4 clínica. Solo orienta; no da permisos.';
create or replace function pascaldent.clinics_guard_columns() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin
  if current_user in ('authenticated', 'anon') and not pascaldent.is_platform_admin()
     and (new.plan_id, new.ui_mode_code, new.status, new.slug, new.nivel)
         is distinct from (old.plan_id, old.ui_mode_code, old.status, old.slug, old.nivel) then
    raise exception 'solo el super administrador puede cambiar plan, modo, estado, nivel o slug' using errcode = '42501';
  end if;
  return new;
end $$;

commit;
