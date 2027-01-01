-- PascalDent · migración 36: primera entrega de correcciones.
--   1. Repetir un guardado (se cayó el internet, doble envío) no duplica evoluciones, recetas ni presupuestos.
--   2. Un menor de edad no firma solo un consentimiento sin que quede escrito el motivo.
--   3. El permiso se comprueba una vez por consulta y no una vez por fila. No cambia quién ve ni quién hace qué.
begin;
set local lock_timeout = '10s';

-- ───────── 1. Envíos únicos ─────────
-- La app manda una llave por formulario (p_datos ->> 'llave'). La misma llave con el mismo contenido devuelve lo ya guardado.
create table pascaldent.envios_unicos (
  clinic_id uuid not null references pascaldent.clinics(id),
  user_id uuid not null,
  llave text not null check (char_length(llave) between 8 and 80),
  tipo text not null check (tipo in ('evolucion', 'receta', 'presupuesto')),
  patient_id uuid not null,
  huella text not null,
  resultado_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (clinic_id, user_id, llave)
);
alter table pascaldent.envios_unicos enable row level security;
alter table pascaldent.envios_unicos force row level security;
revoke all on pascaldent.envios_unicos from public, anon, authenticated;
create trigger aa_solo_consulta before insert or update or delete on pascaldent.envios_unicos
  for each statement execute function pascaldent.solo_consulta_guard();

-- Devuelve p_id si el envío es nuevo (o no trae llave), o el identificador de lo que ya se guardó.
-- Dos envíos a la vez: el segundo espera al primero. Si el primero falla, su llave se deshace con él.
create function pascaldent._envio_unico(p_tipo text, p_patient uuid, p_datos jsonb, p_id uuid) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent.current_clinic_id(); v_llave text := p_datos ->> 'llave'; v_huella text := md5((p_datos - 'llave')::text); e pascaldent.envios_unicos;
begin
  if v_llave is null then return p_id; end if;
  if v_clinic is null or auth.uid() is null then raise exception 'sin clínica' using errcode = '42501'; end if;
  insert into pascaldent.envios_unicos (clinic_id, user_id, llave, tipo, patient_id, huella, resultado_id)
  values (v_clinic, auth.uid(), v_llave, p_tipo, p_patient, v_huella, p_id) on conflict do nothing;
  if found then return p_id; end if;
  select * into e from pascaldent.envios_unicos where clinic_id = v_clinic and user_id = auth.uid() and llave = v_llave;
  -- Ya se guardó, pero lo que llega ahora es distinto: se avisa en vez de perder el cambio en silencio.
  if e.tipo <> p_tipo or e.patient_id <> p_patient or e.huella <> v_huella then
    raise exception 'ese envío ya se guardó con otro contenido' using errcode = '23514', hint = 'envio_distinto';
  end if;
  return e.resultado_id;
end $$;
revoke all on function pascaldent._envio_unico(text, uuid, jsonb, uuid) from public, anon;
grant execute on function pascaldent._envio_unico(text, uuid, jsonb, uuid) to authenticated;

create or replace function pascaldent.create_clinical_evolution(p_patient uuid, p_datos jsonb) returns uuid
language plpgsql security invoker set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent.current_clinic_id();
  v_rec uuid;
  v_nuevo uuid := gen_random_uuid();
  v_id uuid;
  x jsonb;
  i int := 0;
begin
  if v_clinic is null then raise exception 'sin clínica' using errcode = '42501'; end if;
  v_id := pascaldent._envio_unico('evolucion', p_patient, p_datos, v_nuevo);
  if v_id <> v_nuevo then return v_id; end if;
  v_rec := pascaldent.open_clinical_record(p_patient);
  if v_rec is null then raise exception 'no se pudo abrir la historia' using errcode = '23503'; end if;
  if not exists (select 1 from jsonb_array_elements(coalesce(p_datos -> 'diagnosticos', '[]'::jsonb)) d where d ->> 'tipo' = 'principal') then
    raise exception 'la evolución necesita un diagnóstico principal' using errcode = '23514', hint = 'dx_principal';
  end if;
  insert into pascaldent.clinical_evolutions (id, clinic_id, patient_id, record_id, formato, subjetivo, objetivo, analisis, plan_manejo, nota_libre)
  values (v_id, v_clinic, p_patient, v_rec, coalesce(p_datos ->> 'formato', 'soap'),
          nullif(btrim(p_datos ->> 'subjetivo'), ''), nullif(btrim(p_datos ->> 'objetivo'), ''), nullif(btrim(p_datos ->> 'analisis'), ''),
          nullif(btrim(p_datos ->> 'plan_manejo'), ''), nullif(btrim(p_datos ->> 'nota_libre'), ''));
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

create or replace function pascaldent.create_prescription(p_patient uuid, p_datos jsonb) returns uuid
language plpgsql security invoker set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent.current_clinic_id();
  v_rec uuid;
  v_nuevo uuid := gen_random_uuid();
  v_id uuid;
  x jsonb;
  i int := 0;
begin
  if v_clinic is null then raise exception 'sin clínica' using errcode = '42501'; end if;
  v_id := pascaldent._envio_unico('receta', p_patient, p_datos, v_nuevo);
  if v_id <> v_nuevo then return v_id; end if;
  v_rec := pascaldent.open_clinical_record(p_patient);
  if v_rec is null then raise exception 'no se pudo abrir la historia' using errcode = '23503'; end if;
  if jsonb_array_length(coalesce(p_datos -> 'items', '[]'::jsonb)) = 0 then
    raise exception 'la receta necesita al menos un medicamento' using errcode = '23514', hint = 'sin_items';
  end if;
  insert into pascaldent.prescriptions (id, clinic_id, patient_id, record_id, evolution_id, consecutivo, diagnostico, indicaciones_generales)
  values (v_id, v_clinic, p_patient, v_rec, nullif(p_datos ->> 'evolution_id', '')::uuid, 0,
          nullif(btrim(p_datos ->> 'diagnostico'), ''), nullif(btrim(p_datos ->> 'indicaciones_generales'), ''));
  for x in select * from jsonb_array_elements(p_datos -> 'items') loop
    i := i + 1;
    insert into pascaldent.prescription_items (clinic_id, patient_id, prescription_id, orden, medicamento, presentacion, dosis, frecuencia, via, duracion, cantidad, indicaciones)
    values (v_clinic, p_patient, v_id, i, btrim(x ->> 'medicamento'), nullif(btrim(x ->> 'presentacion'), ''), nullif(btrim(x ->> 'dosis'), ''),
            nullif(btrim(x ->> 'frecuencia'), ''), nullif(btrim(x ->> 'via'), ''), nullif(btrim(x ->> 'duracion'), ''),
            nullif(btrim(x ->> 'cantidad'), ''), nullif(btrim(x ->> 'indicaciones'), ''));
  end loop;
  return v_id;
end $$;

create or replace function pascaldent.create_treatment_plan(p_patient uuid, p_datos jsonb) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._presup_actor('escribir');
  v_num bigint; v_nuevo uuid := gen_random_uuid(); v_id uuid; v_prof uuid; v_prof_nombre text; ag pascaldent.agreements; v_ag uuid;
  v_vig date;
begin
  if not exists (select 1 from pascaldent.patients where id = p_patient and clinic_id = v_clinic) then raise exception 'el paciente no existe' using errcode = '23503'; end if;
  v_id := pascaldent._envio_unico('presupuesto', p_patient, p_datos, v_nuevo);
  if v_id <> v_nuevo then return v_id; end if;
  v_prof := nullif(p_datos ->> 'professional_id', '')::uuid;
  if v_prof is null then select id into v_prof from pascaldent.professionals where clinic_id = v_clinic and profile_id = auth.uid() and activo; end if;
  if v_prof is not null then
    select nombre into v_prof_nombre from pascaldent.professionals where id = v_prof and clinic_id = v_clinic and activo;
    if not found then raise exception 'el profesional no existe o está inactivo' using errcode = '23503'; end if;
  end if;
  v_ag := nullif(p_datos ->> 'agreement_id', '')::uuid;
  if v_ag is not null then
    if not pascaldent.feature_enabled(v_clinic, auth.uid(), 'convenios') then raise exception 'los convenios no están disponibles para tu usuario' using errcode = '42501', hint = 'sin_convenios'; end if;
    select * into ag from pascaldent.agreements where id = v_ag and clinic_id = v_clinic;
    if not found then raise exception 'el convenio no existe' using errcode = '23503'; end if;
    if not ag.activo or (ag.vigencia_desde is not null and ag.vigencia_desde > pascaldent.hoy_co()) or (ag.vigencia_hasta is not null and ag.vigencia_hasta < pascaldent.hoy_co()) then
      raise exception 'el convenio no está vigente' using errcode = '23514', hint = 'convenio_no_vigente';
    end if;
  end if;
  v_vig := coalesce(nullif(p_datos ->> 'vigencia_hasta', '')::date, pascaldent.hoy_co() + 30);
  if v_vig < pascaldent.hoy_co() then raise exception 'la vigencia no puede estar en el pasado' using errcode = '23514', hint = 'vigencia_vencida'; end if;
  insert into pascaldent.treatment_plan_counters (clinic_id, ultimo) values (v_clinic, 1)
  on conflict (clinic_id) do update set ultimo = pascaldent.treatment_plan_counters.ultimo + 1 returning ultimo into v_num;
  insert into pascaldent.treatment_plans (id, clinic_id, patient_id, numero, professional_id, profesional_nombre, agreement_id, convenio_nombre, convenio_descuento_pct, vigencia_hasta, notas)
  values (v_id, v_clinic, p_patient, v_num, v_prof, v_prof_nombre, v_ag, ag.nombre, ag.descuento_pct, v_vig, nullif(btrim(p_datos ->> 'notas'), ''));
  perform pascaldent._plan_add_items(v_id, p_datos -> 'items');
  return v_id;
end $$;

-- ───────── 2. Consentimiento de menores de edad ─────────
alter table pascaldent.patient_consents add column firmante_motivo_menor text check (char_length(btrim(firmante_motivo_menor)) between 5 and 300);
alter table pascaldent.consent_signature_requests add column firmante_motivo_menor text check (char_length(btrim(firmante_motivo_menor)) between 5 and 300);

-- Por la fecha de nacimiento; si falta, por el tipo de documento. Misma regla que la app (src/lib/pacientes/validacion.ts → esMenor).
create function pascaldent._consentimiento_menor() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  if new.firmante_tipo = 'paciente' and new.firmante_motivo_menor is null and exists (
    select 1 from pascaldent.patients p where p.id = new.patient_id and p.clinic_id = new.clinic_id
      and case when p.fecha_nacimiento is not null then p.fecha_nacimiento > pascaldent.hoy_co() - interval '18 years' else p.tipo_documento in ('TI', 'RC', 'MS') end) then
    raise exception 'el paciente es menor de edad: firma su representante o se escribe el motivo' using errcode = '23514', hint = 'menor_sin_motivo';
  end if;
  return new;
end $$;
revoke all on function pascaldent._consentimiento_menor() from public, anon, authenticated;
create trigger consents_menor before insert on pascaldent.patient_consents for each row execute function pascaldent._consentimiento_menor();
create trigger consent_requests_menor before insert on pascaldent.consent_signature_requests for each row execute function pascaldent._consentimiento_menor();

-- ───────── 3. Permiso una vez por consulta ─────────
-- Cada regla ya exige clinic_id = clínica de la sesión. Preguntar por esa clínica, y no por la de cada fila, da lo mismo y se calcula una sola vez.
do $$
declare r record; v_u text; v_c text; n int := 0;
  k constant text := 'pascaldent\.(feature_enabled|cobro_feature_ver)\(([a-z_]+\.)?clinic_id';
  una constant text := 'pascaldent.\1(( SELECT pascaldent.current_clinic_id())';
  atada constant text := '(clinic_id = ( SELECT pascaldent.current_clinic_id()';
begin
  perform set_config('search_path', 'pg_catalog', true);
  for r in select p.polname, c.relname, pg_get_expr(p.polqual, p.polrelid) as u, pg_get_expr(p.polwithcheck, p.polrelid) as c
    from pg_policy p join pg_class c on c.oid = p.polrelid where c.relnamespace = 'pascaldent'::regnamespace order by 2, 1 loop
    if coalesce(r.u, '') !~ k and coalesce(r.c, '') !~ k then continue; end if;
    if (r.u ~ k and strpos(r.u, atada) = 0) or (r.c ~ k and strpos(r.c, atada) = 0) then
      raise exception 'la regla % de % no está atada a la clínica de la sesión', r.polname, r.relname;
    end if;
    v_u := regexp_replace(r.u, k, una, 'g'); v_c := regexp_replace(r.c, k, una, 'g');
    execute format('alter policy %I on pascaldent.%I', r.polname, r.relname) || coalesce(' using (' || v_u || ')', '') || coalesce(' with check (' || v_c || ')', '');
    n := n + 1;
  end loop;
  raise notice 'reglas ajustadas: %', n;
end $$;

-- La API vuelve a leer las columnas nuevas.
notify pgrst, 'reload schema';

commit;
