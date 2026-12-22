begin;

-- RIPS con factura electrónica (F4-2b): documentos, líneas, estados y plazo de radicación.
--
-- * Un documento = una factura electrónica emitida en otro programa. Sin factura, notas y conexión con el validador: todavía no.
-- * Todo se escribe SOLO por funciones SECURITY DEFINER que exigen feature «rips» y rol owner/admin. Las tablas solo se pueden leer
--   (RLS por clínica + feature + administrador: tienen datos clínicos). Nada se borra, salvo líneas de un borrador.
-- * Un procedimiento de evolución solo puede estar en UN documento no anulado (índice único parcial sobre las líneas vigentes).
-- * Ningún código del Ministerio se inventa aquí: salen de rips_ref_values y sus columnas Extra_*.

-- ───────── Tipo de diagnóstico habitual y CUPSRips obligatoria ─────────
alter table pascaldent.clinic_rips_settings add column tipo_diagnostico text check (char_length(tipo_diagnostico) between 1 and 40);
update pascaldent.rips_ref_tables set obligatoria = true where code = 'CUPSRips';

create or replace function pascaldent.rips_settings_before_write() returns trigger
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
      ('tipo_diagnostico', 'RIPSTipoDiagnosticoPrincipalVersion2'),
      ('zona_urbana', 'ZonaVersion2'), ('zona_rural', 'ZonaVersion2')) as v(columna, tabla) loop
    if (n ->> x.columna) is distinct from (o ->> x.columna) then perform pascaldent._rips_exigir_codigo(x.tabla, n ->> x.columna); end if;
  end loop;
  return new;
end $$;

create or replace function pascaldent.rips_readiness() returns jsonb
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
        (10, 'tipo_diagnostico', s.tipo_diagnostico),
        (11, 'zona_urbana', s.zona_urbana), (12, 'zona_rural', s.zona_rural)) as c(orden, campo, valor) where c.valor is null), '[]'::jsonb),
    'sedes_sin_codigo', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'nombre', b.name) order by b.name, b.id)
                                  from pascaldent.branches b where b.clinic_id = v_clinic and b.codigo_habilitacion is null), '[]'::jsonb),
    'profesionales_sin_documento', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'nombre', r.nombre) order by r.nombre, r.id)
                                  from pascaldent.professionals r where r.clinic_id = v_clinic and r.activo and r.numero_documento is null), '[]'::jsonb),
    'pacientes_incompletos', v_pac,
    'convenios_sin_pagador', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre) order by a.nombre, a.id)
                                  from pascaldent.agreements a where a.clinic_id = v_clinic and a.activo and a.tipo_pagador is null), '[]'::jsonb));
end $$;

-- ───────── Buscador de municipios (tabla oficial; vacío si no está cargada) ─────────
create function pascaldent.search_municipios(p_q text, p_limit int default 20)
returns table (codigo text, nombre text, departamento text)
language sql stable security invoker set search_path = pascaldent, pg_temp as $$
  select v.codigo, v.nombre,
         coalesce((select e.value from jsonb_each_text(v.extra) e where e.key = 'Extra_I' or e.key like 'Extra\_I:%' limit 1), left(v.codigo, 2))
  from pascaldent.rips_ref_values v
  where v.table_code = 'Municipio' and v.activo and btrim(coalesce(p_q, '')) <> ''
    and (v.codigo like btrim(p_q) || '%' or position(pascaldent.f_normalizar(p_q) in pascaldent.f_normalizar(v.nombre)) > 0)
  order by position(pascaldent.f_normalizar(p_q) in pascaldent.f_normalizar(v.nombre)) <> 1, v.nombre, v.codigo
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;
revoke all on function pascaldent.search_municipios(text, int) from public, anon;
grant execute on function pascaldent.search_municipios(text, int) to authenticated;

-- ───────── Festivos de Colombia y plazo de 22 días hábiles ─────────
-- La tabla holidays_co ya trae 2026 y 2027 (agenda). Para años que no estén cargados se calculan con la misma regla (Ley 51 de 1983).
create function pascaldent.festivos_co(y int) returns setof date
language plpgsql immutable set search_path = pascaldent, pg_temp as $$
declare
  a int := y % 19; b int := y / 100; c int := y % 100; h int; l int; m int; pascua date; x record;
begin
  h := (19 * a + b - b / 4 - (b - (b + 8) / 25 + 1) / 3 + 15) % 30;
  l := (32 + 2 * (b % 4) + 2 * (c / 4) - h - c % 4) % 7;
  m := (a + 11 * h + 22 * l) / 451;
  pascua := make_date(y, (h + l - 7 * m + 114) / 31, ((h + l - 7 * m + 114) % 31) + 1);
  for x in select * from (values
      (make_date(y, 1, 1), false), (make_date(y, 1, 6), true), (make_date(y, 3, 19), true), (pascua - 3, false), (pascua - 2, false),
      (make_date(y, 5, 1), false), (pascua + 43, false), (pascua + 64, false), (pascua + 71, false), (make_date(y, 6, 29), true),
      (make_date(y, 7, 20), false), (make_date(y, 8, 7), false), (make_date(y, 8, 15), true), (make_date(y, 10, 12), true),
      (make_date(y, 11, 1), true), (make_date(y, 11, 11), true), (make_date(y, 12, 8), false), (make_date(y, 12, 25), false)) as v(dia, traslada) loop
    return next case when x.traslada then x.dia + ((8 - extract(isodow from x.dia)::int) % 7) else x.dia end;
  end loop;
end $$;

create function pascaldent.es_habil(p date) returns boolean
language sql stable security invoker set search_path = pascaldent, pg_temp as $$
  select extract(isodow from p) < 6
    and not exists (select 1 from pascaldent.holidays_co h where h.fecha = p)
    and (exists (select 1 from pascaldent.holidays_co h where h.fecha >= date_trunc('year', p::timestamp)::date and h.fecha < (date_trunc('year', p::timestamp) + interval '1 year')::date)
         or p not in (select pascaldent.festivos_co(extract(year from p)::int)))
$$;
revoke all on function pascaldent.festivos_co(int) from public, anon;
grant execute on function pascaldent.festivos_co(int) to authenticated;

-- Último día para radicar: el día hábil número 22 DESPUÉS de la fecha de la factura.
create function pascaldent.rips_plazo(p_factura date) returns date
language sql stable security invoker set search_path = pascaldent, pg_temp as $$
  select d from (
    select g::date as d, row_number() over (order by g) as n
    from generate_series(p_factura + 1, p_factura + 90, interval '1 day') g
    where pascaldent.es_habil(g::date)
  ) t where n = 22
$$;

-- Días hábiles que quedan desde p_hoy hasta el plazo (0 = hoy es el último; negativo = vencido hace tantos hábiles).
create function pascaldent.rips_dias_restantes(p_factura date, p_hoy date default null) returns int
language sql stable security invoker set search_path = pascaldent, pg_temp as $$
  with x as (select pascaldent.rips_plazo(p_factura) as limite, coalesce(p_hoy, pascaldent.hoy_co()) as hoy)
  select case when hoy <= limite
    then (select count(*)::int from generate_series(hoy + 1, limite, interval '1 day') g where pascaldent.es_habil(g::date))
    else -greatest(1, (select count(*)::int from generate_series(limite + 1, hoy, interval '1 day') g where pascaldent.es_habil(g::date))) end
  from x
$$;
revoke all on function pascaldent.es_habil(date) from public, anon;
revoke all on function pascaldent.rips_plazo(date) from public, anon;
revoke all on function pascaldent.rips_dias_restantes(date, date) from public, anon;
grant execute on function pascaldent.es_habil(date), pascaldent.rips_plazo(date), pascaldent.rips_dias_restantes(date, date) to authenticated;

-- ───────── Documentos ─────────
alter table pascaldent.evolution_procedures add constraint evoproc_llave unique (id, patient_id, clinic_id);

create table pascaldent.rips_document_counters (
  clinic_id uuid primary key references pascaldent.clinics(id),
  ultimo bigint not null default 0 check (ultimo >= 0)
);

create table pascaldent.rips_documents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  numero bigint not null check (numero >= 1),
  estado text not null default 'borrador' check (estado in ('borrador', 'generado', 'aprobado', 'rechazado', 'anulado')),
  -- Cambia con cada edición: al generar se comprueba que nadie haya cambiado nada entre la revisión y el guardado.
  revision int not null default 1,
  branch_id uuid not null,
  agreement_id uuid,
  convenio_nombre text,
  pagador text not null,
  cobertura_plan text check (char_length(cobertura_plan) between 1 and 40),
  modalidad_pago text check (char_length(modalidad_pago) between 1 and 40),
  num_factura text not null check (char_length(num_factura) between 1 and 30 and num_factura = btrim(num_factura)),
  fecha_factura date not null,
  total_factura bigint not null check (total_factura between 0 and 100000000000),
  total_moderador bigint not null default 0 check (total_moderador between 0 and 100000000000),
  periodo_desde date not null,
  periodo_hasta date not null,
  json_texto text check (char_length(json_texto) <= 5000000),
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  generado_en timestamptz,
  cuv text check (char_length(cuv) between 20 and 200 and cuv !~ '\s'),
  cuv_en timestamptz,
  respuesta text check (char_length(respuesta) <= 300000),
  radicado_en timestamptz,
  anulado_motivo text check (char_length(anulado_motivo) <= 1000),
  anulado_en timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ripsdoc_llave unique (id, clinic_id),
  constraint ripsdoc_numero unique (clinic_id, numero),
  constraint ripsdoc_branch_fk foreign key (branch_id, clinic_id) references pascaldent.branches (id, clinic_id),
  constraint ripsdoc_agreement_fk foreign key (agreement_id, clinic_id) references pascaldent.agreements (id, clinic_id),
  constraint ripsdoc_periodo check (periodo_hasta >= periodo_desde and periodo_hasta - periodo_desde <= 366),
  constraint ripsdoc_generado check (estado not in ('generado', 'aprobado', 'rechazado') or (json_texto is not null and sha256 is not null and generado_en is not null)),
  constraint ripsdoc_aprobado check (estado <> 'aprobado' or (cuv is not null and cuv_en is not null)),
  constraint ripsdoc_anulado check (estado <> 'anulado' or (char_length(btrim(coalesce(anulado_motivo, ''))) >= 5 and anulado_en is not null))
);
create unique index ripsdoc_factura_uidx on pascaldent.rips_documents (clinic_id, upper(num_factura)) where estado <> 'anulado';
create index ripsdoc_lista_idx on pascaldent.rips_documents (clinic_id, created_at desc);

create table pascaldent.rips_document_patients (
  clinic_id uuid not null references pascaldent.clinics(id),
  document_id uuid not null,
  patient_id uuid not null,
  incapacidad boolean not null default false,
  tipo_usuario text check (char_length(tipo_usuario) between 1 and 40),
  registro_siras text check (char_length(registro_siras) between 1 and 60),
  primary key (document_id, patient_id),
  constraint ripsdp_document_fk foreign key (document_id, clinic_id) references pascaldent.rips_documents (id, clinic_id),
  constraint ripsdp_patient_fk foreign key (patient_id, clinic_id) references pascaldent.patients (id, clinic_id)
);

create table pascaldent.rips_lines (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  document_id uuid not null,
  patient_id uuid not null,
  evolution_id uuid not null,
  procedure_id uuid not null,
  -- Con cantidad > 1 hay una línea por unidad.
  unidad smallint not null check (unidad between 1 and 99),
  -- false cuando el documento se anula: libera el procedimiento sin borrar la línea.
  vigente boolean not null default true,
  tipo text not null check (tipo in ('consulta', 'procedimiento')),
  cups text,
  descripcion text not null,
  diente smallint,
  fecha timestamptz not null,
  professional_id uuid,
  profesional_nombre text,
  prof_tipo_doc text check (prof_tipo_doc in ('CC', 'CE', 'CD', 'PA', 'SC', 'PE', 'DE', 'PT')),
  prof_num_doc text check (prof_num_doc ~ '^[A-Z0-9]{4,20}$'),
  dx_principal text check (dx_principal ~ '^[A-Z][0-9]{2}[0-9A-Z]{0,2}$'),
  dx_rel1 text check (dx_rel1 ~ '^[A-Z][0-9]{2}[0-9A-Z]{0,2}$'),
  dx_rel2 text check (dx_rel2 ~ '^[A-Z][0-9]{2}[0-9A-Z]{0,2}$'),
  dx_rel3 text check (dx_rel3 ~ '^[A-Z][0-9]{2}[0-9A-Z]{0,2}$'),
  tipo_dx text check (char_length(tipo_dx) <= 40),
  finalidad text check (char_length(finalidad) <= 40),
  causa text check (char_length(causa) <= 40),
  modalidad text check (char_length(modalidad) <= 40),
  grupo text check (char_length(grupo) <= 40),
  servicio text check (char_length(servicio) <= 40),
  via text check (char_length(via) <= 40),
  autorizacion text check (char_length(autorizacion) <= 30),
  vr_servicio bigint not null default 0 check (vr_servicio between 0 and 100000000000),
  concepto_recaudo text check (char_length(concepto_recaudo) <= 40),
  valor_moderador bigint not null default 0 check (valor_moderador between 0 and 9999999999),
  num_fev_moderador text check (char_length(num_fev_moderador) <= 30),
  -- Ítem de presupuesto del que salió el valor sugerido (para no usarlo dos veces).
  plan_item_id uuid,
  constraint ripsline_document_fk foreign key (document_id, clinic_id) references pascaldent.rips_documents (id, clinic_id),
  constraint ripsline_patient_fk foreign key (document_id, patient_id) references pascaldent.rips_document_patients (document_id, patient_id),
  constraint ripsline_evolution_fk foreign key (evolution_id, patient_id, clinic_id) references pascaldent.clinical_evolutions (id, patient_id, clinic_id),
  constraint ripsline_procedure_fk foreign key (procedure_id, patient_id, clinic_id) references pascaldent.evolution_procedures (id, patient_id, clinic_id),
  constraint ripsline_professional_fk foreign key (professional_id, clinic_id) references pascaldent.professionals (id, clinic_id),
  constraint ripsline_item_fk foreign key (plan_item_id, clinic_id) references pascaldent.treatment_plan_items (id, clinic_id)
);
-- Toda inclusión pone TODAS las unidades: dos documentos a la vez chocan en la unidad 1.
create unique index ripsline_procedimiento_uidx on pascaldent.rips_lines (procedure_id, unidad) where vigente;
create unique index ripsline_item_uidx on pascaldent.rips_lines (plan_item_id, unidad) where vigente and plan_item_id is not null;
create index ripsline_doc_idx on pascaldent.rips_lines (clinic_id, document_id, fecha);

-- ───────── Guardas: transiciones y documento congelado ─────────
create function pascaldent.rips_doc_guard() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  if tg_op <> 'UPDATE' then raise exception 'un RIPS no se borra: se anula con motivo' using errcode = '42501'; end if;
  if (new.id, new.clinic_id, new.numero, new.created_by, new.created_at) is distinct from (old.id, old.clinic_id, old.numero, old.created_by, old.created_at) then
    raise exception 'ese dato del RIPS no cambia' using errcode = '42501', hint = 'rips_congelado';
  end if;
  if old.estado = 'anulado' then raise exception 'un RIPS anulado no cambia' using errcode = '42501', hint = 'rips_congelado'; end if;
  if new.estado is distinct from old.estado and (old.estado, new.estado) not in (
      ('borrador', 'generado'), ('borrador', 'anulado'), ('generado', 'borrador'), ('generado', 'aprobado'), ('generado', 'rechazado'),
      ('generado', 'anulado'), ('rechazado', 'borrador'), ('rechazado', 'anulado'), ('aprobado', 'anulado')) then
    raise exception 'un RIPS % no puede pasar a %', old.estado, new.estado using errcode = '23514', hint = 'transicion_invalida';
  end if;
  -- Fuera de borrador no se toca el contenido.
  if old.estado <> 'borrador' and
     (new.branch_id, new.agreement_id, new.convenio_nombre, new.pagador, new.cobertura_plan, new.modalidad_pago, new.num_factura, new.fecha_factura,
      new.total_factura, new.total_moderador, new.periodo_desde, new.periodo_hasta)
     is distinct from (old.branch_id, old.agreement_id, old.convenio_nombre, old.pagador, old.cobertura_plan, old.modalidad_pago, old.num_factura, old.fecha_factura,
      old.total_factura, old.total_moderador, old.periodo_desde, old.periodo_hasta) then
    raise exception 'el RIPS generado está congelado' using errcode = '42501', hint = 'rips_congelado';
  end if;
  if old.estado <> 'borrador' and new.estado <> 'borrador' and (new.json_texto, new.sha256, new.generado_en) is distinct from (old.json_texto, old.sha256, old.generado_en) then
    raise exception 'el archivo generado no cambia' using errcode = '42501', hint = 'rips_congelado';
  end if;
  if old.estado = 'aprobado' and (new.cuv, new.cuv_en, new.respuesta) is distinct from (old.cuv, old.cuv_en, old.respuesta) then
    raise exception 'un RIPS aprobado no cambia' using errcode = '42501', hint = 'rips_congelado';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger rips_documents_guard before update or delete on pascaldent.rips_documents for each row execute function pascaldent.rips_doc_guard();

create function pascaldent.rips_detalle_guard() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_estado text; v_doc uuid;
begin
  if tg_op = 'DELETE' then v_doc := old.document_id; else v_doc := new.document_id; end if;
  select estado into v_estado from pascaldent.rips_documents where id = v_doc;
  if v_estado = 'borrador' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  -- Al anular solo se liberan las líneas (vigente = false); nada más cambia.
  if tg_op = 'UPDATE' and v_estado = 'anulado' and to_jsonb(new) - 'vigente' = to_jsonb(old) - 'vigente' then return new; end if;
  raise exception 'el RIPS generado está congelado' using errcode = '42501', hint = 'rips_congelado';
end $$;
create trigger rips_lines_guard before insert or update or delete on pascaldent.rips_lines for each row execute function pascaldent.rips_detalle_guard();
create trigger rips_document_patients_guard before insert or update or delete on pascaldent.rips_document_patients for each row execute function pascaldent.rips_detalle_guard();
revoke all on function pascaldent.rips_doc_guard() from public, anon, authenticated;
revoke all on function pascaldent.rips_detalle_guard() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['rips_document_counters', 'rips_documents', 'rips_document_patients', 'rips_lines'] loop
    execute format('alter table pascaldent.%I enable row level security', t);
    execute format('alter table pascaldent.%I force row level security', t);
    execute format('revoke all on pascaldent.%I from anon, authenticated', t);
  end loop;
  foreach t in array array['rips_documents', 'rips_document_patients', 'rips_lines'] loop
    execute format('grant select on pascaldent.%I to authenticated', t);
    execute format('create policy %I on pascaldent.%I for select to authenticated using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), %L)))', t || '_select', t, 'rips');
  end loop;
end $$;

-- Campos calculados para la lista.
create function pascaldent.limite_radicacion(d pascaldent.rips_documents) returns date
language sql stable security invoker set search_path = pascaldent, pg_temp as $$ select pascaldent.rips_plazo(d.fecha_factura) $$;
create function pascaldent.dias_restantes(d pascaldent.rips_documents) returns int
language sql stable security invoker set search_path = pascaldent, pg_temp as $$ select pascaldent.rips_dias_restantes(d.fecha_factura) $$;
revoke all on function pascaldent.limite_radicacion(pascaldent.rips_documents), pascaldent.dias_restantes(pascaldent.rips_documents) from public, anon;
grant execute on function pascaldent.limite_radicacion(pascaldent.rips_documents), pascaldent.dias_restantes(pascaldent.rips_documents) to authenticated;

-- ───────── Utilidades internas ─────────
create function pascaldent._rips_admin() returns uuid
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent.current_clinic_id();
begin
  if v_clinic is null or not pascaldent.feature_enabled(v_clinic, auth.uid(), 'rips') then
    raise exception 'el módulo RIPS no está disponible' using errcode = '42501', hint = 'modulo_apagado';
  end if;
  if not pascaldent.is_clinic_admin() then
    raise exception 'solo el dueño o un administrador maneja los RIPS' using errcode = '42501', hint = 'solo_admin';
  end if;
  return v_clinic;
end $$;

-- Columna Extra_* de una tabla de referencia (el encabezado puede venir como «Extra_I» o «Extra_I:Nombre»).
create function pascaldent._rips_extra(p_table text, p_codigo text, p_columna text) returns text
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select e.value from pascaldent.rips_ref_values v, jsonb_each_text(v.extra) e
  where v.table_code = p_table and v.codigo = p_codigo and v.activo and (e.key = p_columna or starts_with(e.key, p_columna || ':'))
  limit 1
$$;

create function pascaldent._rips_bloquear(p_doc uuid, p_clinic uuid, p_estados text[]) returns pascaldent.rips_documents
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare d pascaldent.rips_documents;
begin
  select * into d from pascaldent.rips_documents where id = p_doc and clinic_id = p_clinic for update;
  if not found then raise exception 'ese RIPS no existe' using errcode = '23503', hint = 'no_existe'; end if;
  if not (d.estado = any (p_estados)) then
    raise exception 'no se puede hacer con un RIPS %', d.estado using errcode = '23514', hint = 'transicion_invalida';
  end if;
  return d;
end $$;

create function pascaldent._rips_auditar(d pascaldent.rips_documents, p_accion text, p_extra jsonb default '{}'::jsonb) returns void
language sql security definer set search_path = pascaldent, pg_temp as $$
  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, new_data)
  values (d.clinic_id, auth.uid(), p_accion, 'rips_documents', d.id::text,
          jsonb_build_object('numero', d.numero, 'factura', d.num_factura, 'estado', d.estado) || p_extra)
$$;
revoke all on function pascaldent._rips_admin(), pascaldent._rips_extra(text, text, text), pascaldent._rips_bloquear(uuid, uuid, text[]),
  pascaldent._rips_auditar(pascaldent.rips_documents, text, jsonb) from public, anon, authenticated;

-- ───────── Atenciones que se pueden incluir ─────────
-- Las evoluciones no guardan sede, así que aquí no se filtra por sede. Con convenio: solo sus pacientes; sin convenio: todos.
create function pascaldent.rips_candidates(p_desde date, p_hasta date, p_agreement uuid default null, p_patient uuid default null)
returns table (procedure_id uuid, patient_id uuid, paciente text, documento text, fecha timestamptz, cups text, descripcion text,
               diente smallint, cantidad smallint, profesional text, uso text, convenio text)
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._rips_admin();
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 366 then
    raise exception 'el periodo no es válido' using errcode = '23514', hint = 'periodo_invalido';
  end if;
  return query
  select pr.id, pr.patient_id, (p.nombres || ' ' || p.apellidos), (p.tipo_documento || ' ' || p.numero_documento), e.created_at,
         pr.cups_codigo, pr.descripcion, pr.diente, pr.cantidad, e.profesional_nombre,
         pascaldent._rips_extra('CUPSRips', pr.cups_codigo, 'Extra_I'), a.nombre
  from pascaldent.evolution_procedures pr
  join pascaldent.clinical_evolutions e on e.id = pr.evolution_id and e.clinic_id = pr.clinic_id
  join pascaldent.patients p on p.id = pr.patient_id and p.clinic_id = pr.clinic_id
  left join pascaldent.patient_agreements pa on pa.patient_id = p.id and pa.clinic_id = p.clinic_id
  left join pascaldent.agreements a on a.id = pa.agreement_id and a.clinic_id = p.clinic_id
  where pr.clinic_id = v_clinic
    and e.created_at >= (p_desde::timestamp at time zone 'America/Bogota')
    and e.created_at < ((p_hasta + 1)::timestamp at time zone 'America/Bogota')
    and (p_agreement is null or pa.agreement_id = p_agreement)
    and (p_patient is null or pr.patient_id = p_patient)
    and not exists (select 1 from pascaldent.rips_lines l where l.procedure_id = pr.id and l.vigente)
  order by (p.nombres || ' ' || p.apellidos), pr.patient_id, e.created_at, pr.orden
  limit 1000;
end $$;

-- ───────── Crear el borrador ─────────
-- p: {branch_id, agreement_id, cobertura_plan, modalidad_pago, num_factura, fecha_factura, total_factura, total_moderador, periodo_desde, periodo_hasta}
create function pascaldent.rips_create_draft(p jsonb, p_procedures uuid[]) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._rips_admin();
  s pascaldent.clinic_rips_settings;
  a pascaldent.agreements;
  d pascaldent.rips_documents;
  v_numero bigint; v_modalidad text; v_cobertura text; v_concepto text;
  r record; v_uso text; v_tipo text; v_item uuid; v_total bigint; v_dia date; v_dx text; v_rel text[]; u int;
begin
  -- Una creación a la vez por clínica: así el mismo valor de presupuesto no se sugiere dos veces.
  perform pg_advisory_xact_lock(hashtextextended('rips:' || v_clinic::text, 0));
  select * into s from pascaldent.clinic_rips_settings where clinic_id = v_clinic;
  if s.factura_electronica is false then
    raise exception 'los RIPS sin factura electrónica todavía no están disponibles' using errcode = '23514', hint = 'sin_factura';
  end if;
  if coalesce(array_length(p_procedures, 1), 0) = 0 or array_length(p_procedures, 1) > 500 then
    raise exception 'elige entre 1 y 500 atenciones' using errcode = '23514', hint = 'sin_atenciones';
  end if;
  if not exists (select 1 from pascaldent.branches b where b.id = (p ->> 'branch_id')::uuid and b.clinic_id = v_clinic) then
    raise exception 'elige la sede' using errcode = '23514', hint = 'sede';
  end if;
  if nullif(p ->> 'agreement_id', '') is not null then
    select * into a from pascaldent.agreements where id = (p ->> 'agreement_id')::uuid and clinic_id = v_clinic;
    if not found then raise exception 'ese convenio no existe' using errcode = '23503', hint = 'no_existe'; end if;
  end if;
  v_cobertura := coalesce(nullif(p ->> 'cobertura_plan', ''), a.cobertura_plan);
  v_modalidad := coalesce(nullif(p ->> 'modalidad_pago', ''), a.modalidad_pago);
  perform pascaldent._rips_exigir_codigo('coberturaPlan', v_cobertura);
  perform pascaldent._rips_exigir_codigo('modalidadPago', v_modalidad);

  insert into pascaldent.rips_document_counters as c (clinic_id, ultimo) values (v_clinic, 1)
  on conflict (clinic_id) do update set ultimo = c.ultimo + 1 returning ultimo into v_numero;

  insert into pascaldent.rips_documents (clinic_id, numero, branch_id, agreement_id, convenio_nombre, pagador, cobertura_plan, modalidad_pago,
    num_factura, fecha_factura, total_factura, total_moderador, periodo_desde, periodo_hasta, created_by)
  values (v_clinic, v_numero, (p ->> 'branch_id')::uuid, a.id, a.nombre, case when a.id is null then 'particular' else coalesce(a.tipo_pagador, 'otro') end,
    v_cobertura, v_modalidad, btrim(p ->> 'num_factura'), (p ->> 'fecha_factura')::date, (p ->> 'total_factura')::bigint,
    coalesce((p ->> 'total_moderador')::bigint, 0), (p ->> 'periodo_desde')::date, (p ->> 'periodo_hasta')::date, auth.uid())
  returning * into d;

  select v.codigo into v_concepto from pascaldent.rips_ref_values v
  where v.table_code = 'conceptoRecaudo' and v.activo and pascaldent.f_normalizar(v.nombre) = 'no aplica' limit 1;

  for r in
    select pr.id, pr.patient_id, pr.evolution_id, pr.cups_codigo, pr.descripcion, pr.diente, pr.cantidad, e.created_at, e.professional_id,
           e.profesional_nombre, f.tipo_documento as ptd, f.numero_documento as pnd, pa.tipo_usuario_rips
    from pascaldent.evolution_procedures pr
    join pascaldent.clinical_evolutions e on e.id = pr.evolution_id and e.clinic_id = pr.clinic_id
    join pascaldent.patients pa on pa.id = pr.patient_id and pa.clinic_id = pr.clinic_id
    left join pascaldent.professionals f on f.id = e.professional_id and f.clinic_id = pr.clinic_id
    where pr.clinic_id = v_clinic and pr.id = any (p_procedures)
    order by pa.apellidos, pa.nombres, e.created_at, pr.orden
  loop
    if exists (select 1 from pascaldent.rips_lines l where l.procedure_id = r.id and l.vigente) then
      raise exception 'una de las atenciones ya está en otro RIPS' using errcode = '23505', hint = 'ya_incluida';
    end if;
    v_uso := pascaldent._rips_extra('CUPSRips', r.cups_codigo, 'Extra_I');
    if v_uso = 'AT' then
      raise exception 'el código % es de «otros servicios», que todavía no se soportan', r.cups_codigo using errcode = '23514', hint = 'otros_servicios';
    end if;
    -- Un código que no está en CUPSRips entra como procedimiento y la revisión lo rechaza.
    v_tipo := case when v_uso = 'AC' then 'consulta' else 'procedimiento' end;

    select x.cie10_codigo into v_dx from pascaldent.evolution_diagnoses x where x.evolution_id = r.evolution_id and x.clinic_id = v_clinic and x.tipo = 'principal';
    select array_agg(x.cie10_codigo order by x.orden) into v_rel from pascaldent.evolution_diagnoses x
    where x.evolution_id = r.evolution_id and x.clinic_id = v_clinic and x.tipo = 'relacionado' and x.cie10_codigo is not null;

    -- Valor sugerido: UN ítem realizado del mismo paciente, CUPS, diente, día y cantidad, y UNA sola atención que lo reclame.
    v_item := null; v_total := 0;
    v_dia := (r.created_at at time zone 'America/Bogota')::date;
    if v_modalidad = '04' and r.cups_codigo is not null
       and (select count(*) from pascaldent.evolution_procedures q join pascaldent.clinical_evolutions qe on qe.id = q.evolution_id and qe.clinic_id = q.clinic_id
            where q.clinic_id = v_clinic and q.patient_id = r.patient_id and q.cups_codigo = r.cups_codigo and q.diente is not distinct from r.diente
              and (qe.created_at at time zone 'America/Bogota')::date = v_dia) = 1 then
      select (array_agg(i.id))[1], max(i.total) into v_item, v_total from pascaldent.treatment_plan_items i
      where i.clinic_id = v_clinic and i.patient_id = r.patient_id and i.estado = 'realizado' and i.cups_codigo = r.cups_codigo
        and i.diente is not distinct from r.diente and i.cantidad = r.cantidad and (i.realizado_en at time zone 'America/Bogota')::date = v_dia
        and not exists (select 1 from pascaldent.rips_lines l where l.plan_item_id = i.id and l.vigente)
      having count(*) = 1;
      v_total := coalesce(v_total, 0);
    end if;

    insert into pascaldent.rips_document_patients (clinic_id, document_id, patient_id, tipo_usuario)
    values (v_clinic, d.id, r.patient_id, r.tipo_usuario_rips) on conflict (document_id, patient_id) do nothing;

    for u in 1 .. r.cantidad loop
      insert into pascaldent.rips_lines (clinic_id, document_id, patient_id, evolution_id, procedure_id, unidad, tipo, cups, descripcion, diente, fecha,
        professional_id, profesional_nombre, prof_tipo_doc, prof_num_doc, dx_principal, dx_rel1, dx_rel2, dx_rel3, tipo_dx, finalidad, causa,
        modalidad, grupo, servicio, via, vr_servicio, concepto_recaudo, plan_item_id)
      values (v_clinic, d.id, r.patient_id, r.evolution_id, r.id, u, v_tipo, r.cups_codigo, r.descripcion, r.diente, r.created_at,
        r.professional_id, r.profesional_nombre, r.ptd, r.pnd, v_dx, v_rel[1],
        case when v_tipo = 'consulta' then v_rel[2] end, case when v_tipo = 'consulta' then v_rel[3] end,
        case when v_tipo = 'consulta' then s.tipo_diagnostico end,
        case when v_tipo = 'consulta' then s.finalidad_consulta else s.finalidad_procedimiento end,
        case when v_tipo = 'consulta' then s.causa_motivo end,
        s.modalidad_atencion, s.grupo_servicios, s.cod_servicio,
        case when v_tipo = 'procedimiento' then s.via_ingreso end,
        v_total / r.cantidad + case when u <= v_total % r.cantidad then 1 else 0 end, v_concepto, v_item);
    end loop;
  end loop;

  if (select count(distinct l.procedure_id) from pascaldent.rips_lines l where l.document_id = d.id)
     <> (select count(distinct x) from unnest(p_procedures) x) then
    raise exception 'una de las atenciones no existe' using errcode = '23503', hint = 'no_existe';
  end if;
  perform pascaldent._rips_auditar(d, 'rips.doc.crear', jsonb_build_object('atenciones', array_length(p_procedures, 1)));
  return d.id;
end $$;

-- ───────── Edición del borrador ─────────
create function pascaldent.rips_save_header(p_doc uuid, p jsonb) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._rips_admin();
  d pascaldent.rips_documents;
begin
  d := pascaldent._rips_bloquear(p_doc, v_clinic, array['borrador']);
  if not exists (select 1 from pascaldent.branches b where b.id = (p ->> 'branch_id')::uuid and b.clinic_id = v_clinic) then
    raise exception 'elige la sede' using errcode = '23514', hint = 'sede';
  end if;
  if nullif(p ->> 'cobertura_plan', '') is distinct from d.cobertura_plan then perform pascaldent._rips_exigir_codigo('coberturaPlan', nullif(p ->> 'cobertura_plan', '')); end if;
  if nullif(p ->> 'modalidad_pago', '') is distinct from d.modalidad_pago then perform pascaldent._rips_exigir_codigo('modalidadPago', nullif(p ->> 'modalidad_pago', '')); end if;
  update pascaldent.rips_documents set
    branch_id = (p ->> 'branch_id')::uuid, cobertura_plan = nullif(p ->> 'cobertura_plan', ''), modalidad_pago = nullif(p ->> 'modalidad_pago', ''),
    num_factura = btrim(p ->> 'num_factura'), fecha_factura = (p ->> 'fecha_factura')::date, total_factura = (p ->> 'total_factura')::bigint,
    total_moderador = coalesce((p ->> 'total_moderador')::bigint, 0), periodo_desde = (p ->> 'periodo_desde')::date,
    periodo_hasta = (p ->> 'periodo_hasta')::date, revision = revision + 1
  where id = p_doc returning * into d;
  perform pascaldent._rips_auditar(d, 'rips.doc.encabezado');
end $$;

-- Solo cambia las claves que llegan. Vacío = null (o 0 en los valores).
create function pascaldent.rips_update_line(p_line uuid, p jsonb) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._rips_admin();
  d pascaldent.rips_documents;
  l pascaldent.rips_lines;
  n pascaldent.rips_lines;
  k text; v jsonb := '{}'::jsonb; t text;
begin
  select * into l from pascaldent.rips_lines where id = p_line and clinic_id = v_clinic;
  if not found then raise exception 'esa línea no existe' using errcode = '23503', hint = 'no_existe'; end if;
  d := pascaldent._rips_bloquear(l.document_id, v_clinic, array['borrador']);
  for k in select jsonb_object_keys(p) loop
    if k not in ('dx_principal', 'dx_rel1', 'dx_rel2', 'dx_rel3', 'tipo_dx', 'finalidad', 'causa', 'modalidad', 'grupo', 'servicio', 'via',
                 'autorizacion', 'vr_servicio', 'concepto_recaudo', 'valor_moderador', 'num_fev_moderador', 'prof_tipo_doc', 'prof_num_doc') then
      raise exception 'el campo % no se edita', k using errcode = '23514', hint = 'campo_no_editable';
    end if;
    t := nullif(btrim(p ->> k), '');
    if k like 'dx\_%' or k = 'prof_num_doc' then t := upper(replace(t, '.', '')); end if;
    if k in ('vr_servicio', 'valor_moderador') then v := v || jsonb_build_object(k, coalesce(t::bigint, 0));
    else v := v || jsonb_build_object(k, t); end if;
  end loop;
  n := jsonb_populate_record(l, v);
  update pascaldent.rips_lines set
    dx_principal = n.dx_principal, dx_rel1 = n.dx_rel1, dx_rel2 = n.dx_rel2, dx_rel3 = n.dx_rel3, tipo_dx = n.tipo_dx, finalidad = n.finalidad,
    causa = n.causa, modalidad = n.modalidad, grupo = n.grupo, servicio = n.servicio, via = n.via, autorizacion = n.autorizacion,
    vr_servicio = n.vr_servicio, concepto_recaudo = n.concepto_recaudo, valor_moderador = n.valor_moderador,
    num_fev_moderador = n.num_fev_moderador, prof_tipo_doc = n.prof_tipo_doc, prof_num_doc = n.prof_num_doc
  where id = p_line;
  update pascaldent.rips_documents set revision = revision + 1 where id = d.id returning * into d;
  perform pascaldent._rips_auditar(d, 'rips.doc.linea.editar', jsonb_build_object('linea', p_line, 'campos', (select jsonb_agg(x) from jsonb_object_keys(p) x)));
end $$;

create function pascaldent.rips_remove_line(p_line uuid) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._rips_admin();
  d pascaldent.rips_documents;
  l pascaldent.rips_lines;
begin
  select * into l from pascaldent.rips_lines where id = p_line and clinic_id = v_clinic;
  if not found then raise exception 'esa línea no existe' using errcode = '23503', hint = 'no_existe'; end if;
  d := pascaldent._rips_bloquear(l.document_id, v_clinic, array['borrador']);
  delete from pascaldent.rips_lines where id = p_line;
  delete from pascaldent.rips_document_patients x where x.document_id = d.id and x.patient_id = l.patient_id
    and not exists (select 1 from pascaldent.rips_lines y where y.document_id = d.id and y.patient_id = l.patient_id);
  update pascaldent.rips_documents set revision = revision + 1 where id = d.id returning * into d;
  perform pascaldent._rips_auditar(d, 'rips.doc.linea.quitar', jsonb_build_object('procedimiento', l.procedure_id, 'unidad', l.unidad));
end $$;

create function pascaldent.rips_set_patient(p_doc uuid, p_patient uuid, p jsonb) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._rips_admin();
  d pascaldent.rips_documents;
begin
  d := pascaldent._rips_bloquear(p_doc, v_clinic, array['borrador']);
  perform pascaldent._rips_exigir_codigo('RIPSTipoUsuarioVersion2', nullif(p ->> 'tipo_usuario', ''));
  update pascaldent.rips_document_patients set incapacidad = coalesce((p ->> 'incapacidad')::boolean, false),
    tipo_usuario = nullif(p ->> 'tipo_usuario', ''), registro_siras = nullif(btrim(p ->> 'registro_siras'), '')
  where document_id = p_doc and patient_id = p_patient;
  if not found then raise exception 'ese paciente no está en el RIPS' using errcode = '23503', hint = 'no_existe'; end if;
  update pascaldent.rips_documents set revision = revision + 1 where id = p_doc returning * into d;
  perform pascaldent._rips_auditar(d, 'rips.doc.paciente', jsonb_build_object('patient_id', p_patient));
end $$;

-- ───────── Transiciones ─────────
-- La revisión campo por campo la hace el servidor de la aplicación antes de llamar aquí; la base congela lo generado.
create function pascaldent.rips_mark_generated(p_doc uuid, p_json text, p_revision int) returns text
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._rips_admin();
  d pascaldent.rips_documents;
  s pascaldent.clinic_rips_settings;
begin
  d := pascaldent._rips_bloquear(p_doc, v_clinic, array['borrador']);
  if d.revision is distinct from p_revision then
    raise exception 'el RIPS cambió mientras se revisaba' using errcode = '23514', hint = 'revision_cambiada';
  end if;
  if p_json is null or (p_json::jsonb ->> 'numFactura') is distinct from d.num_factura
     or not exists (select 1 from pascaldent.rips_lines l where l.document_id = d.id) then
    raise exception 'el archivo no corresponde a este RIPS' using errcode = '23514', hint = 'json_invalido';
  end if;
  -- Se deja copiado en las líneas lo que se usó de la configuración y de las fichas.
  select * into s from pascaldent.clinic_rips_settings where clinic_id = v_clinic;
  update pascaldent.rips_lines l set
    tipo_dx = case when l.tipo = 'consulta' then coalesce(l.tipo_dx, s.tipo_diagnostico) end,
    finalidad = coalesce(l.finalidad, case when l.tipo = 'consulta' then s.finalidad_consulta else s.finalidad_procedimiento end),
    causa = case when l.tipo = 'consulta' then coalesce(l.causa, s.causa_motivo) end,
    via = case when l.tipo = 'procedimiento' then coalesce(l.via, s.via_ingreso) end,
    modalidad = coalesce(l.modalidad, s.modalidad_atencion), grupo = coalesce(l.grupo, s.grupo_servicios), servicio = coalesce(l.servicio, s.cod_servicio),
    prof_tipo_doc = case when l.prof_num_doc is null then (select f.tipo_documento from pascaldent.professionals f where f.id = l.professional_id and f.clinic_id = v_clinic) else l.prof_tipo_doc end,
    prof_num_doc = coalesce(l.prof_num_doc, (select f.numero_documento from pascaldent.professionals f where f.id = l.professional_id and f.clinic_id = v_clinic))
  where l.document_id = d.id;
  update pascaldent.rips_document_patients x set tipo_usuario = coalesce(x.tipo_usuario, (select p.tipo_usuario_rips from pascaldent.patients p where p.id = x.patient_id))
  where x.document_id = d.id;
  update pascaldent.rips_documents set estado = 'generado', json_texto = p_json, sha256 = encode(sha256(convert_to(p_json, 'UTF8')), 'hex'),
    generado_en = now(), respuesta = null
  where id = p_doc returning * into d;
  perform pascaldent._rips_auditar(d, 'rips.doc.generar', jsonb_build_object('sha256', d.sha256));
  return d.sha256;
end $$;

create function pascaldent.rips_back_to_draft(p_doc uuid) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._rips_admin();
  d pascaldent.rips_documents;
  v_sha text;
begin
  d := pascaldent._rips_bloquear(p_doc, v_clinic, array['generado', 'rechazado']);
  v_sha := d.sha256;
  update pascaldent.rips_documents set estado = 'borrador', json_texto = null, sha256 = null, generado_en = null, revision = revision + 1
  where id = p_doc returning * into d;
  perform pascaldent._rips_auditar(d, 'rips.doc.borrador', jsonb_build_object('sha256_anterior', v_sha));
end $$;

-- Con CUV queda aprobado; sin CUV queda rechazado y se guarda lo que respondió el Ministerio.
create function pascaldent.rips_register_result(p_doc uuid, p_cuv text, p_respuesta text default null) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._rips_admin();
  d pascaldent.rips_documents;
  v_cuv text := nullif(btrim(p_cuv), '');
  v_resp text := nullif(btrim(p_respuesta), '');
begin
  d := pascaldent._rips_bloquear(p_doc, v_clinic, array['generado']);
  if v_cuv is not null and (char_length(v_cuv) not between 20 and 200 or v_cuv ~ '\s') then
    raise exception 'el CUV no es válido' using errcode = '23514', hint = 'cuv_invalido';
  end if;
  if v_cuv is null and v_resp is null then
    raise exception 'pega el CUV o lo que respondió el Ministerio' using errcode = '23514', hint = 'sin_respuesta';
  end if;
  update pascaldent.rips_documents set estado = case when v_cuv is null then 'rechazado' else 'aprobado' end,
    cuv = v_cuv, cuv_en = case when v_cuv is not null then now() end, respuesta = v_resp
  where id = p_doc returning * into d;
  perform pascaldent._rips_auditar(d, case when v_cuv is null then 'rips.doc.rechazar' else 'rips.doc.aprobar' end, jsonb_build_object('cuv', v_cuv));
end $$;

create function pascaldent.rips_radicar(p_doc uuid) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._rips_admin();
  d pascaldent.rips_documents;
begin
  d := pascaldent._rips_bloquear(p_doc, v_clinic, array['aprobado']);
  if d.radicado_en is not null then raise exception 'ya estaba marcado como radicado' using errcode = '23514', hint = 'ya_radicado'; end if;
  update pascaldent.rips_documents set radicado_en = now() where id = p_doc returning * into d;
  perform pascaldent._rips_auditar(d, 'rips.doc.radicar');
end $$;

create function pascaldent.rips_annul(p_doc uuid, p_motivo text) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._rips_admin();
  d pascaldent.rips_documents;
  v_antes text;
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  d := pascaldent._rips_bloquear(p_doc, v_clinic, array['borrador', 'generado', 'rechazado', 'aprobado']);
  if char_length(v_motivo) not between 5 and 1000 then raise exception 'anular exige un motivo' using errcode = '23514', hint = 'motivo_requerido'; end if;
  v_antes := d.estado;
  update pascaldent.rips_documents set estado = 'anulado', anulado_motivo = v_motivo, anulado_en = now() where id = p_doc returning * into d;
  update pascaldent.rips_lines set vigente = false where document_id = p_doc;
  perform pascaldent._rips_auditar(d, 'rips.doc.anular', jsonb_build_object('estado_anterior', v_antes, 'motivo', v_motivo, 'cuv', d.cuv));
end $$;

do $$
declare f text;
begin
  foreach f in array array['rips_candidates(date, date, uuid, uuid)', 'rips_create_draft(jsonb, uuid[])', 'rips_save_header(uuid, jsonb)',
      'rips_update_line(uuid, jsonb)', 'rips_remove_line(uuid)', 'rips_set_patient(uuid, uuid, jsonb)', 'rips_mark_generated(uuid, text, int)',
      'rips_back_to_draft(uuid)', 'rips_register_result(uuid, text, text)', 'rips_radicar(uuid)', 'rips_annul(uuid, text)'] loop
    execute format('revoke all on function pascaldent.%s from public, anon', f);
    execute format('grant execute on function pascaldent.%s to authenticated', f);
  end loop;
end $$;

commit;
