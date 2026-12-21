begin;

-- Evoluciones clínicas (F2-2). Misma regla que la historia (Res. 1995 de 1999): SOLO INSERCIÓN, nada se edita ni se borra.
--   * clinical_evolutions, evolution_diagnoses y evolution_procedures: triggers bloquean UPDATE, DELETE y TRUNCATE.
--   * Leen owner, admin, profesional y asistente; escriben owner, admin y profesional (recepción y caja no leen).
--   * Cada evolución se crea de una vez con sus diagnósticos CIE-10 y sus procedimientos CUPS (create_clinical_evolution).
--   * Toda lectura y escritura exige la feature «evoluciones» (que depende de historia_clinica).

-- ───────── Features: recetas y consentimientos dependen de la historia clínica ─────────
update pascaldent.features set depends_on = '{historia_clinica}' where code in ('recetas', 'consentimientos');
-- El asistente puede consultar evoluciones, recetas y consentimientos (como la historia); escribir sigue siendo del profesional.
delete from pascaldent.role_features rf using pascaldent.roles r
where rf.role_id = r.id and r.clinic_id is null and r.code = 'asistente' and rf.clinic_id is null
  and rf.feature_code in ('evoluciones', 'recetas', 'consentimientos');

-- ───────── Registro profesional (para las recetas y los consentimientos) ─────────
alter table pascaldent.professionals add column registro_profesional text check (char_length(registro_profesional) <= 60);

-- ───────── Catálogo CIE-10 (global; lo carga el super administrador; se entrega VACÍO) ─────────
-- Fuente: Tabla de Referencia CIE-10 del SISPRO (supabase/data/cie10_sispro.csv). El código va sin punto y en
-- mayúsculas, como en los RIPS (K021 = K02.1). aplica_sexo: 1 hombre, 2 mujer, 3 ambos (como en SISPRO).
create table pascaldent.cie10_catalog (
  codigo text primary key check (codigo ~ '^[A-Z][0-9]{2}[0-9A-Z]{0,2}$'),
  nombre text not null check (char_length(btrim(nombre)) between 1 and 1000),
  descripcion text check (char_length(descripcion) <= 1000),
  capitulo text check (char_length(capitulo) <= 300),
  aplica_sexo smallint check (aplica_sexo in (1, 2, 3)),
  edad_min smallint check (edad_min between 0 and 999),
  edad_max smallint check (edad_max between 0 and 999),
  es_odontologico boolean not null default false,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);
create index cie10_catalog_odonto_idx on pascaldent.cie10_catalog (es_odontologico desc, activo, codigo);
alter table pascaldent.cie10_catalog enable row level security;
alter table pascaldent.cie10_catalog force row level security;
revoke all on pascaldent.cie10_catalog from anon, authenticated;
grant select, insert, update, delete on pascaldent.cie10_catalog to authenticated;
create policy cie10_catalog_select on pascaldent.cie10_catalog for select to authenticated using (true);
create policy cie10_catalog_platform_all on pascaldent.cie10_catalog for all to authenticated
  using ((select pascaldent.is_platform_admin())) with check ((select pascaldent.is_platform_admin()));

-- Carga por lotes (jsonb [{codigo, nombre, descripcion, habilitado, aplica_sexo, edad_min, edad_max, capitulo, es_odontologico}]).
-- Los códigos que no vienen NO se borran; los que vienen con habilitado = false quedan inactivos.
create function pascaldent.import_cie10(p_filas jsonb) returns int
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_n int;
begin
  if not pascaldent.is_platform_admin() then
    raise exception 'solo el super administrador carga el catálogo CIE-10' using errcode = '42501';
  end if;
  if jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) > 1000 then
    raise exception 'el lote no es válido' using errcode = '23514';
  end if;
  insert into pascaldent.cie10_catalog (codigo, nombre, descripcion, capitulo, aplica_sexo, edad_min, edad_max, es_odontologico, activo)
  select upper(replace(btrim(x ->> 'codigo'), '.', '')), btrim(x ->> 'nombre'), nullif(btrim(x ->> 'descripcion'), ''), nullif(btrim(x ->> 'capitulo'), ''),
         nullif(x ->> 'aplica_sexo', '')::smallint, nullif(x ->> 'edad_min', '')::smallint, nullif(x ->> 'edad_max', '')::smallint,
         coalesce((x ->> 'es_odontologico')::boolean, false), coalesce((x ->> 'habilitado')::boolean, true)
  from jsonb_array_elements(p_filas) x
  on conflict (codigo) do update set nombre = excluded.nombre, descripcion = excluded.descripcion, capitulo = excluded.capitulo,
    aplica_sexo = excluded.aplica_sexo, edad_min = excluded.edad_min, edad_max = excluded.edad_max,
    es_odontologico = excluded.es_odontologico, activo = excluded.activo;
  get diagnostics v_n = row_count;
  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, new_data)
  values (null, auth.uid(), 'cie10.importar', 'cie10_catalog', null, jsonb_build_object('filas', v_n));
  return v_n;
end $$;
revoke all on function pascaldent.import_cie10(jsonb) from public, anon;
grant execute on function pascaldent.import_cie10(jsonb) to authenticated;

-- ───────── clinical_evolutions ─────────
create table pascaldent.clinical_evolutions (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  record_id uuid not null,
  formato text not null default 'soap' check (formato in ('soap', 'libre')),
  subjetivo text check (char_length(subjetivo) <= 4000),
  objetivo text check (char_length(objetivo) <= 4000),
  analisis text check (char_length(analisis) <= 4000),
  plan_manejo text check (char_length(plan_manejo) <= 4000),
  nota_libre text check (char_length(nota_libre) <= 8000),
  -- Quién la hizo, tal como constaba al momento (no cambia aunque después cambie la ficha del profesional).
  professional_id uuid,
  profesional_nombre text,
  profesional_registro text,
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint evolutions_record_fk foreign key (record_id, patient_id, clinic_id) references pascaldent.clinical_records (id, patient_id, clinic_id),
  constraint evolutions_professional_fk foreign key (professional_id, clinic_id) references pascaldent.professionals (id, clinic_id),
  constraint evolutions_llave unique (id, patient_id, clinic_id),
  constraint evolutions_llave2 unique (id, clinic_id),
  constraint evolutions_contenido check (
    (formato = 'soap' and nota_libre is null and char_length(btrim(coalesce(subjetivo, '') || coalesce(objetivo, '') || coalesce(analisis, '') || coalesce(plan_manejo, ''))) > 0)
    or (formato = 'libre' and subjetivo is null and objetivo is null and analisis is null and plan_manejo is null and char_length(btrim(coalesce(nota_libre, ''))) > 0))
);
create index evolutions_patient_idx on pascaldent.clinical_evolutions (clinic_id, patient_id, seq desc);

create function pascaldent.evolutions_before_insert() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare pr pascaldent.professionals; v_nombre text;
begin
  new.created_by := auth.uid();
  new.created_at := now();
  select * into pr from pascaldent.professionals where clinic_id = new.clinic_id and profile_id = auth.uid() and activo;
  select full_name into v_nombre from pascaldent.profiles where user_id = auth.uid();
  new.professional_id := pr.id;
  new.profesional_nombre := coalesce(pr.nombre, v_nombre, 'Usuario');
  new.profesional_registro := pr.registro_profesional;
  return new;
end $$;
create trigger evolutions_before_insert before insert on pascaldent.clinical_evolutions
  for each row execute function pascaldent.evolutions_before_insert();

-- ───────── evolution_diagnoses ─────────
create table pascaldent.evolution_diagnoses (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  evolution_id uuid not null,
  tipo text not null check (tipo in ('principal', 'relacionado')),
  cie10_codigo text references pascaldent.cie10_catalog(codigo),
  -- Nombre del catálogo al momento de registrar, o texto libre cuando el catálogo aún está vacío.
  descripcion text not null check (char_length(btrim(descripcion)) between 1 and 1000),
  orden smallint not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint evodx_evolution_fk foreign key (evolution_id, patient_id, clinic_id) references pascaldent.clinical_evolutions (id, patient_id, clinic_id)
);
create unique index evodx_un_principal on pascaldent.evolution_diagnoses (evolution_id) where tipo = 'principal';
create index evodx_evolution_idx on pascaldent.evolution_diagnoses (clinic_id, evolution_id, orden);
create index evodx_codigo_idx on pascaldent.evolution_diagnoses (clinic_id, cie10_codigo);

create function pascaldent.evodx_before_insert() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin
  new.created_by := auth.uid();
  new.created_at := now();
  if new.cie10_codigo is not null then
    new.descripcion := null;
    select c.nombre into new.descripcion from pascaldent.cie10_catalog c where c.codigo = new.cie10_codigo and c.activo;
    if new.descripcion is null then raise exception 'el código CIE-10 % no está activo', new.cie10_codigo using errcode = '23514', hint = 'cie10_inactivo'; end if;
  elsif exists (select 1 from pascaldent.cie10_catalog where activo) then
    raise exception 'elige el diagnóstico del catálogo CIE-10' using errcode = '23514', hint = 'cie10_requerido';
  end if;
  return new;
end $$;
create trigger evodx_before_insert before insert on pascaldent.evolution_diagnoses
  for each row execute function pascaldent.evodx_before_insert();

-- ───────── evolution_procedures (con CUPS) ─────────
create table pascaldent.evolution_procedures (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  evolution_id uuid not null,
  cups_codigo text references pascaldent.cups_catalog(codigo),
  cups_version_id uuid references pascaldent.cups_versions(id),
  -- Descripción CUPS al momento de registrar, o texto libre cuando el catálogo aún está vacío.
  descripcion text not null check (char_length(btrim(descripcion)) between 1 and 1000),
  diente smallint check (
    diente between 11 and 18 or diente between 21 and 28 or diente between 31 and 38 or diente between 41 and 48
    or diente between 51 and 55 or diente between 61 and 65 or diente between 71 and 75 or diente between 81 and 85),
  cantidad smallint not null default 1 check (cantidad between 1 and 99),
  observacion text check (char_length(observacion) <= 1000),
  orden smallint not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint evoproc_evolution_fk foreign key (evolution_id, patient_id, clinic_id) references pascaldent.clinical_evolutions (id, patient_id, clinic_id)
);
create index evoproc_evolution_idx on pascaldent.evolution_procedures (clinic_id, evolution_id, orden);
create index evoproc_cups_idx on pascaldent.evolution_procedures (clinic_id, cups_codigo);

create function pascaldent.evoproc_before_insert() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin
  new.created_by := auth.uid();
  new.created_at := now();
  new.cups_version_id := null;
  if new.cups_codigo is not null then
    select c.version_id, c.descripcion into new.cups_version_id, new.descripcion from pascaldent.cups_catalog c
    where c.codigo = new.cups_codigo and c.activo and exists (select 1 from pascaldent.cups_versions v where v.id = c.version_id and v.estado = 'vigente');
    if new.cups_version_id is null then
      raise exception 'el código CUPS % no está activo en la versión vigente', new.cups_codigo using errcode = '23514', hint = 'cups_inactivo';
    end if;
  elsif exists (select 1 from pascaldent.cups_catalog where activo) then
    raise exception 'un procedimiento realizado necesita su código CUPS' using errcode = '23514', hint = 'cups_requerido';
  end if;
  return new;
end $$;
create trigger evoproc_before_insert before insert on pascaldent.evolution_procedures
  for each row execute function pascaldent.evoproc_before_insert();
revoke all on function pascaldent.evolutions_before_insert() from public, anon, authenticated;
revoke all on function pascaldent.evodx_before_insert() from public, anon, authenticated;
revoke all on function pascaldent.evoproc_before_insert() from public, anon, authenticated;

-- ───────── Auditoría: se amplía con las tablas nuevas (solo identificadores, nunca contenido clínico) ─────────
create or replace function pascaldent.historia_audit() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
  values (new.clinic_id, auth.uid(), tg_argv[0], tg_table_name, new.id::text, null,
          jsonb_strip_nulls(jsonb_build_object('patient_id', new.patient_id)
            || case when tg_table_name = 'anamnesis_versions' then jsonb_build_object('version', to_jsonb(new) -> 'version') else '{}'::jsonb end
            || case when tg_table_name = 'odontogram_entries' then jsonb_build_object('diente', to_jsonb(new) -> 'diente', 'condicion', to_jsonb(new) -> 'condition_code', 'estado', to_jsonb(new) -> 'estado') else '{}'::jsonb end
            || case when tg_table_name = 'clinical_addenda' then jsonb_build_object('objetivo', to_jsonb(new) -> 'target_table', 'objetivo_id', to_jsonb(new) -> 'target_id') else '{}'::jsonb end
            || case when tg_table_name in ('evolution_diagnoses', 'evolution_procedures') then jsonb_build_object('evolucion', to_jsonb(new) -> 'evolution_id', 'cie10', to_jsonb(new) -> 'cie10_codigo', 'cups', to_jsonb(new) -> 'cups_codigo') else '{}'::jsonb end
            || case when tg_table_name = 'prescriptions' then jsonb_build_object('consecutivo', to_jsonb(new) -> 'consecutivo', 'evolucion', to_jsonb(new) -> 'evolution_id') else '{}'::jsonb end
            || case when tg_table_name = 'prescription_items' then jsonb_build_object('receta', to_jsonb(new) -> 'prescription_id') else '{}'::jsonb end
            || case when tg_table_name in ('prescription_voids', 'consent_voids') then jsonb_build_object('objetivo', coalesce(to_jsonb(new) -> 'prescription_id', to_jsonb(new) -> 'consent_id')) else '{}'::jsonb end
            || case when tg_table_name = 'patient_consents' then jsonb_build_object('plantilla', to_jsonb(new) -> 'template_codigo', 'hash', to_jsonb(new) -> 'documento_hash') else '{}'::jsonb end));
  return null;
end $$;
revoke all on function pascaldent.historia_audit() from public, anon, authenticated;

-- ───────── Notas aclaratorias: ahora también sobre evoluciones (las migraciones siguientes suman recetas y consentimientos) ─────────
alter table pascaldent.clinical_addenda drop constraint clinical_addenda_target_table_check;
alter table pascaldent.clinical_addenda add constraint clinical_addenda_target_table_check
  check (target_table in ('clinical_records', 'anamnesis_versions', 'odontogram_entries', 'clinical_addenda', 'clinical_evolutions'));
create or replace function pascaldent.clinical_addenda_before_insert() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
declare ok boolean;
begin
  new.created_by := auth.uid();
  new.created_at := now();
  ok := case new.target_table
    when 'clinical_records' then exists (select 1 from pascaldent.clinical_records x where x.id = new.target_id and x.clinic_id = new.clinic_id and x.id = new.record_id)
    when 'anamnesis_versions' then exists (select 1 from pascaldent.anamnesis_versions x where x.id = new.target_id and x.clinic_id = new.clinic_id and x.record_id = new.record_id)
    when 'odontogram_entries' then exists (select 1 from pascaldent.odontogram_entries x where x.id = new.target_id and x.clinic_id = new.clinic_id and x.record_id = new.record_id)
    when 'clinical_addenda' then exists (select 1 from pascaldent.clinical_addenda x where x.id = new.target_id and x.clinic_id = new.clinic_id and x.record_id = new.record_id)
    when 'clinical_evolutions' then exists (select 1 from pascaldent.clinical_evolutions x where x.id = new.target_id and x.clinic_id = new.clinic_id and x.record_id = new.record_id)
    else false end;
  if not ok then raise exception 'el registro al que se refiere la nota no existe en esta historia' using errcode = '23503'; end if;
  return new;
end $$;

-- ───────── Inmutabilidad, auditoría, RLS y permisos ─────────
do $$
declare t text; v_accion text;
begin
  foreach t in array array['clinical_evolutions', 'evolution_diagnoses', 'evolution_procedures'] loop
    v_accion := case t when 'clinical_evolutions' then 'historia.evolucion' when 'evolution_diagnoses' then 'historia.evolucion_dx' else 'historia.evolucion_proc' end;
    execute format('create trigger %I before update or delete on pascaldent.%I for each row execute function pascaldent.historia_inmutable()', t || '_no_update_delete', t);
    execute format('create trigger %I before truncate on pascaldent.%I for each statement execute function pascaldent.historia_inmutable()', t || '_no_truncate', t);
    execute format('create trigger %I after insert on pascaldent.%I for each row execute function pascaldent.historia_audit(%L)', t || '_audit', t, v_accion);
    execute format('alter table pascaldent.%I enable row level security', t);
    execute format('alter table pascaldent.%I force row level security', t);
    execute format('revoke all on pascaldent.%I from anon, authenticated', t);
    execute format('grant select, insert on pascaldent.%I to authenticated', t);
    execute format('create policy %I on pascaldent.%I for select to authenticated using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_read_history()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), %L)))', t || '_select', t, 'evoluciones');
    execute format('create policy %I on pascaldent.%I for insert to authenticated with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_write_history()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), %L)))', t || '_insert', t, 'evoluciones');
  end loop;
end $$;

-- ───────── Funciones de la app ─────────
-- Crea la evolución completa en una sola transacción. Invoker: la RLS exige rol de escritura y feature.
-- p_datos: {formato, subjetivo, objetivo, analisis, plan_manejo, nota_libre,
--           diagnosticos: [{tipo, cie10_codigo, descripcion}], procedimientos: [{cups_codigo, descripcion, diente, cantidad, observacion}]}
create function pascaldent.create_clinical_evolution(p_patient uuid, p_datos jsonb) returns uuid
language plpgsql security invoker set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent.current_clinic_id();
  v_rec uuid;
  v_id uuid;
  x jsonb;
  i int := 0;
begin
  if v_clinic is null then raise exception 'sin clínica' using errcode = '42501'; end if;
  v_rec := pascaldent.open_clinical_record(p_patient);
  if v_rec is null then raise exception 'no se pudo abrir la historia' using errcode = '23503'; end if;
  if not exists (select 1 from jsonb_array_elements(coalesce(p_datos -> 'diagnosticos', '[]'::jsonb)) d where d ->> 'tipo' = 'principal') then
    raise exception 'la evolución necesita un diagnóstico principal' using errcode = '23514', hint = 'dx_principal';
  end if;
  insert into pascaldent.clinical_evolutions (clinic_id, patient_id, record_id, formato, subjetivo, objetivo, analisis, plan_manejo, nota_libre)
  values (v_clinic, p_patient, v_rec, coalesce(p_datos ->> 'formato', 'soap'),
          nullif(btrim(p_datos ->> 'subjetivo'), ''), nullif(btrim(p_datos ->> 'objetivo'), ''), nullif(btrim(p_datos ->> 'analisis'), ''),
          nullif(btrim(p_datos ->> 'plan_manejo'), ''), nullif(btrim(p_datos ->> 'nota_libre'), ''))
  returning id into v_id;
  for x in select * from jsonb_array_elements(coalesce(p_datos -> 'diagnosticos', '[]'::jsonb)) loop
    i := i + 1;
    insert into pascaldent.evolution_diagnoses (clinic_id, patient_id, evolution_id, tipo, cie10_codigo, descripcion, orden)
    values (v_clinic, p_patient, v_id, x ->> 'tipo', nullif(upper(replace(btrim(x ->> 'cie10_codigo'), '.', '')), ''), coalesce(nullif(btrim(x ->> 'descripcion'), ''), '-'), i);
  end loop;
  i := 0;
  for x in select * from jsonb_array_elements(coalesce(p_datos -> 'procedimientos', '[]'::jsonb)) loop
    i := i + 1;
    insert into pascaldent.evolution_procedures (clinic_id, patient_id, evolution_id, cups_codigo, descripcion, diente, cantidad, observacion, orden)
    values (v_clinic, p_patient, v_id, nullif(upper(btrim(x ->> 'cups_codigo')), ''), coalesce(nullif(btrim(x ->> 'descripcion'), ''), '-'),
            nullif(x ->> 'diente', '')::smallint, coalesce(nullif(x ->> 'cantidad', '')::smallint, 1), nullif(btrim(x ->> 'observacion'), ''), i);
  end loop;
  return v_id;
end $$;

-- Búsqueda CIE-10: por código (prefijo, con o sin punto) o por palabras; odontológicos primero, luego los más usados por la clínica.
create function pascaldent.search_cie10(p_q text default null, p_solo_odonto boolean default false, p_limit int default 20)
returns table (codigo text, nombre text, es_odontologico boolean, usos bigint)
language sql stable security invoker set search_path = pascaldent, pg_temp as $$
  select c.codigo, c.nombre, c.es_odontologico, count(d.id) as usos
  from pascaldent.cie10_catalog c
  left join pascaldent.evolution_diagnoses d on d.cie10_codigo = c.codigo
  where c.activo and (not p_solo_odonto or c.es_odontologico)
    and (btrim(coalesce(p_q, '')) = '' or c.codigo like upper(replace(btrim(p_q), '.', '')) || '%'
         or not exists (
           select 1 from unnest(regexp_split_to_array(pascaldent.f_normalizar(p_q), ' ')) as t(term)
           where t.term <> '' and position(t.term in pascaldent.f_normalizar(c.nombre)) = 0))
  group by c.codigo, c.nombre, c.es_odontologico
  order by c.es_odontologico desc, usos desc, c.codigo
  limit least(greatest(coalesce(p_limit, 20), 1), 100)
$$;

-- La búsqueda CUPS ahora cuenta también los procedimientos de las evoluciones para ordenar por uso.
create or replace function pascaldent.search_cups(p_q text default null, p_solo_odonto boolean default true, p_limit int default 20)
returns table (codigo text, descripcion text, usos bigint)
language sql stable security invoker set search_path = pascaldent, pg_temp as $$
  select c.codigo, c.descripcion,
         (select count(*) from pascaldent.odontogram_entries e where e.cups_codigo = c.codigo and e.estado = 'activo')
         + (select count(*) from pascaldent.evolution_procedures p where p.cups_codigo = c.codigo) as usos
  from pascaldent.cups_catalog c
  where c.activo and (not p_solo_odonto or c.es_odontologico)
    and exists (select 1 from pascaldent.cups_versions v where v.id = c.version_id and v.estado = 'vigente')
    and (btrim(coalesce(p_q, '')) = '' or c.codigo like upper(btrim(p_q)) || '%'
         or not exists (
           select 1 from unnest(regexp_split_to_array(pascaldent.f_normalizar(p_q), ' ')) as t(term)
           where t.term <> '' and position(t.term in pascaldent.f_normalizar(c.descripcion)) = 0))
  order by usos desc, c.codigo
  limit least(greatest(coalesce(p_limit, 20), 1), 100)
$$;

revoke all on function pascaldent.create_clinical_evolution(uuid, jsonb) from public, anon;
revoke all on function pascaldent.search_cie10(text, boolean, int) from public, anon;
grant execute on function pascaldent.create_clinical_evolution(uuid, jsonb) to authenticated;
grant execute on function pascaldent.search_cie10(text, boolean, int) to authenticated;

commit;
