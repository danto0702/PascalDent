begin;

-- Historia clínica y odontograma (F2-1). Todo vive en el esquema pascaldent.
-- Resolución 1995 de 1999: la historia es inalterable y trazable. Por eso:
--   * clinical_records, anamnesis_versions, odontogram_entries y clinical_addenda son de SOLO INSERCIÓN: un trigger
--     bloquea UPDATE, DELETE y TRUNCATE incluso para el dueño de la tabla (y no se concede UPDATE/DELETE).
--   * «Editar» la anamnesis crea una versión nueva; «anular» una entrada del odontograma crea otra entrada que la
--     anula, con motivo; las correcciones se hacen con una nota aclaratoria (clinical_addenda).
--   * Leen la historia owner, admin, profesional y asistente; escriben solo owner, admin y profesional.
--     Recepción y caja NO la leen (solo ven patients.alertas_medicas en la ficha).
--   * Cada lectura (log_record_access, la llama la app) y cada escritura quedan en audit_log.
--   * Toda lectura y escritura exige feature_enabled 'historia_clinica' (y 'odontograma' para el odontograma).

-- ───────── Rol del usuario ─────────
create function pascaldent.current_role_code() returns text
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select r.code from pascaldent.profiles p join pascaldent.roles r on r.id = p.role_id
  where p.user_id = auth.uid() and p.clinic_id is not null
$$;
create function pascaldent.can_read_history() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(pascaldent.current_role_code() in ('owner', 'admin', 'profesional', 'asistente'), false)
$$;
create function pascaldent.can_write_history() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(pascaldent.current_role_code() in ('owner', 'admin', 'profesional'), false)
$$;
revoke all on function pascaldent.current_role_code() from public, anon;
revoke all on function pascaldent.can_read_history() from public, anon;
revoke all on function pascaldent.can_write_history() from public, anon;
grant execute on function pascaldent.current_role_code() to authenticated;
grant execute on function pascaldent.can_read_history() to authenticated;
grant execute on function pascaldent.can_write_history() to authenticated;

-- ───────── Catálogo CUPS por versiones (global; lo carga el super administrador) ─────────
-- Sin datos de siembra: los códigos salen del archivo o la resolución oficial (Ministerio de Salud / SISPRO).
-- Una resolución nueva se carga como BORRADOR (cups_version_items), se compara con la vigente y se publica con
-- publish_cups_version(). Los códigos que ya no están NO se borran (las historias, presupuestos y RIPS antiguos
-- los referencian): quedan activo = false con vigencia_hasta.
create table pascaldent.cups_versions (
  id uuid primary key default gen_random_uuid(),
  resolucion text not null check (char_length(btrim(resolucion)) between 3 and 200),   -- p. ej. «Res. 2706 de 2025»
  vigencia_desde date not null,
  archivo text check (char_length(archivo) <= 200),
  cargada_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  cantidad int not null default 0 check (cantidad >= 0),
  estado text not null default 'borrador' check (estado in ('borrador', 'vigente', 'reemplazada')),
  published_at timestamptz
);
create unique index cups_versions_una_vigente on pascaldent.cups_versions ((estado)) where estado = 'vigente';

create table pascaldent.cups_version_items (
  version_id uuid not null references pascaldent.cups_versions(id),
  codigo text not null check (codigo ~ '^[0-9A-Z]{6}$'),
  descripcion text not null check (char_length(btrim(descripcion)) between 1 and 1000),
  capitulo text check (char_length(capitulo) <= 300),
  grupo text check (char_length(grupo) <= 300),
  subgrupo text check (char_length(subgrupo) <= 300),
  categoria text check (char_length(categoria) <= 300),
  es_odontologico boolean not null default false,
  notas text check (char_length(notas) <= 2000),
  primary key (version_id, codigo)
);

create table pascaldent.cups_catalog (
  codigo text primary key check (codigo ~ '^[0-9A-Z]{6}$'),
  descripcion text not null check (char_length(btrim(descripcion)) between 1 and 1000),
  capitulo text check (char_length(capitulo) <= 300),
  grupo text check (char_length(grupo) <= 300),
  subgrupo text check (char_length(subgrupo) <= 300),
  categoria text check (char_length(categoria) <= 300),
  notas text check (char_length(notas) <= 2000),
  activo boolean not null default true,
  vigencia_desde date,
  vigencia_hasta date,
  version_id uuid references pascaldent.cups_versions(id),
  es_odontologico boolean not null default false,
  created_at timestamptz not null default now()
);
create index cups_catalog_odonto_idx on pascaldent.cups_catalog (es_odontologico, activo, codigo);

do $$
declare t text;
begin
  foreach t in array array['cups_versions', 'cups_version_items', 'cups_catalog'] loop
    execute format('alter table pascaldent.%I enable row level security', t);
    execute format('alter table pascaldent.%I force row level security', t);
    execute format('revoke all on pascaldent.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on pascaldent.%I to authenticated', t);
    execute format('create policy %I on pascaldent.%I for all to authenticated using ((select pascaldent.is_platform_admin())) with check ((select pascaldent.is_platform_admin()))', t || '_platform_all', t);
  end loop;
end $$;
-- Lectura para las clínicas: versiones y catálogo vigente (los borradores y sus filas solo los ve el super administrador).
create policy cups_versions_select on pascaldent.cups_versions for select to authenticated using (estado <> 'borrador');
create policy cups_catalog_select on pascaldent.cups_catalog for select to authenticated using (true);

-- Publicar una versión como vigente. Transaccional (una sola función = una transacción) y solo del super administrador.
create function pascaldent.publish_cups_version(p_version uuid) returns jsonb
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v pascaldent.cups_versions;
  v_nuevos int; v_cambiados int; v_baja int; v_total int;
begin
  if not pascaldent.is_platform_admin() then
    raise exception 'solo el super administrador publica el catálogo CUPS' using errcode = '42501';
  end if;
  select * into v from pascaldent.cups_versions where id = p_version for update;
  if not found then raise exception 'la versión no existe' using errcode = '23503'; end if;
  if v.estado <> 'borrador' then raise exception 'solo se publica un borrador' using errcode = '23514'; end if;
  select count(*) into v_total from pascaldent.cups_version_items where version_id = p_version;
  if v_total = 0 then raise exception 'el borrador no tiene códigos' using errcode = '23514'; end if;

  select count(*) into v_nuevos from pascaldent.cups_version_items i where i.version_id = p_version and not exists (select 1 from pascaldent.cups_catalog c where c.codigo = i.codigo);
  select count(*) into v_cambiados from pascaldent.cups_version_items i join pascaldent.cups_catalog c on c.codigo = i.codigo
    where pascaldent.f_normalizar(c.descripcion) <> pascaldent.f_normalizar(i.descripcion) or not c.activo;

  -- Los que ya no están se dan de baja (nunca se borran).
  update pascaldent.cups_catalog c set activo = false, vigencia_hasta = v.vigencia_desde
  where c.activo and not exists (select 1 from pascaldent.cups_version_items i where i.version_id = p_version and i.codigo = c.codigo);
  get diagnostics v_baja = row_count;

  insert into pascaldent.cups_catalog (codigo, descripcion, capitulo, grupo, subgrupo, categoria, notas, es_odontologico, activo, vigencia_desde, vigencia_hasta, version_id)
  select i.codigo, i.descripcion, i.capitulo, i.grupo, i.subgrupo, i.categoria, i.notas, i.es_odontologico, true, v.vigencia_desde, null, p_version
  from pascaldent.cups_version_items i where i.version_id = p_version
  on conflict (codigo) do update set descripcion = excluded.descripcion, capitulo = excluded.capitulo, grupo = excluded.grupo,
    subgrupo = excluded.subgrupo, categoria = excluded.categoria, notas = excluded.notas, es_odontologico = excluded.es_odontologico,
    activo = true, vigencia_hasta = null, version_id = excluded.version_id,
    vigencia_desde = case when pascaldent.cups_catalog.activo then pascaldent.cups_catalog.vigencia_desde else excluded.vigencia_desde end;

  update pascaldent.cups_versions set estado = 'reemplazada' where estado = 'vigente';
  update pascaldent.cups_versions set estado = 'vigente', cantidad = v_total, published_at = now() where id = p_version;
  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, new_data)
  values (null, auth.uid(), 'cups.publicar', 'cups_versions', p_version::text,
          jsonb_build_object('resolucion', v.resolucion, 'total', v_total, 'nuevos', v_nuevos, 'cambiados', v_cambiados, 'dados_de_baja', v_baja));
  return jsonb_build_object('total', v_total, 'nuevos', v_nuevos, 'cambiados', v_cambiados, 'dados_de_baja', v_baja);
end $$;

-- Diferencias entre un borrador y el catálogo vigente: nuevos, eliminados (se darán de baja) y con descripción cambiada.
create function pascaldent.cups_version_diff(p_version uuid)
returns table (cambio text, codigo text, descripcion_anterior text, descripcion_nueva text)
language sql stable security invoker set search_path = pascaldent, pg_temp as $$
  select 'nuevo', i.codigo, null::text, i.descripcion
  from pascaldent.cups_version_items i
  where i.version_id = p_version and not exists (select 1 from pascaldent.cups_catalog c where c.codigo = i.codigo and c.activo)
  union all
  select 'eliminado', c.codigo, c.descripcion, null::text
  from pascaldent.cups_catalog c
  where c.activo and not exists (select 1 from pascaldent.cups_version_items i where i.version_id = p_version and i.codigo = c.codigo)
  union all
  select 'cambiado', i.codigo, c.descripcion, i.descripcion
  from pascaldent.cups_version_items i join pascaldent.cups_catalog c on c.codigo = i.codigo and c.activo
  where pascaldent.f_normalizar(c.descripcion) <> pascaldent.f_normalizar(i.descripcion)
  order by 1, 2
$$;
revoke all on function pascaldent.publish_cups_version(uuid) from public, anon;
revoke all on function pascaldent.cups_version_diff(uuid) from public, anon;
grant execute on function pascaldent.publish_cups_version(uuid) to authenticated;
grant execute on function pascaldent.cups_version_diff(uuid) to authenticated;

-- ───────── Catálogo de condiciones del odontograma (global) ─────────
create table pascaldent.odontogram_conditions (
  code text primary key check (code ~ '^[a-z][a-z0-9_]*$'),
  nombre text not null,
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  simbolo text not null,
  ambito text not null check (ambito in ('superficie', 'diente')),
  orden int not null default 0
);
alter table pascaldent.odontogram_conditions enable row level security;
alter table pascaldent.odontogram_conditions force row level security;
revoke all on pascaldent.odontogram_conditions from anon, authenticated;
grant select, insert, update, delete on pascaldent.odontogram_conditions to authenticated;
create policy odontogram_conditions_select on pascaldent.odontogram_conditions for select to authenticated
  using (pascaldent.can_read_history()
         and (select pascaldent.feature_enabled((select pascaldent.current_clinic_id()), (select auth.uid()), 'odontograma')));
create policy odontogram_conditions_platform_all on pascaldent.odontogram_conditions for all to authenticated
  using ((select pascaldent.is_platform_admin())) with check ((select pascaldent.is_platform_admin()));

-- Conjunto estándar colombiano. Rojo = patología o pendiente; azul = restauración existente; gris = neutro.
insert into pascaldent.odontogram_conditions (code, nombre, color, simbolo, ambito, orden) values
  ('caries',              'Caries',                       '#B3261E', 'relleno',  'superficie', 10),
  ('obt_amalgama',        'Obturación en amalgama',       '#1B5FA8', 'relleno',  'superficie', 20),
  ('obt_resina',          'Obturación en resina',         '#1B5FA8', 'rayas',    'superficie', 30),
  ('obt_ionomero',        'Obturación en ionómero',       '#1B5FA8', 'puntos',   'superficie', 40),
  ('sellante',            'Sellante',                     '#1B5FA8', 'borde',    'superficie', 50),
  ('corona',              'Corona',                       '#1B5FA8', 'circulo',  'diente',     60),
  ('endodoncia',          'Endodoncia',                   '#1B5FA8', 'raiz',     'diente',     70),
  ('protesis_fija',       'Prótesis fija',                '#1B5FA8', 'puente',   'diente',     80),
  ('implante',            'Implante',                     '#1B5FA8', 'tornillo', 'diente',     90),
  ('retenedor',           'Retenedor',                    '#1B5FA8', 'ancla',    'diente',     100),
  ('ausente',             'Ausente',                      '#475A6E', 'barras',   'diente',     110),
  ('extraccion_indicada', 'Extracción indicada',          '#B3261E', 'equis',    'diente',     120),
  ('fractura',            'Fractura',                     '#B3261E', 'zigzag',   'diente',     130),
  ('movilidad',           'Movilidad',                    '#B3261E', 'ondas',    'diente',     140),
  ('restos_radiculares',  'Restos radiculares',           '#B3261E', 'resto',    'diente',     150),
  ('erupcion',            'Erupción',                     '#475A6E', 'flecha',   'diente',     160),
  ('supernumerario',      'Supernumerario',               '#475A6E', 'mas',      'diente',     170),
  ('diente_sano',         'Diente sano',                  '#1D6A44', 'check',    'diente',     180);

-- ───────── Utilidades comunes ─────────
create function pascaldent.historia_inmutable() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin
  raise exception 'la historia clínica es inalterable (% bloqueado en %); corrige con una nota aclaratoria', tg_op, tg_table_name
    using errcode = '42501';
end $$;
revoke all on function pascaldent.historia_inmutable() from public, anon, authenticated;

-- Auditoría de escritura: solo identificadores (el contenido clínico no se duplica en audit_log).
create function pascaldent.historia_audit() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
  values (new.clinic_id, auth.uid(), tg_argv[0], tg_table_name, new.id::text, null,
          jsonb_strip_nulls(jsonb_build_object('patient_id', new.patient_id)
            || case when tg_table_name = 'anamnesis_versions' then jsonb_build_object('version', to_jsonb(new) -> 'version') else '{}'::jsonb end
            || case when tg_table_name = 'odontogram_entries' then jsonb_build_object('diente', to_jsonb(new) -> 'diente', 'condicion', to_jsonb(new) -> 'condition_code', 'estado', to_jsonb(new) -> 'estado') else '{}'::jsonb end
            || case when tg_table_name = 'clinical_addenda' then jsonb_build_object('objetivo', to_jsonb(new) -> 'target_table', 'objetivo_id', to_jsonb(new) -> 'target_id') else '{}'::jsonb end));
  return null;
end $$;
revoke all on function pascaldent.historia_audit() from public, anon, authenticated;

-- ───────── clinical_records (una por paciente) ─────────
create table pascaldent.clinical_records (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint clinical_records_patient_fk foreign key (patient_id, clinic_id) references pascaldent.patients (id, clinic_id),
  constraint clinical_records_uno_por_paciente unique (clinic_id, patient_id),
  constraint clinical_records_llave unique (id, patient_id, clinic_id)
);

-- ───────── anamnesis_versions ─────────
create table pascaldent.anamnesis_versions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  record_id uuid not null,
  version int not null check (version >= 1),
  motivo_consulta text not null check (char_length(btrim(motivo_consulta)) between 1 and 2000),
  enfermedad_actual text check (char_length(enfermedad_actual) <= 4000),
  antecedentes_medicos jsonb not null default '{}' check (jsonb_typeof(antecedentes_medicos) = 'object' and octet_length(antecedentes_medicos::text) <= 20000),
  antecedentes_odontologicos text check (char_length(antecedentes_odontologicos) <= 4000),
  habitos jsonb not null default '{}' check (jsonb_typeof(habitos) = 'object' and octet_length(habitos::text) <= 10000),
  medicamentos text check (char_length(medicamentos) <= 2000),
  signos_vitales jsonb not null default '{}' check (jsonb_typeof(signos_vitales) = 'object' and octet_length(signos_vitales::text) <= 2000),
  examen_estomatologico jsonb not null default '{}' check (jsonb_typeof(examen_estomatologico) = 'object' and octet_length(examen_estomatologico::text) <= 20000),
  alertas_medicas text check (char_length(alertas_medicas) <= 2000),
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint anamnesis_record_fk foreign key (record_id, patient_id, clinic_id) references pascaldent.clinical_records (id, patient_id, clinic_id),
  constraint anamnesis_version_unica unique (record_id, version),
  constraint anamnesis_llave unique (id, clinic_id)
);
create index anamnesis_patient_idx on pascaldent.anamnesis_versions (clinic_id, patient_id, version desc);

-- ───────── odontogram_entries ─────────
create table pascaldent.odontogram_entries (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  record_id uuid not null,
  -- FDI: permanentes 11–18, 21–28, 31–38, 41–48; temporales 51–55, 61–65, 71–75, 81–85.
  diente smallint not null check (
    diente between 11 and 18 or diente between 21 and 28 or diente between 31 and 38 or diente between 41 and 48
    or diente between 51 and 55 or diente between 61 and 65 or diente between 71 and 75 or diente between 81 and 85),
  -- V vestibular, L lingual/palatina, M mesial, D distal, O oclusal/incisal. Nulo = diente completo.
  superficie text check (superficie in ('V', 'L', 'M', 'D', 'O')),
  condition_code text not null references pascaldent.odontogram_conditions(code),
  tipo text not null check (tipo in ('diagnostico_inicial', 'hallazgo', 'tratamiento_realizado', 'plan')),
  estado text not null default 'activo' check (estado in ('activo', 'anulacion')),
  anula_a uuid,
  motivo text check (char_length(btrim(motivo)) between 5 and 1000),
  cups_codigo text references pascaldent.cups_catalog(codigo),
  -- Versión de la resolución CUPS vigente al registrar (la fija la base; el cliente no la decide).
  cups_version_id uuid references pascaldent.cups_versions(id),
  observacion text check (char_length(observacion) <= 1000),
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint odontogram_record_fk foreign key (record_id, patient_id, clinic_id) references pascaldent.clinical_records (id, patient_id, clinic_id),
  constraint odontogram_llave unique (id, clinic_id),
  constraint odontogram_anula_fk foreign key (anula_a, clinic_id) references pascaldent.odontogram_entries (id, clinic_id),
  constraint odontogram_anulacion_coherente check ((estado = 'anulacion') = (anula_a is not null) and (estado = 'anulacion' or motivo is null) and (estado <> 'anulacion' or motivo is not null)),
  constraint odontogram_cups_solo_tratamiento check (cups_codigo is null or tipo in ('tratamiento_realizado', 'plan'))
);
create unique index odontogram_una_anulacion on pascaldent.odontogram_entries (anula_a) where anula_a is not null;
create index odontogram_patient_idx on pascaldent.odontogram_entries (clinic_id, patient_id, seq);

create function pascaldent.odontogram_entries_before_insert() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
declare
  v_ambito text;
  t pascaldent.odontogram_entries;
begin
  new.created_by := auth.uid();
  new.created_at := now();
  if new.estado = 'anulacion' then
    select * into t from pascaldent.odontogram_entries where id = new.anula_a and clinic_id = new.clinic_id and record_id = new.record_id;
    if not found then raise exception 'la entrada que se quiere anular no existe en esta historia' using errcode = '23503'; end if;
    if t.estado <> 'activo' then raise exception 'no se puede anular una anulación' using errcode = '23514'; end if;
    -- La anulación es copia de lo que anula, más el motivo.
    new.diente := t.diente; new.superficie := t.superficie; new.condition_code := t.condition_code;
    new.tipo := t.tipo; new.cups_codigo := t.cups_codigo; new.cups_version_id := t.cups_version_id;
    return new;
  end if;
  select ambito into v_ambito from pascaldent.odontogram_conditions where code = new.condition_code;
  if v_ambito = 'diente' and new.superficie is not null then
    raise exception 'la condición % aplica al diente completo, sin superficie', new.condition_code using errcode = '23514';
  end if;
  if v_ambito = 'superficie' and new.superficie is null then
    raise exception 'la condición % necesita una superficie', new.condition_code using errcode = '23514';
  end if;
  -- CUPS: obligatorio en «realizado» cuando el catálogo ya tiene datos; con el catálogo vacío se permite sin código.
  if new.tipo = 'tratamiento_realizado' and new.cups_codigo is null and exists (select 1 from pascaldent.cups_catalog where activo) then
    raise exception 'un tratamiento realizado necesita su código CUPS' using errcode = '23514', hint = 'cups_requerido';
  end if;
  -- Solo códigos activos de la versión vigente; la versión usada queda registrada.
  new.cups_version_id := null;
  if new.cups_codigo is not null then
    select c.version_id into new.cups_version_id from pascaldent.cups_catalog c
    where c.codigo = new.cups_codigo and c.activo and exists (select 1 from pascaldent.cups_versions v where v.id = c.version_id and v.estado = 'vigente');
    if new.cups_version_id is null then
      raise exception 'el código CUPS % no está activo en la versión vigente', new.cups_codigo using errcode = '23514', hint = 'cups_inactivo';
    end if;
  end if;
  return new;
end $$;
create trigger odontogram_entries_before_insert before insert on pascaldent.odontogram_entries
  for each row execute function pascaldent.odontogram_entries_before_insert();

-- ───────── clinical_addenda (notas aclaratorias) ─────────
create table pascaldent.clinical_addenda (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  record_id uuid not null,
  -- Cualquier registro de la historia; las evoluciones y consentimientos ampliarán esta lista.
  target_table text not null check (target_table in ('clinical_records', 'anamnesis_versions', 'odontogram_entries', 'clinical_addenda')),
  target_id uuid not null,
  texto text not null check (char_length(btrim(texto)) between 5 and 4000),
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint addenda_record_fk foreign key (record_id, patient_id, clinic_id) references pascaldent.clinical_records (id, patient_id, clinic_id),
  constraint addenda_llave unique (id, clinic_id)
);
create index addenda_patient_idx on pascaldent.clinical_addenda (clinic_id, patient_id, created_at);
create index addenda_target_idx on pascaldent.clinical_addenda (target_table, target_id);

create function pascaldent.clinical_addenda_before_insert() returns trigger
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
    else false end;
  if not ok then raise exception 'el registro al que se refiere la nota no existe en esta historia' using errcode = '23503'; end if;
  return new;
end $$;
create trigger clinical_addenda_before_insert before insert on pascaldent.clinical_addenda
  for each row execute function pascaldent.clinical_addenda_before_insert();

-- ───────── Anamnesis: número de versión y sincronía de alertas ─────────
create function pascaldent.anamnesis_before_insert() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  new.created_by := auth.uid();
  new.created_at := now();
  perform pg_advisory_xact_lock(hashtextextended(new.record_id::text, 0));
  select coalesce(max(v.version), 0) + 1 into new.version from pascaldent.anamnesis_versions v where v.record_id = new.record_id;
  return new;
end $$;
create trigger anamnesis_before_insert before insert on pascaldent.anamnesis_versions
  for each row execute function pascaldent.anamnesis_before_insert();

-- Las alertas médicas marcadas en la versión vigente se reflejan en la ficha (la recepción las ve ahí).
create function pascaldent.anamnesis_sync_alertas() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  update pascaldent.patients set alertas_medicas = nullif(btrim(new.alertas_medicas), '')
  where id = new.patient_id and clinic_id = new.clinic_id
    and alertas_medicas is distinct from nullif(btrim(new.alertas_medicas), '');
  return null;
end $$;
create trigger anamnesis_sync_alertas after insert on pascaldent.anamnesis_versions
  for each row execute function pascaldent.anamnesis_sync_alertas();
revoke all on function pascaldent.anamnesis_before_insert() from public, anon, authenticated;
revoke all on function pascaldent.anamnesis_sync_alertas() from public, anon, authenticated;
revoke all on function pascaldent.odontogram_entries_before_insert() from public, anon, authenticated;
revoke all on function pascaldent.clinical_addenda_before_insert() from public, anon, authenticated;

-- ───────── Inmutabilidad, auditoría, RLS y permisos ─────────
do $$
declare
  t text;
  v_accion text;
  v_feat text;
begin
  foreach t in array array['clinical_records', 'anamnesis_versions', 'odontogram_entries', 'clinical_addenda'] loop
    v_accion := case t when 'clinical_records' then 'historia.crear' when 'anamnesis_versions' then 'historia.anamnesis'
                       when 'odontogram_entries' then 'historia.odontograma' else 'historia.nota' end;
    execute format('create trigger %I before update or delete on pascaldent.%I for each row execute function pascaldent.historia_inmutable()', t || '_no_update_delete', t);
    execute format('create trigger %I before truncate on pascaldent.%I for each statement execute function pascaldent.historia_inmutable()', t || '_no_truncate', t);
    execute format('create trigger %I after insert on pascaldent.%I for each row execute function pascaldent.historia_audit(%L)', t || '_audit', t, v_accion);

    execute format('alter table pascaldent.%I enable row level security', t);
    execute format('alter table pascaldent.%I force row level security', t);
    execute format('revoke all on pascaldent.%I from anon, authenticated', t);
    execute format('grant select, insert on pascaldent.%I to authenticated', t);

    v_feat := format('(select pascaldent.feature_enabled(clinic_id, (select auth.uid()), %L))', 'historia_clinica');
    if t = 'odontogram_entries' then
      v_feat := v_feat || format(' and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), %L))', 'odontograma');
    end if;
    execute format('create policy %I on pascaldent.%I for select to authenticated using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_read_history()) and %s)', t || '_select', t, v_feat);
    execute format('create policy %I on pascaldent.%I for insert to authenticated with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_write_history()) and %s)', t || '_insert', t, v_feat);
  end loop;
end $$;

-- ───────── Funciones de la app ─────────
-- Abre (o devuelve) la historia del paciente. Invoker: la RLS exige rol de escritura y feature.
create function pascaldent.open_clinical_record(p_patient uuid) returns uuid
language plpgsql security invoker set search_path = pascaldent, pg_temp as $$
declare v_id uuid;
begin
  insert into pascaldent.clinical_records (clinic_id, patient_id) values ((select pascaldent.current_clinic_id()), p_patient)
  on conflict (clinic_id, patient_id) do nothing;
  select id into v_id from pascaldent.clinical_records where patient_id = p_patient;
  return v_id;
end $$;

-- Auditoría de lectura: la app la llama cada vez que alguien abre la historia.
create function pascaldent.log_record_access(p_patient uuid) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent.current_clinic_id();
begin
  if v_clinic is null or not pascaldent.can_read_history()
     or not pascaldent.feature_enabled(v_clinic, auth.uid(), 'historia_clinica')
     or not exists (select 1 from pascaldent.patients p where p.id = p_patient and p.clinic_id = v_clinic) then
    raise exception 'sin permiso para abrir esta historia' using errcode = '42501';
  end if;
  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id)
  values (v_clinic, auth.uid(), 'historia.lectura', 'clinical_records', p_patient::text);
end $$;

-- Estado del odontograma a una fecha: la última entrada vigente (no anulada) por diente y superficie.
-- p_inicial = true devuelve solo el diagnóstico inicial. SECURITY INVOKER: aplica la RLS de quien consulta.
create function pascaldent.odontogram_state(p_patient uuid, p_at timestamptz default now(), p_inicial boolean default false)
returns table (diente smallint, superficie text, entry_id uuid, condition_code text, tipo text, cups_codigo text, created_at timestamptz)
language sql stable security invoker set search_path = pascaldent, pg_temp as $$
  with e as (
    select * from pascaldent.odontogram_entries x
    where x.patient_id = p_patient and x.created_at <= p_at and (not p_inicial or x.tipo = 'diagnostico_inicial')
  )
  select distinct on (e.diente, e.superficie) e.diente, e.superficie, e.id, e.condition_code, e.tipo, e.cups_codigo, e.created_at
  from e
  where e.estado = 'activo' and not exists (select 1 from e a where a.estado = 'anulacion' and a.anula_a = e.id)
  order by e.diente, e.superficie, e.seq desc
$$;

-- Búsqueda CUPS: por código (prefijo) o texto (todas las palabras), solo odontológicos por defecto,
-- los más usados por la clínica primero. SECURITY INVOKER (la RLS limita el conteo a la propia clínica).
create function pascaldent.search_cups(p_q text default null, p_solo_odonto boolean default true, p_limit int default 20)
returns table (codigo text, descripcion text, usos bigint)
language sql stable security invoker set search_path = pascaldent, pg_temp as $$
  select c.codigo, c.descripcion, count(e.id) as usos
  from pascaldent.cups_catalog c
  left join pascaldent.odontogram_entries e on e.cups_codigo = c.codigo and e.estado = 'activo'
  where c.activo and (not p_solo_odonto or c.es_odontologico)
    and exists (select 1 from pascaldent.cups_versions v where v.id = c.version_id and v.estado = 'vigente')
    and (btrim(coalesce(p_q, '')) = '' or c.codigo like upper(btrim(p_q)) || '%'
         or not exists (
           select 1 from unnest(regexp_split_to_array(pascaldent.f_normalizar(p_q), ' ')) as t(term)
           where t.term <> '' and position(t.term in pascaldent.f_normalizar(c.descripcion)) = 0))
  group by c.codigo, c.descripcion
  order by usos desc, c.codigo
  limit least(greatest(coalesce(p_limit, 20), 1), 100)
$$;

revoke all on function pascaldent.open_clinical_record(uuid) from public, anon;
revoke all on function pascaldent.log_record_access(uuid) from public, anon;
revoke all on function pascaldent.odontogram_state(uuid, timestamptz, boolean) from public, anon;
revoke all on function pascaldent.search_cups(text, boolean, int) from public, anon;
grant execute on function pascaldent.open_clinical_record(uuid) to authenticated;
grant execute on function pascaldent.log_record_access(uuid) to authenticated;
grant execute on function pascaldent.odontogram_state(uuid, timestamptz, boolean) to authenticated;
grant execute on function pascaldent.search_cups(text, boolean, int) to authenticated;

commit;
