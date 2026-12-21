begin;

-- Módulo de Pacientes (F1-1). Todo vive en el esquema pascaldent.
-- Solo las extensiones pg_trgm y unaccent se crean en el esquema «extensions» (el estándar de Supabase).
-- Reglas: RLS forzada; cada clínica ve solo lo suyo; además se exige la feature «pacientes» para leer y escribir;
-- NUNCA borrado físico (sin política ni permiso DELETE: se inactiva); toda alta y cambio queda en audit_log.

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;
-- Supabase ya lo concede por defecto; se repite (es idempotente) para que la búsqueda no dependa de ello.
grant usage on schema extensions to authenticated;

do $$
begin
  if (select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_trgm') <> 'extensions'
     or (select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'unaccent') <> 'extensions' then
    raise exception 'pg_trgm y unaccent deben estar instaladas en el esquema extensions';
  end if;
end $$;

-- ───────── Texto de búsqueda ─────────
-- unaccent() no es IMMUTABLE; con el diccionario calificado el resultado no cambia, así que se puede indexar.
create function pascaldent.f_unaccent(t text) returns text
language sql immutable parallel safe strict
as $$ select extensions.unaccent('extensions.unaccent'::regdictionary, t) $$;

-- Minúsculas, sin tildes y con espacios simples: base de la búsqueda y del orden alfabético.
create function pascaldent.f_normalizar(t text) returns text
language sql immutable parallel safe
as $$ select btrim(regexp_replace(lower(pascaldent.f_unaccent(coalesce(t, ''))), '\s+', ' ', 'g')) $$;

-- ───────── patients ─────────
create table pascaldent.patients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),

  -- Identificación
  tipo_documento text not null check (tipo_documento in ('CC', 'TI', 'CE', 'PA', 'RC', 'PPT', 'PEP', 'MS', 'AS')),
  numero_documento text not null check (numero_documento ~ '^[A-Z0-9]{4,20}$'),
  nombres text not null check (char_length(btrim(nombres)) between 1 and 100),
  apellidos text not null check (char_length(btrim(apellidos)) between 1 and 100),
  fecha_nacimiento date check (fecha_nacimiento is null or (fecha_nacimiento >= date '1900-01-01' and fecha_nacimiento <= date '2100-01-01')),
  sexo text check (sexo in ('H', 'M', 'I')),
  genero text check (char_length(genero) <= 60),

  -- Contacto
  telefono_movil text check (telefono_movil ~ '^3[0-9]{9}$'),
  telefono_fijo text check (telefono_fijo ~ '^([0-9]{7}|60[0-9]{8})$'),
  email text check (char_length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  direccion text check (char_length(direccion) <= 200),
  municipio_codigo text check (municipio_codigo ~ '^[0-9]{5}$'),
  zona text check (zona in ('U', 'R')),
  eps text check (char_length(eps) <= 120),
  regimen text check (regimen in ('contributivo', 'subsidiado', 'especial', 'particular')),
  ocupacion text check (char_length(ocupacion) <= 120),

  -- Acompañante
  acudiente_nombre text check (char_length(acudiente_nombre) <= 150),
  acudiente_telefono text check (acudiente_telefono ~ '^([0-9]{7}|3[0-9]{9}|60[0-9]{8})$'),
  acudiente_parentesco text check (char_length(acudiente_parentesco) <= 60),

  -- Clínicos y estado
  alertas_medicas text check (char_length(alertas_medicas) <= 2000),
  observaciones text check (char_length(observaciones) <= 4000),
  consentimiento_datos boolean not null default false,        -- Ley 1581 de 2012
  consentimiento_fecha timestamptz,
  estado text not null default 'activo' check (estado in ('activo', 'inactivo')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Búsqueda y orden (columnas generadas: no hay que mantenerlas)
  busqueda text generated always as (
    pascaldent.f_normalizar(nombres || ' ' || apellidos || ' ' || numero_documento || ' ' || coalesce(telefono_movil, '') || ' ' || coalesce(telefono_fijo, ''))
  ) stored,
  orden text generated always as (pascaldent.f_normalizar(apellidos || ' ' || nombres)) stored,

  constraint patients_documento_unico unique (clinic_id, tipo_documento, numero_documento),
  constraint patients_consentimiento_fecha check (not consentimiento_datos or consentimiento_fecha is not null)
);

-- Índice trigram sobre nombres + apellidos + documento (+ teléfonos) normalizados.
create index patients_busqueda_trgm on pascaldent.patients using gin (busqueda extensions.gin_trgm_ops);
-- Lista de la clínica ordenada por cursor (orden, id).
create index patients_clinic_orden_idx on pascaldent.patients (clinic_id, estado, orden, id);

alter table pascaldent.patients enable row level security;
alter table pascaldent.patients force row level security;

-- Sin borrado físico: ni permiso ni política DELETE.
revoke all on pascaldent.patients from anon, authenticated;
grant select, insert, update on pascaldent.patients to authenticated;

create policy patients_select on pascaldent.patients for select to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'pacientes')));
create policy patients_insert on pascaldent.patients for insert to authenticated
  with check (clinic_id = (select pascaldent.current_clinic_id())
              and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'pacientes')));
create policy patients_update on pascaldent.patients for update to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'pacientes')))
  with check (clinic_id = (select pascaldent.current_clinic_id())
              and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'pacientes')));

-- Campos que no cambian después de crear el paciente; updated_at siempre se renueva.
create function pascaldent.patients_before_write() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin
  new.numero_documento := upper(new.numero_documento);
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
    new.created_at := now();
    new.updated_at := now();
  else
    if new.clinic_id is distinct from old.clinic_id then
      raise exception 'el paciente no puede cambiar de clínica' using errcode = '42501';
    end if;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  return new;
end $$;
create trigger patients_before_write before insert or update on pascaldent.patients
  for each row execute function pascaldent.patients_before_write();

-- Auditoría de altas y cambios (old y new). SECURITY DEFINER: el usuario no necesita escribir en audit_log.
create function pascaldent.patients_audit() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
    values (new.clinic_id, auth.uid(), 'patient.insert', 'patients', new.id::text, null, to_jsonb(new));
  else
    insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
    values (new.clinic_id, auth.uid(),
            case when old.estado is distinct from new.estado then 'patient.' || new.estado else 'patient.update' end,
            'patients', new.id::text, to_jsonb(old), to_jsonb(new));
  end if;
  return null;
end $$;
create trigger patients_audit after insert or update on pascaldent.patients
  for each row execute function pascaldent.patients_audit();

revoke all on function pascaldent.patients_before_write() from public, anon, authenticated;
revoke all on function pascaldent.patients_audit() from public, anon, authenticated;

-- ───────── Búsqueda tolerante (tildes, mayúsculas y errores leves) ─────────
-- SECURITY INVOKER: la RLS de patients (clínica + feature) se aplica a quien consulta.
-- Cada palabra debe aparecer (subcadena) en nombres, apellidos, documento o teléfono; las palabras de 4 o más letras
-- también pueden parecerse (trigram), lo que tolera errores leves. Los números (documento, teléfono) son exactos.
-- Paginación por cursor (orden, id): p_cursor_orden / p_cursor_id son el último elemento de la página anterior.
create function pascaldent.search_patients(
  p_q text default null,
  p_estado text default null,
  p_cursor_orden text default null,
  p_cursor_id uuid default null,
  p_limit int default 30
) returns setof pascaldent.patients
language sql stable security invoker set search_path = pascaldent, pg_temp as $$
  select p.*
  from pascaldent.patients p
  where (p_estado is null or p.estado = p_estado)
    and (p_cursor_orden is null or (p.orden, p.id) > (p_cursor_orden, p_cursor_id))
    and not exists (
      select 1
      from unnest(regexp_split_to_array(pascaldent.f_normalizar(p_q), ' ')) as t(term)
      where t.term <> ''
        and position(t.term in p.busqueda) = 0
        and not (char_length(t.term) >= 4 and t.term ~ '^[a-z]+$' and extensions.word_similarity(t.term, p.busqueda) >= 0.5)
    )
  order by p.orden, p.id
  limit least(greatest(coalesce(p_limit, 30), 1), 200)
$$;
revoke all on function pascaldent.search_patients(text, text, text, uuid, int) from public, anon;
grant execute on function pascaldent.search_patients(text, text, text, uuid, int) to authenticated;

-- ───────── patient_field_config ─────────
-- La clínica define qué campos de la ficha se muestran y cuáles son obligatorios.
-- «acudiente» agrupa nombre, teléfono y parentesco. Sin fila, la app usa los valores por defecto.
create table pascaldent.patient_field_config (
  clinic_id uuid not null references pascaldent.clinics(id),
  campo text not null check (campo in (
    'documento', 'nombres', 'apellidos', 'fecha_nacimiento', 'sexo', 'genero', 'telefono_movil', 'telefono_fijo', 'email',
    'direccion', 'municipio_codigo', 'zona', 'eps', 'regimen', 'ocupacion', 'acudiente', 'alertas_medicas', 'observaciones')),
  visible boolean not null default true,
  requerido boolean not null default false,
  primary key (clinic_id, campo),
  constraint patient_field_config_requerido_visible check (not requerido or visible)
);

alter table pascaldent.patient_field_config enable row level security;
alter table pascaldent.patient_field_config force row level security;
revoke all on pascaldent.patient_field_config from anon, authenticated;
grant select, insert, update, delete on pascaldent.patient_field_config to authenticated;

create policy patient_field_config_select on pascaldent.patient_field_config for select to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'pacientes')));
create policy patient_field_config_admin_all on pascaldent.patient_field_config for all to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'pacientes')))
  with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'pacientes')));

-- Valores por defecto: documento, nombres, apellidos y teléfono móvil son obligatorios; lo demás se muestra y es opcional.
create function pascaldent.seed_patient_field_config(p_clinic uuid) returns void
language sql security definer set search_path = pascaldent, pg_temp as $$
  insert into pascaldent.patient_field_config (clinic_id, campo, visible, requerido)
  select p_clinic, c, true, c in ('documento', 'nombres', 'apellidos', 'telefono_movil')
  from unnest(array['documento', 'nombres', 'apellidos', 'fecha_nacimiento', 'sexo', 'genero', 'telefono_movil', 'telefono_fijo', 'email',
    'direccion', 'municipio_codigo', 'zona', 'eps', 'regimen', 'ocupacion', 'acudiente', 'alertas_medicas', 'observaciones']) c
  on conflict do nothing
$$;
revoke all on function pascaldent.seed_patient_field_config(uuid) from public, anon, authenticated;

create function pascaldent.clinics_seed_patient_fields() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  perform pascaldent.seed_patient_field_config(new.id);
  return null;
end $$;
revoke all on function pascaldent.clinics_seed_patient_fields() from public, anon, authenticated;
create trigger clinics_seed_patient_fields after insert on pascaldent.clinics
  for each row execute function pascaldent.clinics_seed_patient_fields();

-- Clínicas que ya existen.
select pascaldent.seed_patient_field_config(id) from pascaldent.clinics;

commit;
