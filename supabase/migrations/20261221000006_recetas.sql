begin;

-- Formulación (recetas) (F2-2). Inmutable como la historia: una receta no se edita; se crea otra, o se ANULA con motivo
-- (prescription_voids, otra fila de solo inserción). Leen owner, admin, profesional y asistente; escriben owner, admin y
-- profesional. Exige la feature «recetas» (depende de historia_clinica). Cada receta lleva un consecutivo por clínica.

create table pascaldent.prescriptions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  record_id uuid not null,
  evolution_id uuid,
  consecutivo int not null,
  diagnostico text check (char_length(diagnostico) <= 500),
  indicaciones_generales text check (char_length(indicaciones_generales) <= 2000),
  professional_id uuid,
  profesional_nombre text,
  profesional_registro text,
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint prescriptions_record_fk foreign key (record_id, patient_id, clinic_id) references pascaldent.clinical_records (id, patient_id, clinic_id),
  constraint prescriptions_evolution_fk foreign key (evolution_id, patient_id, clinic_id) references pascaldent.clinical_evolutions (id, patient_id, clinic_id),
  constraint prescriptions_professional_fk foreign key (professional_id, clinic_id) references pascaldent.professionals (id, clinic_id),
  constraint prescriptions_consecutivo unique (clinic_id, consecutivo),
  constraint prescriptions_llave unique (id, patient_id, clinic_id),
  constraint prescriptions_llave2 unique (id, clinic_id)
);
create index prescriptions_patient_idx on pascaldent.prescriptions (clinic_id, patient_id, consecutivo desc);

create table pascaldent.prescription_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  prescription_id uuid not null,
  orden smallint not null default 0,
  medicamento text not null check (char_length(btrim(medicamento)) between 1 and 200),
  presentacion text check (char_length(presentacion) <= 200),
  dosis text check (char_length(dosis) <= 200),
  frecuencia text check (char_length(frecuencia) <= 200),
  via text check (char_length(via) <= 100),
  duracion text check (char_length(duracion) <= 200),
  cantidad text check (char_length(cantidad) <= 100),
  indicaciones text check (char_length(indicaciones) <= 1000),
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint rxitems_rx_fk foreign key (prescription_id, patient_id, clinic_id) references pascaldent.prescriptions (id, patient_id, clinic_id)
);
create index rxitems_rx_idx on pascaldent.prescription_items (clinic_id, prescription_id, orden);

create table pascaldent.prescription_voids (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  prescription_id uuid not null,
  motivo text not null check (char_length(btrim(motivo)) between 5 and 1000),
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint rxvoids_rx_fk foreign key (prescription_id, patient_id, clinic_id) references pascaldent.prescriptions (id, patient_id, clinic_id),
  constraint rxvoids_una unique (prescription_id)
);

create function pascaldent.prescriptions_before_insert() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare pr pascaldent.professionals; v_nombre text;
begin
  new.created_by := auth.uid();
  new.created_at := now();
  perform pg_advisory_xact_lock(hashtextextended('rx:' || new.clinic_id::text, 0));
  select coalesce(max(consecutivo), 0) + 1 into new.consecutivo from pascaldent.prescriptions where clinic_id = new.clinic_id;
  select * into pr from pascaldent.professionals where clinic_id = new.clinic_id and profile_id = auth.uid() and activo;
  select full_name into v_nombre from pascaldent.profiles where user_id = auth.uid();
  new.professional_id := pr.id;
  new.profesional_nombre := coalesce(pr.nombre, v_nombre, 'Usuario');
  new.profesional_registro := pr.registro_profesional;
  return new;
end $$;
create trigger prescriptions_before_insert before insert on pascaldent.prescriptions
  for each row execute function pascaldent.prescriptions_before_insert();

create function pascaldent.rx_child_before_insert() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin
  new.created_by := auth.uid();
  new.created_at := now();
  return new;
end $$;
create trigger rxitems_before_insert before insert on pascaldent.prescription_items for each row execute function pascaldent.rx_child_before_insert();
create trigger rxvoids_before_insert before insert on pascaldent.prescription_voids for each row execute function pascaldent.rx_child_before_insert();
revoke all on function pascaldent.prescriptions_before_insert() from public, anon, authenticated;
revoke all on function pascaldent.rx_child_before_insert() from public, anon, authenticated;

-- Notas aclaratorias también sobre recetas.
alter table pascaldent.clinical_addenda drop constraint clinical_addenda_target_table_check;
alter table pascaldent.clinical_addenda add constraint clinical_addenda_target_table_check
  check (target_table in ('clinical_records', 'anamnesis_versions', 'odontogram_entries', 'clinical_addenda', 'clinical_evolutions', 'prescriptions'));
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
    when 'prescriptions' then exists (select 1 from pascaldent.prescriptions x where x.id = new.target_id and x.clinic_id = new.clinic_id and x.record_id = new.record_id)
    else false end;
  if not ok then raise exception 'el registro al que se refiere la nota no existe en esta historia' using errcode = '23503'; end if;
  return new;
end $$;

do $$
declare t text; v_accion text;
begin
  foreach t in array array['prescriptions', 'prescription_items', 'prescription_voids'] loop
    v_accion := case t when 'prescriptions' then 'historia.receta' when 'prescription_items' then 'historia.receta_item' else 'historia.receta_anular' end;
    execute format('create trigger %I before update or delete on pascaldent.%I for each row execute function pascaldent.historia_inmutable()', t || '_no_update_delete', t);
    execute format('create trigger %I before truncate on pascaldent.%I for each statement execute function pascaldent.historia_inmutable()', t || '_no_truncate', t);
    execute format('create trigger %I after insert on pascaldent.%I for each row execute function pascaldent.historia_audit(%L)', t || '_audit', t, v_accion);
    execute format('alter table pascaldent.%I enable row level security', t);
    execute format('alter table pascaldent.%I force row level security', t);
    execute format('revoke all on pascaldent.%I from anon, authenticated', t);
    execute format('grant select, insert on pascaldent.%I to authenticated', t);
    execute format('create policy %I on pascaldent.%I for select to authenticated using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_read_history()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), %L)))', t || '_select', t, 'recetas');
    execute format('create policy %I on pascaldent.%I for insert to authenticated with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_write_history()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), %L)))', t || '_insert', t, 'recetas');
  end loop;
end $$;

-- Crea la receta con sus ítems en una sola transacción (invoker: la RLS exige rol de escritura y feature).
-- p_datos: {evolution_id?, diagnostico?, indicaciones_generales?, items: [{medicamento, presentacion, dosis, frecuencia, via, duracion, cantidad, indicaciones}]}
create function pascaldent.create_prescription(p_patient uuid, p_datos jsonb) returns uuid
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
  if jsonb_array_length(coalesce(p_datos -> 'items', '[]'::jsonb)) = 0 then
    raise exception 'la receta necesita al menos un medicamento' using errcode = '23514', hint = 'sin_items';
  end if;
  insert into pascaldent.prescriptions (clinic_id, patient_id, record_id, evolution_id, consecutivo, diagnostico, indicaciones_generales)
  values (v_clinic, p_patient, v_rec, nullif(p_datos ->> 'evolution_id', '')::uuid, 0,
          nullif(btrim(p_datos ->> 'diagnostico'), ''), nullif(btrim(p_datos ->> 'indicaciones_generales'), ''))
  returning id into v_id;
  for x in select * from jsonb_array_elements(p_datos -> 'items') loop
    i := i + 1;
    insert into pascaldent.prescription_items (clinic_id, patient_id, prescription_id, orden, medicamento, presentacion, dosis, frecuencia, via, duracion, cantidad, indicaciones)
    values (v_clinic, p_patient, v_id, i, btrim(x ->> 'medicamento'), nullif(btrim(x ->> 'presentacion'), ''), nullif(btrim(x ->> 'dosis'), ''),
            nullif(btrim(x ->> 'frecuencia'), ''), nullif(btrim(x ->> 'via'), ''), nullif(btrim(x ->> 'duracion'), ''),
            nullif(btrim(x ->> 'cantidad'), ''), nullif(btrim(x ->> 'indicaciones'), ''));
  end loop;
  return v_id;
end $$;
revoke all on function pascaldent.create_prescription(uuid, jsonb) from public, anon;
grant execute on function pascaldent.create_prescription(uuid, jsonb) to authenticated;

commit;
