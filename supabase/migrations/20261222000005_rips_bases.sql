begin;

-- Bases de RIPS (F4-2a): tablas de referencia del Ministerio (Res. 948 de 2026, Documento Técnico 1) y datos maestros.
--
-- * Las tablas de referencia se entregan VACÍAS: solo se siembran sus NOMBRES. Los códigos los carga el super administrador
--   desde los archivos oficiales «TablaReferencia_*» del SISPRO. Aquí no hay ningún código del Ministerio.
-- * Los códigos se guardan como TEXTO (conservan los ceros a la izquierda). Un código que deja de venir queda inactivo; nunca se borra.
-- * Los datos maestros son opcionales (nulos). Un código se valida contra su tabla SOLO si esa tabla ya está cargada, y solo cuando
--   el valor cambia (una actualización posterior de la tabla no bloquea la edición del resto de la ficha).
-- * Escribir un dato de RIPS exige la feature «rips» (además de la RLS propia de cada tabla).

-- ───────── Tablas de referencia (globales) ─────────
create table pascaldent.rips_ref_tables (
  code text primary key check (code ~ '^[A-Za-z][A-Za-z0-9]*$'),
  nombre text not null,
  para_que text not null,
  obligatoria boolean not null default true,
  cargada_en timestamptz,
  cargada_por uuid,
  archivo text check (char_length(archivo) <= 260),
  cantidad int not null default 0 check (cantidad >= 0),
  -- Identificador de la última carga aplicada: hace que repetir el último lote no falle.
  ultima_carga uuid
);

create table pascaldent.rips_ref_values (
  table_code text not null references pascaldent.rips_ref_tables(code),
  codigo text not null check (char_length(codigo) between 1 and 40 and codigo = btrim(codigo)),
  nombre text not null check (char_length(nombre) between 1 and 1000),
  descripcion text check (char_length(descripcion) <= 2000),
  activo boolean not null default true,
  extra jsonb not null default '{}'::jsonb check (jsonb_typeof(extra) = 'object'),
  primary key (table_code, codigo)
);

-- Filas recibidas por lotes mientras llega el archivo completo. Nadie la lee ni la escribe directamente.
create table pascaldent.rips_ref_staging (
  carga uuid not null,
  table_code text not null references pascaldent.rips_ref_tables(code),
  codigo text not null,
  nombre text not null,
  descripcion text,
  activo boolean not null,
  extra jsonb not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (carga, codigo)
);

-- Solo los NOMBRES de las tablas que cita el Documento Técnico y que usa PascalDent.
insert into pascaldent.rips_ref_tables (code, nombre, para_que, obligatoria) values
  ('TipoIdPISIS',                          'Tipos de identificación',            'Documento del paciente y del profesional', true),
  ('RIPSTipoUsuarioVersion2',              'Tipos de usuario',                   'Condición del paciente en el sistema de salud', true),
  ('Sexo',                                 'Sexo',                               'Sexo del paciente', true),
  ('Pais',                                 'Países',                             'País de residencia y de origen del paciente', true),
  ('Municipio',                            'Municipios',                         'Municipio de residencia del paciente', true),
  ('ZonaVersion2',                         'Zona de residencia',                 'Zona urbana o rural del paciente', true),
  ('LstSiNo',                              'Sí / No',                            'Incapacidad', true),
  ('ModalidadAtencion',                    'Modalidades de atención',            'Forma en que se prestó el servicio', true),
  ('GrupoServicios',                       'Grupos de servicios',                'Grupo del servicio prestado', true),
  ('Servicios',                            'Servicios habilitados',              'Código del servicio prestado', true),
  ('RIPSFinalidadConsultaVersion2',        'Finalidad de la atención',           'Finalidad de consultas y procedimientos', true),
  ('RIPSCausaExternaVersion2',             'Causa que motiva la atención',       'Causa de las consultas', true),
  ('RIPSTipoDiagnosticoPrincipalVersion2', 'Tipos de diagnóstico principal',     'Si el diagnóstico es impresión o está confirmado', true),
  ('ViaIngresoUsuario',                    'Vías de ingreso',                    'Cómo llegó el paciente (procedimientos)', true),
  ('conceptoRecaudo',                      'Conceptos de recaudo',               'Copagos, cuotas moderadoras y pagos compartidos', true),
  ('TipoNota',                             'Tipos de nota',                      'Notas crédito, débito y ajustes de RIPS', true),
  ('modalidadPago',                        'Modalidades de pago',                'Cómo paga la entidad de un convenio', true),
  ('coberturaPlan',                        'Coberturas o planes de beneficios',  'Cobertura de un convenio', true),
  ('CUPSRips',                             'CUPS para RIPS',                     'Consulta de apoyo de los códigos CUPS válidos en RIPS', false);

do $$
declare t text;
begin
  foreach t in array array['rips_ref_tables', 'rips_ref_values', 'rips_ref_staging'] loop
    execute format('alter table pascaldent.%I enable row level security', t);
    execute format('alter table pascaldent.%I force row level security', t);
    execute format('revoke all on pascaldent.%I from anon, authenticated', t);
  end loop;
  foreach t in array array['rips_ref_tables', 'rips_ref_values'] loop
    execute format('grant select, insert, update on pascaldent.%I to authenticated', t);
    execute format('create policy %I on pascaldent.%I for select to authenticated using (true)', t || '_select', t);
    execute format('create policy %I on pascaldent.%I for insert to authenticated with check ((select pascaldent.is_platform_admin()))', t || '_platform_insert', t);
    execute format('create policy %I on pascaldent.%I for update to authenticated using ((select pascaldent.is_platform_admin())) with check ((select pascaldent.is_platform_admin()))', t || '_platform_update', t);
  end loop;
end $$;

-- Carga de una tabla por lotes. Cada lote se guarda aparte; con p_final = true se aplica TODO en una sola transacción:
-- se actualizan o crean los códigos recibidos y los que ya no vienen quedan inactivos (nunca se borran).
-- p_total es el número de códigos del archivo: si no llegaron todos, no se aplica nada.
create function pascaldent.import_rips_ref(p_table text, p_carga uuid, p_filas jsonb, p_final boolean default true, p_archivo text default null, p_total int default null)
returns jsonb
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  t pascaldent.rips_ref_tables;
  v_recibidos int; v_nuevos int; v_inactivados int; v_activos int;
begin
  if not pascaldent.is_platform_admin() then
    raise exception 'solo el super administrador carga las tablas de referencia' using errcode = '42501';
  end if;
  select * into t from pascaldent.rips_ref_tables where code = p_table for update;
  if not found then raise exception 'la tabla % no existe', p_table using errcode = '23514', hint = 'tabla_desconocida'; end if;
  if p_carga is null or p_filas is null or jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) > 2000 then
    raise exception 'el lote no es válido' using errcode = '23514', hint = 'lote_invalido';
  end if;
  -- Repetir el último lote de una carga ya aplicada no hace nada.
  if t.ultima_carga = p_carga then return jsonb_build_object('aplicada', true, 'cantidad', t.cantidad, 'nuevos', 0, 'inactivados', 0); end if;

  delete from pascaldent.rips_ref_staging where created_at < now() - interval '1 day';
  if exists (select 1 from pascaldent.rips_ref_staging s where s.carga = p_carga and (s.table_code <> p_table or s.created_by <> auth.uid())) then
    raise exception 'la carga no corresponde a esta tabla' using errcode = '23514', hint = 'lote_invalido';
  end if;

  insert into pascaldent.rips_ref_staging (carga, table_code, codigo, nombre, descripcion, activo, extra, created_by)
  select distinct on (btrim(x ->> 'codigo'))
         p_carga, p_table, btrim(x ->> 'codigo'), btrim(x ->> 'nombre'), nullif(btrim(x ->> 'descripcion'), ''),
         coalesce((x ->> 'activo')::boolean, true), coalesce(x -> 'extra', '{}'::jsonb), auth.uid()
  from jsonb_array_elements(p_filas) x
  order by btrim(x ->> 'codigo')
  on conflict (carga, codigo) do update set nombre = excluded.nombre, descripcion = excluded.descripcion, activo = excluded.activo, extra = excluded.extra;

  select count(*) into v_recibidos from pascaldent.rips_ref_staging where carga = p_carga;
  if not coalesce(p_final, false) then return jsonb_build_object('aplicada', false, 'recibidos', v_recibidos); end if;

  if v_recibidos = 0 or (p_total is not null and v_recibidos <> p_total) then
    raise exception 'la carga llegó incompleta (% de % códigos)', v_recibidos, p_total using errcode = '23514', hint = 'carga_incompleta';
  end if;

  select count(*) into v_nuevos from pascaldent.rips_ref_staging s
  where s.carga = p_carga and not exists (select 1 from pascaldent.rips_ref_values v where v.table_code = p_table and v.codigo = s.codigo);
  update pascaldent.rips_ref_values v set activo = false
  where v.table_code = p_table and v.activo and not exists (select 1 from pascaldent.rips_ref_staging s where s.carga = p_carga and s.codigo = v.codigo);
  get diagnostics v_inactivados = row_count;
  insert into pascaldent.rips_ref_values (table_code, codigo, nombre, descripcion, activo, extra)
  select p_table, s.codigo, s.nombre, s.descripcion, s.activo, s.extra from pascaldent.rips_ref_staging s where s.carga = p_carga
  on conflict (table_code, codigo) do update set nombre = excluded.nombre, descripcion = excluded.descripcion, activo = excluded.activo, extra = excluded.extra;

  select count(*) into v_activos from pascaldent.rips_ref_values where table_code = p_table and activo;
  update pascaldent.rips_ref_tables set cargada_en = now(), cargada_por = auth.uid(), archivo = left(p_archivo, 260), cantidad = v_activos, ultima_carga = p_carga
  where code = p_table;
  delete from pascaldent.rips_ref_staging where carga = p_carga;
  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, new_data)
  values (null, auth.uid(), 'rips.tabla.cargar', 'rips_ref_tables', p_table,
          jsonb_build_object('archivo', left(p_archivo, 260), 'activos', v_activos, 'nuevos', v_nuevos, 'inactivados', v_inactivados));
  return jsonb_build_object('aplicada', true, 'cantidad', v_activos, 'nuevos', v_nuevos, 'inactivados', v_inactivados);
end $$;
revoke all on function pascaldent.import_rips_ref(text, uuid, jsonb, boolean, text, int) from public, anon;
grant execute on function pascaldent.import_rips_ref(text, uuid, jsonb, boolean, text, int) to authenticated;

-- ───────── Validación contra las tablas (internas) ─────────
create function pascaldent._rips_exigir_codigo(p_table text, p_codigo text) returns void
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
begin
  if p_codigo is null or not exists (select 1 from pascaldent.rips_ref_tables t where t.code = p_table and t.cargada_en is not null) then return; end if;
  if not exists (select 1 from pascaldent.rips_ref_values v where v.table_code = p_table and v.codigo = p_codigo and v.activo) then
    raise exception 'el código % no está activo en la tabla %', p_codigo, p_table using errcode = '23514', hint = 'codigo_rips';
  end if;
end $$;
revoke all on function pascaldent._rips_exigir_codigo(text, text) from public, anon, authenticated;

-- Un usuario solo escribe datos de RIPS con la feature «rips» (los procesos internos de la base no pasan por aquí).
create function pascaldent._rips_exigir_feature(p_clinic uuid) returns void
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
begin
  if auth.uid() is null or pascaldent.is_platform_admin() then return; end if;
  if not pascaldent.feature_enabled(p_clinic, auth.uid(), 'rips') then
    raise exception 'el módulo RIPS está apagado' using errcode = '42501', hint = 'modulo_apagado';
  end if;
end $$;
revoke all on function pascaldent._rips_exigir_feature(uuid) from public, anon, authenticated;

-- ───────── Datos del facturador por clínica ─────────
create table pascaldent.clinic_rips_settings (
  clinic_id uuid primary key references pascaldent.clinics(id),
  nit text check (nit ~ '^[0-9]{4,12}$'),                 -- sin dígito de verificación
  razon_social text check (char_length(btrim(razon_social)) between 1 and 200),
  factura_electronica boolean not null default true,
  modalidad_atencion text check (char_length(modalidad_atencion) between 1 and 40),
  grupo_servicios text check (char_length(grupo_servicios) between 1 and 40),
  cod_servicio text check (char_length(cod_servicio) between 1 and 40),
  finalidad_consulta text check (char_length(finalidad_consulta) between 1 and 40),
  finalidad_procedimiento text check (char_length(finalidad_procedimiento) between 1 and 40),
  causa_motivo text check (char_length(causa_motivo) between 1 and 40),
  via_ingreso text check (char_length(via_ingreso) between 1 and 40),
  -- Qué código de ZonaVersion2 corresponde a la zona «U» y a la «R» de la ficha: lo elige el administrador.
  zona_urbana text check (char_length(zona_urbana) between 1 and 40),
  zona_rural text check (char_length(zona_rural) between 1 and 40),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table pascaldent.clinic_rips_settings enable row level security;
alter table pascaldent.clinic_rips_settings force row level security;
revoke all on pascaldent.clinic_rips_settings from anon, authenticated;
grant select, insert, update on pascaldent.clinic_rips_settings to authenticated;
create policy clinic_rips_settings_select on pascaldent.clinic_rips_settings for select to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'rips')));
create policy clinic_rips_settings_insert on pascaldent.clinic_rips_settings for insert to authenticated
  with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())
              and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'rips')));
create policy clinic_rips_settings_update on pascaldent.clinic_rips_settings for update to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'rips')))
  with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())
              and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'rips')));

create function pascaldent.rips_settings_before_write() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  n jsonb; o jsonb; x record;
begin
  if tg_op = 'UPDATE' and new.clinic_id is distinct from old.clinic_id then
    raise exception 'la configuración no puede cambiar de clínica' using errcode = '42501';
  end if;
  new.razon_social := nullif(btrim(new.razon_social), '');
  new.updated_at := now();
  new.updated_by := auth.uid();
  n := to_jsonb(new);
  o := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  for x in select * from (values
      ('modalidad_atencion', 'ModalidadAtencion'), ('grupo_servicios', 'GrupoServicios'), ('cod_servicio', 'Servicios'),
      ('finalidad_consulta', 'RIPSFinalidadConsultaVersion2'), ('finalidad_procedimiento', 'RIPSFinalidadConsultaVersion2'),
      ('causa_motivo', 'RIPSCausaExternaVersion2'), ('via_ingreso', 'ViaIngresoUsuario'),
      ('zona_urbana', 'ZonaVersion2'), ('zona_rural', 'ZonaVersion2')) as v(columna, tabla) loop
    if (n ->> x.columna) is distinct from (o ->> x.columna) then perform pascaldent._rips_exigir_codigo(x.tabla, n ->> x.columna); end if;
  end loop;
  return new;
end $$;
revoke all on function pascaldent.rips_settings_before_write() from public, anon, authenticated;
create trigger clinic_rips_settings_before_write before insert or update on pascaldent.clinic_rips_settings
  for each row execute function pascaldent.rips_settings_before_write();

create function pascaldent.rips_settings_audit() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
  values (new.clinic_id, auth.uid(), case tg_op when 'INSERT' then 'rips.datos.crear' else 'rips.datos.editar' end,
          'clinic_rips_settings', new.clinic_id::text, case when tg_op = 'INSERT' then null else to_jsonb(old) end, to_jsonb(new));
  return null;
end $$;
revoke all on function pascaldent.rips_settings_audit() from public, anon, authenticated;
create trigger clinic_rips_settings_audit after insert or update on pascaldent.clinic_rips_settings
  for each row execute function pascaldent.rips_settings_audit();

-- ───────── Sedes: código de habilitación ─────────
-- La política branches_admin_all ya deja escribir sedes SOLO al dueño o administrador de la misma clínica: no se abren permisos.
alter table pascaldent.branches add column codigo_habilitacion text check (codigo_habilitacion ~ '^[0-9]{12}$');

create function pascaldent.branches_rips_guard() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  if new.codigo_habilitacion is distinct from (case when tg_op = 'UPDATE' then old.codigo_habilitacion end) then
    perform pascaldent._rips_exigir_feature(new.clinic_id);
    insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
    values (new.clinic_id, auth.uid(), 'rips.sede.habilitacion', 'branches', new.id::text,
            case when tg_op = 'UPDATE' then jsonb_build_object('codigo_habilitacion', old.codigo_habilitacion) end,
            jsonb_build_object('codigo_habilitacion', new.codigo_habilitacion));
  end if;
  return new;
end $$;
revoke all on function pascaldent.branches_rips_guard() from public, anon, authenticated;
create trigger branches_rips_guard after insert or update on pascaldent.branches
  for each row execute function pascaldent.branches_rips_guard();

-- ───────── Profesionales: documento ─────────
alter table pascaldent.professionals
  add column tipo_documento text check (tipo_documento in ('CC', 'CE', 'CD', 'PA', 'SC', 'PE', 'DE', 'PT')),
  add column numero_documento text check (numero_documento ~ '^[A-Z0-9]{4,20}$'),
  add constraint professionals_documento_completo check ((tipo_documento is null) = (numero_documento is null));

create function pascaldent.professionals_rips_guard() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_old_t text; v_old_n text;
begin
  new.numero_documento := upper(new.numero_documento);
  if tg_op = 'UPDATE' then v_old_t := old.tipo_documento; v_old_n := old.numero_documento; end if;
  if (new.tipo_documento, new.numero_documento) is distinct from (v_old_t, v_old_n) then
    perform pascaldent._rips_exigir_feature(new.clinic_id);
  end if;
  return new;
end $$;
revoke all on function pascaldent.professionals_rips_guard() from public, anon, authenticated;
create trigger professionals_rips_guard before insert or update on pascaldent.professionals
  for each row execute function pascaldent.professionals_rips_guard();

-- ───────── Pacientes ─────────
alter table pascaldent.patients
  add column tipo_usuario_rips text check (char_length(tipo_usuario_rips) between 1 and 40),
  add column pais_residencia text check (pais_residencia ~ '^[0-9]{3}$'),
  add column pais_origen text check (pais_origen ~ '^[0-9]{3}$');

create function pascaldent.patients_rips_guard() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_tu text; v_pr text; v_po text;
begin
  if tg_op = 'UPDATE' then v_tu := old.tipo_usuario_rips; v_pr := old.pais_residencia; v_po := old.pais_origen; end if;
  if (new.tipo_usuario_rips, new.pais_residencia, new.pais_origen) is distinct from (v_tu, v_pr, v_po) then
    perform pascaldent._rips_exigir_feature(new.clinic_id);
    if new.tipo_usuario_rips is distinct from v_tu then perform pascaldent._rips_exigir_codigo('RIPSTipoUsuarioVersion2', new.tipo_usuario_rips); end if;
    if new.pais_residencia is distinct from v_pr then perform pascaldent._rips_exigir_codigo('Pais', new.pais_residencia); end if;
    if new.pais_origen is distinct from v_po then perform pascaldent._rips_exigir_codigo('Pais', new.pais_origen); end if;
  end if;
  return new;
end $$;
revoke all on function pascaldent.patients_rips_guard() from public, anon, authenticated;
create trigger patients_rips_guard before insert or update on pascaldent.patients
  for each row execute function pascaldent.patients_rips_guard();

-- ───────── Convenios: quién paga ─────────
alter table pascaldent.agreements
  add column tipo_pagador text check (tipo_pagador in ('particular', 'eps_contributivo', 'eps_subsidiado', 'prepagada', 'complementario', 'poliza', 'especial', 'arl', 'soat', 'otro')),
  add column cobertura_plan text check (char_length(cobertura_plan) between 1 and 40),
  add column modalidad_pago text check (char_length(modalidad_pago) between 1 and 40);

create function pascaldent.agreements_rips_guard() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_tp text; v_cp text; v_mp text;
begin
  if tg_op = 'UPDATE' then v_tp := old.tipo_pagador; v_cp := old.cobertura_plan; v_mp := old.modalidad_pago; end if;
  if (new.tipo_pagador, new.cobertura_plan, new.modalidad_pago) is distinct from (v_tp, v_cp, v_mp) then
    perform pascaldent._rips_exigir_feature(new.clinic_id);
    if new.cobertura_plan is distinct from v_cp then perform pascaldent._rips_exigir_codigo('coberturaPlan', new.cobertura_plan); end if;
    if new.modalidad_pago is distinct from v_mp then perform pascaldent._rips_exigir_codigo('modalidadPago', new.modalidad_pago); end if;
  end if;
  return new;
end $$;
revoke all on function pascaldent.agreements_rips_guard() from public, anon, authenticated;
create trigger agreements_rips_guard before insert or update on pascaldent.agreements
  for each row execute function pascaldent.agreements_rips_guard();

-- ───────── Lo que falta para generar RIPS ─────────
-- Municipio y zona solo se exigen a residentes en Colombia (país 170, como indica el Documento Técnico) o sin país anotado.
create function pascaldent.rips_readiness() returns jsonb
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent.current_clinic_id();
  s pascaldent.clinic_rips_settings;
  v_pac jsonb;
begin
  if v_clinic is null or not pascaldent.feature_enabled(v_clinic, auth.uid(), 'rips') then
    raise exception 'el módulo RIPS no está disponible' using errcode = '42501', hint = 'modulo_apagado';
  end if;
  select * into s from pascaldent.clinic_rips_settings where clinic_id = v_clinic;

  with p as (
    select (x.fecha_nacimiento is null) as fn, (x.sexo is null) as sx,
           (x.municipio_codigo is null and coalesce(x.pais_residencia, '170') = '170') as mu,
           (x.zona is null and coalesce(x.pais_residencia, '170') = '170') as zo,
           (x.tipo_usuario_rips is null) as tu, (x.pais_residencia is null) as pr, (x.pais_origen is null) as po
    from pascaldent.patients x where x.clinic_id = v_clinic and x.estado = 'activo'
  )
  select jsonb_build_object(
    'activos', count(*), 'total', count(*) filter (where fn or sx or mu or zo or tu or pr or po),
    'fecha_nacimiento', count(*) filter (where fn), 'sexo', count(*) filter (where sx), 'municipio', count(*) filter (where mu),
    'zona', count(*) filter (where zo), 'tipo_usuario', count(*) filter (where tu), 'pais_residencia', count(*) filter (where pr),
    'pais_origen', count(*) filter (where po))
  into v_pac from p;

  return jsonb_build_object(
    'tablas_faltantes', coalesce((select jsonb_agg(jsonb_build_object('code', t.code, 'nombre', t.nombre) order by t.code)
                                  from pascaldent.rips_ref_tables t where t.obligatoria and t.cargada_en is null), '[]'::jsonb),
    'clinica_faltantes', coalesce((select jsonb_agg(c.campo order by c.orden) from (values
        (1, 'nit', s.nit), (2, 'razon_social', s.razon_social), (3, 'modalidad_atencion', s.modalidad_atencion),
        (4, 'grupo_servicios', s.grupo_servicios), (5, 'cod_servicio', s.cod_servicio), (6, 'finalidad_consulta', s.finalidad_consulta),
        (7, 'finalidad_procedimiento', s.finalidad_procedimiento), (8, 'causa_motivo', s.causa_motivo), (9, 'via_ingreso', s.via_ingreso),
        (10, 'zona_urbana', s.zona_urbana), (11, 'zona_rural', s.zona_rural)) as c(orden, campo, valor) where c.valor is null), '[]'::jsonb),
    'sedes_sin_codigo', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'nombre', b.name) order by b.name, b.id)
                                  from pascaldent.branches b where b.clinic_id = v_clinic and b.codigo_habilitacion is null), '[]'::jsonb),
    'profesionales_sin_documento', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'nombre', r.nombre) order by r.nombre, r.id)
                                  from pascaldent.professionals r where r.clinic_id = v_clinic and r.activo and r.numero_documento is null), '[]'::jsonb),
    'pacientes_incompletos', v_pac,
    'convenios_sin_pagador', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre) order by a.nombre, a.id)
                                  from pascaldent.agreements a where a.clinic_id = v_clinic and a.activo and a.tipo_pagador is null), '[]'::jsonb));
end $$;
revoke all on function pascaldent.rips_readiness() from public, anon;
grant execute on function pascaldent.rips_readiness() to authenticated;

commit;
