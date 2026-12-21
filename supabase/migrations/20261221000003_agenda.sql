begin;

-- Módulo de Agenda (F1-2). Todo vive en el esquema pascaldent.
-- Reglas: RLS forzada; cada clínica ve solo lo suyo y solo con la feature «agenda»; la configuración la escribe
-- únicamente dueño/admin; NUNCA borrado físico (sin permiso ni política DELETE: se inactiva o se cancela);
-- toda alta y cambio queda en audit_log; el historial de estados de cada cita en appointment_status_log.
--
-- Profesionales: tabla propia pascaldent.professionals (y no «profiles con un flag») porque (1) un profesional puede
-- agendarse sin tener cuenta de acceso, (2) la suscripción cobra por profesional, (3) tiene datos propios
-- (color, especialidad) y (4) se puede inactivar sin desactivar la cuenta. profile_id es opcional y enlaza con la cuenta.

-- Las tablas existentes necesitan estas llaves para los vínculos «misma clínica» (llave compuesta).
alter table pascaldent.patients add constraint patients_id_clinic_key unique (id, clinic_id);
alter table pascaldent.chairs add constraint chairs_id_clinic_key unique (id, clinic_id);
alter table pascaldent.chairs add column activa boolean not null default true;

-- ───────── Festivos de Colombia (catálogo global, solo lectura) ─────────
-- Ley Emiliani (Ley 51 de 1983): los festivos de santos y de la Pascua se trasladan al lunes siguiente.
create table pascaldent.holidays_co (
  fecha date primary key,
  nombre text not null,
  tipo text not null check (tipo in ('fijo', 'emiliani', 'pascua', 'pascua_emiliani'))
);
alter table pascaldent.holidays_co enable row level security;
alter table pascaldent.holidays_co force row level security;
revoke all on pascaldent.holidays_co from anon, authenticated;
grant select on pascaldent.holidays_co to authenticated;
create policy holidays_co_select on pascaldent.holidays_co for select to authenticated using (true);

insert into pascaldent.holidays_co (fecha, nombre, tipo) values
  ('2026-01-01', 'Año Nuevo', 'fijo'),
  ('2026-01-12', 'Día de los Reyes Magos', 'emiliani'),
  ('2026-03-23', 'Día de San José', 'emiliani'),
  ('2026-04-02', 'Jueves Santo', 'pascua'),
  ('2026-04-03', 'Viernes Santo', 'pascua'),
  ('2026-05-01', 'Día del Trabajo', 'fijo'),
  ('2026-05-18', 'Ascensión del Señor', 'pascua_emiliani'),
  ('2026-06-08', 'Corpus Christi', 'pascua_emiliani'),
  ('2026-06-15', 'Sagrado Corazón de Jesús', 'pascua_emiliani'),
  ('2026-06-29', 'San Pedro y San Pablo', 'emiliani'),
  ('2026-07-20', 'Día de la Independencia', 'fijo'),
  ('2026-08-07', 'Batalla de Boyacá', 'fijo'),
  ('2026-08-17', 'Asunción de la Virgen', 'emiliani'),
  ('2026-10-12', 'Día de la Raza', 'emiliani'),
  ('2026-11-02', 'Día de Todos los Santos', 'emiliani'),
  ('2026-11-16', 'Independencia de Cartagena', 'emiliani'),
  ('2026-12-08', 'Inmaculada Concepción', 'fijo'),
  ('2026-12-25', 'Navidad', 'fijo'),
  ('2027-01-01', 'Año Nuevo', 'fijo'),
  ('2027-01-11', 'Día de los Reyes Magos', 'emiliani'),
  ('2027-03-22', 'Día de San José', 'emiliani'),
  ('2027-03-25', 'Jueves Santo', 'pascua'),
  ('2027-03-26', 'Viernes Santo', 'pascua'),
  ('2027-05-01', 'Día del Trabajo', 'fijo'),
  ('2027-05-10', 'Ascensión del Señor', 'pascua_emiliani'),
  ('2027-05-31', 'Corpus Christi', 'pascua_emiliani'),
  ('2027-06-07', 'Sagrado Corazón de Jesús', 'pascua_emiliani'),
  ('2027-07-05', 'San Pedro y San Pablo', 'emiliani'),
  ('2027-07-20', 'Día de la Independencia', 'fijo'),
  ('2027-08-07', 'Batalla de Boyacá', 'fijo'),
  ('2027-08-16', 'Asunción de la Virgen', 'emiliani'),
  ('2027-10-18', 'Día de la Raza', 'emiliani'),
  ('2027-11-01', 'Día de Todos los Santos', 'emiliani'),
  ('2027-11-15', 'Independencia de Cartagena', 'emiliani'),
  ('2027-12-08', 'Inmaculada Concepción', 'fijo'),
  ('2027-12-25', 'Navidad', 'fijo');

create function pascaldent.holiday_name(p_fecha date) returns text
language sql stable security invoker set search_path = pascaldent, pg_temp as $$
  select h.nombre from pascaldent.holidays_co h where h.fecha = p_fecha
$$;
revoke all on function pascaldent.holiday_name(date) from public, anon;
grant execute on function pascaldent.holiday_name(date) to authenticated;

-- ───────── Auditoría genérica de las tablas de la agenda ─────────
-- SECURITY DEFINER: el usuario no necesita escribir en audit_log. TG_ARGV[0] = prefijo de la acción.
create function pascaldent.agenda_audit() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_id text;
  v_accion text;
begin
  v_id := coalesce(to_jsonb(new) ->> 'id', new.clinic_id::text);
  if tg_op = 'INSERT' then
    insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
    values (new.clinic_id, auth.uid(), tg_argv[0] || '.insert', tg_table_name, v_id, null, to_jsonb(new));
  else
    v_accion := tg_argv[0] || '.update';
    if to_jsonb(new) ? 'estado' and to_jsonb(old) ->> 'estado' is distinct from to_jsonb(new) ->> 'estado' then
      v_accion := tg_argv[0] || '.' || (to_jsonb(new) ->> 'estado');
    end if;
    insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
    values (new.clinic_id, auth.uid(), v_accion, tg_table_name, v_id, to_jsonb(old), to_jsonb(new));
  end if;
  return null;
end $$;
revoke all on function pascaldent.agenda_audit() from public, anon, authenticated;

-- Condición común de las políticas: la clínica del usuario y la feature «agenda» encendida.
-- (se repite en cada política para que el plan de consulta use initplan, como en pacientes)

-- ───────── clinic_agenda_settings ─────────
create table pascaldent.clinic_agenda_settings (
  clinic_id uuid primary key references pascaldent.clinics(id),
  timezone text not null default 'America/Bogota',
  duracion_cita_min int not null default 30 check (duracion_cita_min between 5 and 480),
  intervalo_min int not null default 15 check (intervalo_min in (5, 10, 15, 20, 30)),
  politica_sobrecupo text not null default 'preguntar' check (politica_sobrecupo in ('preguntar', 'permitir', 'bloquear')),
  plantilla_whatsapp text not null default 'Hola {nombre}, te recordamos tu cita en {clinica} el {dia} a las {hora} con {profesional}. Responde SÍ para confirmar.'
    check (char_length(plantilla_whatsapp) between 1 and 1000),
  updated_at timestamptz not null default now()
);

-- ───────── professionals ─────────
create table pascaldent.professionals (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  profile_id uuid references pascaldent.profiles(user_id),
  nombre text not null check (char_length(btrim(nombre)) between 1 and 120),
  color text not null default '#2A5C91' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  especialidad text check (char_length(especialidad) <= 120),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, clinic_id)
);
create unique index professionals_profile_uidx on pascaldent.professionals (clinic_id, profile_id) where profile_id is not null;
create index professionals_clinic_idx on pascaldent.professionals (clinic_id, activo, nombre);

-- ───────── work_hours (horario semanal; varios tramos por día permiten el almuerzo) ─────────
-- dia_semana ISO: 1 = lunes … 7 = domingo. branch_id nulo = todas las sedes; professional_id nulo = horario general.
-- Si un profesional tiene tramos activos propios, la agenda usa solo los suyos; si no, los de la sede o los generales.
create table pascaldent.work_hours (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  branch_id uuid,
  professional_id uuid,
  dia_semana int not null check (dia_semana between 1 and 7),
  hora_inicio time not null,
  hora_fin time not null,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  check (hora_fin > hora_inicio),
  foreign key (branch_id, clinic_id) references pascaldent.branches(id, clinic_id),
  foreign key (professional_id, clinic_id) references pascaldent.professionals(id, clinic_id)
);
create index work_hours_clinic_idx on pascaldent.work_hours (clinic_id, professional_id, dia_semana) where activo;

-- ───────── schedule_blocks (festivos propios, vacaciones, almuerzo, reuniones) ─────────
create table pascaldent.schedule_blocks (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  branch_id uuid,
  professional_id uuid,
  inicio timestamptz not null,
  fin timestamptz not null,
  tipo text not null default 'otro' check (tipo in ('festivo', 'vacaciones', 'almuerzo', 'reunion', 'otro')),
  motivo text check (char_length(motivo) <= 200),
  activo boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (fin > inicio),
  foreign key (branch_id, clinic_id) references pascaldent.branches(id, clinic_id),
  foreign key (professional_id, clinic_id) references pascaldent.professionals(id, clinic_id)
);
create index schedule_blocks_clinic_idx on pascaldent.schedule_blocks (clinic_id, inicio) where activo;

-- ───────── visit_reasons (motivos de cita) ─────────
create table pascaldent.visit_reasons (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  nombre text not null check (char_length(btrim(nombre)) between 1 and 80),
  duracion_min int not null check (duracion_min between 5 and 480),
  color text not null default '#2A5C91' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  activo boolean not null default true,
  orden int not null default 0,
  created_at timestamptz not null default now(),
  unique (id, clinic_id),
  unique (clinic_id, nombre)
);

-- ───────── appointments ─────────
create table pascaldent.appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  branch_id uuid not null,
  chair_id uuid,
  professional_id uuid not null,
  patient_id uuid not null,
  visit_reason_id uuid,
  inicio timestamptz not null,
  fin timestamptz not null,
  estado text not null default 'agendada'
    check (estado in ('agendada', 'confirmada', 'en_sala', 'en_atencion', 'atendida', 'no_asistio', 'cancelada', 'reprogramada')),
  notas text check (char_length(notas) <= 2000),
  sobrecupo boolean not null default false,
  creada_por uuid default auth.uid(),
  motivo_cancelacion text check (char_length(motivo_cancelacion) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fin > inicio and fin <= inicio + interval '12 hours'),
  constraint appointments_cancelacion_con_motivo check (estado <> 'cancelada' or char_length(btrim(coalesce(motivo_cancelacion, ''))) > 0),
  foreign key (branch_id, clinic_id) references pascaldent.branches(id, clinic_id),
  foreign key (chair_id, clinic_id) references pascaldent.chairs(id, clinic_id),
  foreign key (professional_id, clinic_id) references pascaldent.professionals(id, clinic_id),
  foreign key (patient_id, clinic_id) references pascaldent.patients(id, clinic_id),
  foreign key (visit_reason_id, clinic_id) references pascaldent.visit_reasons(id, clinic_id)
);
create index appointments_prof_idx on pascaldent.appointments (clinic_id, professional_id, inicio);
create index appointments_chair_idx on pascaldent.appointments (clinic_id, chair_id, inicio) where chair_id is not null;
create index appointments_patient_idx on pascaldent.appointments (clinic_id, patient_id, inicio);
create index appointments_day_idx on pascaldent.appointments (clinic_id, inicio);

-- ───────── appointment_status_log (historial; solo se agrega) ─────────
create table pascaldent.appointment_status_log (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references pascaldent.clinics(id),
  appointment_id uuid not null references pascaldent.appointments(id),
  estado_anterior text,
  estado_nuevo text not null,
  inicio_anterior timestamptz,
  inicio_nuevo timestamptz,
  nota text,
  user_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index appointment_status_log_idx on pascaldent.appointment_status_log (clinic_id, appointment_id, created_at);
create trigger appointment_status_log_immutable before update or delete on pascaldent.appointment_status_log
  for each row execute function pascaldent.audit_log_immutable();
create trigger appointment_status_log_no_truncate before truncate on pascaldent.appointment_status_log
  for each statement execute function pascaldent.audit_log_immutable();

-- ───────── RLS y permisos ─────────
do $$
declare t text;
begin
  foreach t in array array['clinic_agenda_settings', 'professionals', 'work_hours', 'schedule_blocks', 'visit_reasons',
                           'appointments', 'appointment_status_log'] loop
    execute format('alter table pascaldent.%I enable row level security', t);
    execute format('alter table pascaldent.%I force row level security', t);
    execute format('revoke all on pascaldent.%I from anon, authenticated', t);
    -- Lectura: la propia clínica con la feature agenda.
    execute format($f$create policy %I on pascaldent.%I for select to authenticated
      using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'agenda')))$f$,
      t || '_select', t);
  end loop;

  -- Configuración: solo dueño o administrador escribe. Sin DELETE.
  foreach t in array array['clinic_agenda_settings', 'professionals', 'work_hours', 'schedule_blocks', 'visit_reasons'] loop
    execute format('grant select, insert, update on pascaldent.%I to authenticated', t);
    execute format($f$create policy %I on pascaldent.%I for insert to authenticated
      with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())
                  and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'agenda')))$f$, t || '_insert', t);
    execute format($f$create policy %I on pascaldent.%I for update to authenticated
      using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())
             and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'agenda')))
      with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())
                  and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'agenda')))$f$, t || '_update', t);
  end loop;
end $$;

-- Citas: cualquier usuario de la clínica con la feature agenda agenda y cambia. Sin DELETE.
grant select, insert, update on pascaldent.appointments to authenticated;
create policy appointments_insert on pascaldent.appointments for insert to authenticated
  with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'agenda')));
create policy appointments_update on pascaldent.appointments for update to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'agenda')))
  with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'agenda')));
-- Historial: solo lectura para el usuario; lo escribe el trigger.
grant select on pascaldent.appointment_status_log to authenticated;

-- ───────── Triggers de configuración ─────────
create function pascaldent.agenda_settings_before_write() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin
  -- Falla con 22023 si la zona horaria no existe.
  perform now() at time zone new.timezone;
  if tg_op = 'UPDATE' and new.clinic_id is distinct from old.clinic_id then
    raise exception 'la configuración no puede cambiar de clínica' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger clinic_agenda_settings_before_write before insert or update on pascaldent.clinic_agenda_settings
  for each row execute function pascaldent.agenda_settings_before_write();

-- clinic_id no cambia en las tablas de configuración.
create function pascaldent.agenda_guard_clinic() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin
  if new.clinic_id is distinct from old.clinic_id then
    raise exception 'el registro no puede cambiar de clínica' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger professionals_guard_clinic before update on pascaldent.professionals for each row execute function pascaldent.agenda_guard_clinic();
create trigger work_hours_guard_clinic before update on pascaldent.work_hours for each row execute function pascaldent.agenda_guard_clinic();
create trigger schedule_blocks_guard_clinic before update on pascaldent.schedule_blocks for each row execute function pascaldent.agenda_guard_clinic();
create trigger visit_reasons_guard_clinic before update on pascaldent.visit_reasons for each row execute function pascaldent.agenda_guard_clinic();

create trigger clinic_agenda_settings_audit after insert or update on pascaldent.clinic_agenda_settings for each row execute function pascaldent.agenda_audit('agenda_settings');
create trigger professionals_audit after insert or update on pascaldent.professionals for each row execute function pascaldent.agenda_audit('professional');
create trigger work_hours_audit after insert or update on pascaldent.work_hours for each row execute function pascaldent.agenda_audit('work_hours');
create trigger schedule_blocks_audit after insert or update on pascaldent.schedule_blocks for each row execute function pascaldent.agenda_audit('schedule_block');
create trigger visit_reasons_audit after insert or update on pascaldent.visit_reasons for each row execute function pascaldent.agenda_audit('visit_reason');
create trigger appointments_audit after insert or update on pascaldent.appointments for each row execute function pascaldent.agenda_audit('appointment');

-- ───────── Choques ─────────
-- Devuelve lo que se cruza con [p_inicio, p_fin): citas del mismo profesional, citas en el mismo sillón y bloqueos.
-- Las citas canceladas, reprogramadas o con inasistencia no ocupan horario. SECURITY INVOKER: aplica la RLS de quien consulta.
create function pascaldent.appointment_conflicts(
  p_professional uuid, p_chair uuid, p_inicio timestamptz, p_fin timestamptz, p_exclude uuid default null
) returns table (
  tipo text, ref_id uuid, desde timestamptz, hasta timestamptz,
  profesional_id uuid, profesional_nombre text, sillon_id uuid, sillon_nombre text, paciente_nombre text, detalle text
)
language sql stable security invoker set search_path = pascaldent, pg_temp as $$
  with ctx as (select pr.clinic_id from pascaldent.professionals pr where pr.id = p_professional)
  select x.tipo, x.ref_id, x.desde, x.hasta, x.profesional_id, x.profesional_nombre, x.sillon_id, x.sillon_nombre, x.paciente_nombre, x.detalle
  from (
    select case when a.professional_id = p_professional then 'cita_profesional' else 'cita_sillon' end as tipo,
           a.id as ref_id, a.inicio as desde, a.fin as hasta,
           a.professional_id as profesional_id, pr.nombre as profesional_nombre,
           a.chair_id as sillon_id, ch.name as sillon_nombre,
           nullif(btrim(coalesce(pa.nombres, '') || ' ' || coalesce(pa.apellidos, '')), '') as paciente_nombre,
           a.estado as detalle
    from ctx
    join pascaldent.appointments a on a.clinic_id = ctx.clinic_id
    left join pascaldent.professionals pr on pr.id = a.professional_id
    left join pascaldent.chairs ch on ch.id = a.chair_id
    left join pascaldent.patients pa on pa.id = a.patient_id
    where (a.professional_id = p_professional or (p_chair is not null and a.chair_id = p_chair))
      and a.estado in ('agendada', 'confirmada', 'en_sala', 'en_atencion', 'atendida')
      and a.inicio < p_fin and a.fin > p_inicio
      and a.id is distinct from p_exclude
    union all
    select 'bloqueo', b.id, b.inicio, b.fin, b.professional_id, pr.nombre, null::uuid, null::text, null::text,
           coalesce(nullif(btrim(b.motivo), ''), b.tipo)
    from ctx
    join pascaldent.schedule_blocks b on b.clinic_id = ctx.clinic_id
    left join pascaldent.professionals pr on pr.id = b.professional_id
    where b.activo and (b.professional_id is null or b.professional_id = p_professional)
      and b.inicio < p_fin and b.fin > p_inicio
  ) x
  order by x.desde, x.ref_id
$$;
revoke all on function pascaldent.appointment_conflicts(uuid, uuid, timestamptz, timestamptz, uuid) from public, anon;
grant execute on function pascaldent.appointment_conflicts(uuid, uuid, timestamptz, timestamptz, uuid) to authenticated;

-- Validación en la base (la UI también avisa, pero esta es la que manda).
-- Choque y sobrecupo = false → P0001. Choque y sobrecupo = true → permitido salvo política «bloquear».
-- Sin choque, sobrecupo se normaliza a false.
create function pascaldent.appointments_before_write() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
declare
  v_pol text;
  v_n int;
  v_c record;
  v_cambia boolean;
  v_quien text;
  v_hora text;
  v_tz text;
begin
  if tg_op = 'INSERT' then
    new.creada_por := coalesce(new.creada_por, auth.uid());
    new.created_at := now();
    new.updated_at := now();
    if not (select pr.activo from pascaldent.professionals pr where pr.id = new.professional_id) then
      raise exception 'El profesional está inactivo y no recibe citas.' using errcode = 'P0001', hint = 'profesional_inactivo';
    end if;
  else
    if new.clinic_id is distinct from old.clinic_id or new.patient_id is distinct from old.patient_id then
      raise exception 'la cita no puede cambiar de clínica ni de paciente' using errcode = '42501';
    end if;
    new.creada_por := old.creada_por;
    new.created_at := old.created_at;
    new.updated_at := now();
    if new.estado <> 'cancelada' then new.motivo_cancelacion := coalesce(new.motivo_cancelacion, old.motivo_cancelacion); end if;
  end if;

  -- ¿Hay que revisar choques? Solo si la cita ocupa horario y es nueva, se movió o se reactivó.
  if new.estado in ('agendada', 'confirmada', 'en_sala', 'en_atencion', 'atendida') then
    v_cambia := tg_op = 'INSERT'
      or (new.inicio, new.fin, new.professional_id, new.chair_id) is distinct from (old.inicio, old.fin, old.professional_id, old.chair_id)
      or old.estado in ('cancelada', 'reprogramada', 'no_asistio');
    if v_cambia then
      -- Serializa las altas simultáneas del mismo profesional y sillón (evita dos «libres» a la vez).
      perform pg_advisory_xact_lock(hashtextextended('agenda:p:' || new.professional_id::text, 0));
      if new.chair_id is not null then perform pg_advisory_xact_lock(hashtextextended('agenda:c:' || new.chair_id::text, 0)); end if;

      select count(*) into v_n
        from pascaldent.appointment_conflicts(new.professional_id, new.chair_id, new.inicio, new.fin, case when tg_op = 'UPDATE' then new.id end);
      if v_n > 0 then
        select * into v_c
          from pascaldent.appointment_conflicts(new.professional_id, new.chair_id, new.inicio, new.fin, case when tg_op = 'UPDATE' then new.id end)
          order by (tipo = 'bloqueo') desc, desde limit 1;
        select politica_sobrecupo, timezone into v_pol, v_tz from pascaldent.clinic_agenda_settings where clinic_id = new.clinic_id;
        v_pol := coalesce(v_pol, 'preguntar');
        v_tz := coalesce(v_tz, 'America/Bogota');
        v_hora := to_char(v_c.desde at time zone v_tz, 'HH24:MI') || ' a ' || to_char(v_c.hasta at time zone v_tz, 'HH24:MI');
        v_quien := case v_c.tipo
          when 'bloqueo' then 'Ese horario está bloqueado (' || coalesce(v_c.detalle, 'bloqueo') || ', ' || v_hora || ')'
          when 'cita_sillon' then 'Ya hay una cita de ' || coalesce(v_c.paciente_nombre, 'otro paciente') || ' a esa hora en ' || coalesce(v_c.sillon_nombre, 'ese sillón') || ' (' || v_hora || ')'
          else 'Ya hay una cita de ' || coalesce(v_c.paciente_nombre, 'otro paciente') || ' a esa hora con ' || coalesce(v_c.profesional_nombre, 'el profesional') || ' (' || v_hora || ')'
        end;
        if v_pol = 'bloquear' then
          raise exception '%. La clínica no permite sobrecupo.', v_quien using errcode = 'P0001', hint = 'bloqueado';
        elsif not new.sobrecupo then
          raise exception '%.', v_quien using errcode = 'P0001', hint = 'conflicto';
        end if;
        new.sobrecupo := true;
      else
        new.sobrecupo := false;
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger appointments_before_write before insert or update on pascaldent.appointments
  for each row execute function pascaldent.appointments_before_write();

-- Historial de estados y de movimientos (SECURITY DEFINER: el usuario no escribe en el log).
create function pascaldent.appointments_status_log() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    insert into pascaldent.appointment_status_log (clinic_id, appointment_id, estado_anterior, estado_nuevo, inicio_nuevo, user_id)
    values (new.clinic_id, new.id, null, new.estado, new.inicio, auth.uid());
  elsif new.estado is distinct from old.estado then
    insert into pascaldent.appointment_status_log (clinic_id, appointment_id, estado_anterior, estado_nuevo, inicio_anterior, inicio_nuevo, nota, user_id)
    values (new.clinic_id, new.id, old.estado, new.estado, old.inicio, new.inicio, new.motivo_cancelacion, auth.uid());
  elsif new.inicio is distinct from old.inicio or new.fin is distinct from old.fin
        or new.professional_id is distinct from old.professional_id or new.chair_id is distinct from old.chair_id then
    insert into pascaldent.appointment_status_log (clinic_id, appointment_id, estado_anterior, estado_nuevo, inicio_anterior, inicio_nuevo, nota, user_id)
    values (new.clinic_id, new.id, old.estado, new.estado, old.inicio, new.inicio, 'Movida o reprogramada', auth.uid());
  end if;
  return null;
end $$;
create trigger appointments_status_log after insert or update on pascaldent.appointments
  for each row execute function pascaldent.appointments_status_log();

revoke all on function pascaldent.agenda_settings_before_write() from public, anon, authenticated;
revoke all on function pascaldent.agenda_guard_clinic() from public, anon, authenticated;
revoke all on function pascaldent.appointments_before_write() from public, anon, authenticated;
revoke all on function pascaldent.appointments_status_log() from public, anon, authenticated;

-- ───────── Guardar el horario semanal en una sola transacción ─────────
-- p_horarios: [{"dia_semana":1,"hora_inicio":"08:00","hora_fin":"18:00"}, …] para el alcance (sede, profesional).
-- Lo que ya existe igual se conserva; lo que sobra se inactiva (nunca se borra); lo que falta se agrega.
-- Una lista vacía para un profesional lo devuelve al horario general. SECURITY INVOKER: solo dueño/admin pasa la RLS.
create function pascaldent.save_work_hours(p_professional uuid, p_branch uuid, p_horarios jsonb) returns int
language plpgsql security invoker set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent.current_clinic_id();
  v_n int;
  v_h jsonb;
begin
  if v_clinic is null then raise exception 'sin clínica' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p_horarios, '[]'::jsonb)) <> 'array' then raise exception 'horarios inválidos' using errcode = '22023'; end if;

  v_h := coalesce(p_horarios, '[]'::jsonb);

  update pascaldent.work_hours w set activo = false
  where w.clinic_id = v_clinic and w.professional_id is not distinct from p_professional and w.branch_id is not distinct from p_branch
    and w.activo and not exists (
      select 1 from jsonb_to_recordset(v_h) as t(dia_semana int, hora_inicio time, hora_fin time)
      where (t.dia_semana, t.hora_inicio, t.hora_fin) = (w.dia_semana, w.hora_inicio, w.hora_fin));

  update pascaldent.work_hours w set activo = true
  where w.clinic_id = v_clinic and w.professional_id is not distinct from p_professional and w.branch_id is not distinct from p_branch
    and not w.activo and exists (
      select 1 from jsonb_to_recordset(v_h) as t(dia_semana int, hora_inicio time, hora_fin time)
      where (t.dia_semana, t.hora_inicio, t.hora_fin) = (w.dia_semana, w.hora_inicio, w.hora_fin));

  insert into pascaldent.work_hours (clinic_id, branch_id, professional_id, dia_semana, hora_inicio, hora_fin)
  select v_clinic, p_branch, p_professional, t.dia_semana, t.hora_inicio, t.hora_fin
  from (select distinct r.dia_semana, r.hora_inicio, r.hora_fin
        from jsonb_to_recordset(v_h) as r(dia_semana int, hora_inicio time, hora_fin time)) t
  where not exists (select 1 from pascaldent.work_hours w
    where w.clinic_id = v_clinic and w.professional_id is not distinct from p_professional and w.branch_id is not distinct from p_branch
      and (w.dia_semana, w.hora_inicio, w.hora_fin) = (t.dia_semana, t.hora_inicio, t.hora_fin));
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function pascaldent.save_work_hours(uuid, uuid, jsonb) from public, anon;
grant execute on function pascaldent.save_work_hours(uuid, uuid, jsonb) to authenticated;

-- ───────── Siembra por clínica ─────────
-- Zona Bogotá, 30 min, grilla de 15, sobrecupo «preguntar»; lunes a viernes 8:00–18:00 y sábado 8:00–12:00;
-- motivos de cita básicos. La sede y el sillón principales los crea ensure_default_branch() la primera vez que se abre la agenda. Todo editable luego en /configuracion/agenda.
create function pascaldent.seed_agenda(p_clinic uuid) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  insert into pascaldent.clinic_agenda_settings (clinic_id) values (p_clinic) on conflict do nothing;

  if not exists (select 1 from pascaldent.work_hours w where w.clinic_id = p_clinic) then
    insert into pascaldent.work_hours (clinic_id, dia_semana, hora_inicio, hora_fin)
    select p_clinic, d, time '08:00', case when d = 6 then time '12:00' else time '18:00' end from generate_series(1, 6) d;
  end if;

  if not exists (select 1 from pascaldent.visit_reasons v where v.clinic_id = p_clinic) then
    insert into pascaldent.visit_reasons (clinic_id, nombre, duracion_min, color, orden) values
      (p_clinic, 'Valoración primera vez', 30, '#2A5C91', 1),
      (p_clinic, 'Control', 20, '#1D6A44', 2),
      (p_clinic, 'Urgencia', 30, '#A12F29', 3),
      (p_clinic, 'Limpieza', 40, '#0F766E', 4),
      (p_clinic, 'Tratamiento', 60, '#7A5100', 5);
  end if;
end $$;
revoke all on function pascaldent.seed_agenda(uuid) from public, anon, authenticated;

create function pascaldent.clinics_seed_agenda() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  perform pascaldent.seed_agenda(new.id);
  return null;
end $$;
revoke all on function pascaldent.clinics_seed_agenda() from public, anon, authenticated;
create trigger clinics_seed_agenda after insert on pascaldent.clinics
  for each row execute function pascaldent.clinics_seed_agenda();

-- Sede y sillón principales: los crea cualquiera con la agenda activa si la clínica no tiene sede (devuelve la sede).
-- SECURITY DEFINER acotado a la clínica del usuario; no hace nada si ya existe una sede.
create function pascaldent.ensure_default_branch() returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent.current_clinic_id();
  v_branch uuid;
begin
  if v_clinic is null or not pascaldent.feature_enabled(v_clinic, auth.uid(), 'agenda') then
    raise exception 'sin acceso a la agenda' using errcode = '42501';
  end if;
  select b.id into v_branch from pascaldent.branches b where b.clinic_id = v_clinic order by b.created_at, b.id limit 1;
  if v_branch is null then
    insert into pascaldent.branches (clinic_id, name) values (v_clinic, 'Sede principal') returning id into v_branch;
  end if;
  if not exists (select 1 from pascaldent.chairs c where c.clinic_id = v_clinic) then
    insert into pascaldent.chairs (clinic_id, branch_id, name) values (v_clinic, v_branch, 'Sillón 1');
  end if;
  return v_branch;
end $$;
revoke all on function pascaldent.ensure_default_branch() from public, anon;
grant execute on function pascaldent.ensure_default_branch() to authenticated;

-- Clínicas que ya existen (con su sede y sillón principales si no tienen).
select pascaldent.seed_agenda(id) from pascaldent.clinics;
insert into pascaldent.branches (clinic_id, name)
select c.id, 'Sede principal' from pascaldent.clinics c where not exists (select 1 from pascaldent.branches b where b.clinic_id = c.id);
insert into pascaldent.chairs (clinic_id, branch_id, name)
select b.clinic_id, b.id, 'Sillón 1' from (select distinct on (clinic_id) clinic_id, id from pascaldent.branches order by clinic_id, created_at, id) b
where not exists (select 1 from pascaldent.chairs c where c.clinic_id = b.clinic_id);

-- Profesionales de las clínicas existentes: cada cuenta con rol «profesional»; si la clínica queda sin ninguno,
-- su primer dueño (en un consultorio pequeño suele atender). Editables e inactivables en la configuración.
insert into pascaldent.professionals (clinic_id, profile_id, nombre, color)
select p.clinic_id, p.user_id, coalesce(nullif(btrim(p.full_name), ''), p.username, 'Profesional'),
       (array['#2A5C91', '#0F766E', '#7A5100', '#6B3FA0', '#A12F29', '#1D6A44'])[1 + (row_number() over (partition by p.clinic_id order by p.created_at) - 1)::int % 6]
from pascaldent.profiles p join pascaldent.roles r on r.id = p.role_id
where p.clinic_id is not null and r.code = 'profesional';

insert into pascaldent.professionals (clinic_id, profile_id, nombre, color)
select distinct on (p.clinic_id) p.clinic_id, p.user_id, coalesce(nullif(btrim(p.full_name), ''), p.username, 'Profesional'), '#2A5C91'
from pascaldent.profiles p join pascaldent.roles r on r.id = p.role_id
where p.clinic_id is not null and r.code = 'owner'
  and not exists (select 1 from pascaldent.professionals x where x.clinic_id = p.clinic_id)
order by p.clinic_id, p.created_at;

commit;
