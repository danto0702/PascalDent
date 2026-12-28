-- PascalDent · migración 34: radiografías, fotos y documentos en la historia clínica.
--   * Misma regla que el resto de la historia: solo se agrega. Una imagen no se edita ni se borra; si se subió por error se
--     ANULA con su motivo (clinical_image_voids) y queda a la vista como anulada. Se corrige con una nota aclaratoria.
--   * Leen quienes leen la historia; suben y anulan quienes la escriben. Feature propia: «imagenes».
--   * El archivo se sube primero, directo del teléfono al almacenamiento privado, y después se registra. La base comprueba que
--     exista, que lo haya subido la misma persona y que esté en la carpeta de ese paciente.
begin;

insert into pascaldent.features (code, module, name, description, depends_on) values
  ('imagenes', 'clinica', 'Radiografías y fotos', 'Radiografías, fotos y documentos dentro de la historia', '{historia_clinica}');
insert into pascaldent.plan_features (plan_id, feature_code) select id, 'imagenes' from pascaldent.plans;
insert into pascaldent.ui_mode_features (mode_code, feature_code) select code, 'imagenes' from pascaldent.ui_modes;
insert into pascaldent.role_features (role_id, clinic_id, feature_code, enabled)
select id, null, 'imagenes', false from pascaldent.roles where clinic_id is null and code in ('recepcion', 'caja');

create table pascaldent.clinical_images (
  id uuid primary key,                                          -- lo pone quien sube: es también el nombre del archivo, y evita duplicar al reintentar
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  record_id uuid not null,
  tipo text not null check (tipo in ('periapical', 'aleta', 'panoramica', 'cefalica', 'tomografia', 'foto_intraoral', 'foto_rostro', 'documento', 'otra')),
  fecha date not null check (fecha >= '1950-01-01'),            -- cuándo se tomó
  diente smallint check (diente is null or (diente / 10 between 1 and 4 and diente % 10 between 1 and 8) or (diente / 10 between 5 and 8 and diente % 10 between 1 and 5)),
  descripcion text check (char_length(btrim(descripcion)) between 1 and 500),
  extension text not null check (extension in ('jpg', 'png', 'pdf')),
  path text not null generated always as (clinic_id::text || '/' || patient_id::text || '/' || id::text || '.' || extension) stored,
  bytes bigint not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint clinical_images_record_fk foreign key (record_id, patient_id, clinic_id) references pascaldent.clinical_records (id, patient_id, clinic_id),
  constraint clinical_images_llave unique (id, patient_id, clinic_id)
);
create index clinical_images_patient_idx on pascaldent.clinical_images (clinic_id, patient_id, fecha desc, created_at desc);

create table pascaldent.clinical_image_voids (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  image_id uuid not null,
  motivo text not null check (char_length(btrim(motivo)) between 5 and 1000),
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint clinical_image_voids_fk foreign key (image_id, patient_id, clinic_id) references pascaldent.clinical_images (id, patient_id, clinic_id),
  constraint clinical_image_voids_una unique (image_id)
);

create function pascaldent.clinical_images_before_insert() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_tam bigint;
begin
  new.created_by := auth.uid();
  new.created_at := now();
  if new.fecha > pascaldent.hoy_co() then
    raise exception 'la fecha de la imagen no puede ser futura' using errcode = '23514', hint = 'fecha_futura';
  end if;
  select coalesce((o.metadata ->> 'size')::bigint, 0) into v_tam from storage.objects o
  where o.bucket_id = 'pascaldent-imagenes' and o.owner_id = auth.uid()::text
    and o.name = new.clinic_id::text || '/' || new.patient_id::text || '/' || new.id::text || '.' || new.extension;
  if not found then
    raise exception 'el archivo no terminó de subir' using errcode = '23503', hint = 'sin_archivo';
  end if;
  new.bytes := v_tam;
  perform pg_advisory_xact_lock(hashtextextended('img:' || new.patient_id::text, 0));
  if (select count(*) from pascaldent.clinical_images where clinic_id = new.clinic_id and patient_id = new.patient_id) >= 500 then
    raise exception 'máximo 500 imágenes por paciente' using errcode = '23514', hint = 'tope_imagenes';
  end if;
  return new;
end $$;
revoke all on function pascaldent.clinical_images_before_insert() from public, anon, authenticated;
create trigger clinical_images_before_insert before insert on pascaldent.clinical_images for each row execute function pascaldent.clinical_images_before_insert();
create trigger clinical_image_voids_before_insert before insert on pascaldent.clinical_image_voids for each row execute function pascaldent.rx_child_before_insert();

do $$
declare t text; v_accion text;
begin
  foreach t in array array['clinical_images', 'clinical_image_voids'] loop
    v_accion := case t when 'clinical_images' then 'historia.imagen' else 'historia.imagen_anular' end;
    execute format('create trigger aa_solo_consulta before insert or update or delete on pascaldent.%I for each statement execute function pascaldent.solo_consulta_guard()', t);
    execute format('create trigger %I before update or delete on pascaldent.%I for each row execute function pascaldent.historia_inmutable()', t || '_no_update_delete', t);
    execute format('create trigger %I before truncate on pascaldent.%I for each statement execute function pascaldent.historia_inmutable()', t || '_no_truncate', t);
    execute format('create trigger %I after insert on pascaldent.%I for each row execute function pascaldent.historia_audit(%L)', t || '_audit', t, v_accion);
    execute format('alter table pascaldent.%I enable row level security', t);
    execute format('alter table pascaldent.%I force row level security', t);
    execute format('revoke all on pascaldent.%I from anon, authenticated', t);
    execute format('grant select, insert on pascaldent.%I to authenticated', t);
    execute format('create policy %I on pascaldent.%I for select to authenticated using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_read_history()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), %L)))', t || '_select', t, 'imagenes');
    execute format('create policy %I on pascaldent.%I for insert to authenticated with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_write_history()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), %L)))', t || '_insert', t, 'imagenes');
  end loop;
end $$;

-- Notas aclaratorias también sobre imágenes.
alter table pascaldent.clinical_addenda drop constraint clinical_addenda_target_table_check;
alter table pascaldent.clinical_addenda add constraint clinical_addenda_target_table_check
  check (target_table in ('clinical_records', 'anamnesis_versions', 'odontogram_entries', 'clinical_addenda', 'clinical_evolutions', 'prescriptions', 'patient_consents', 'clinical_images'));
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
    when 'patient_consents' then exists (select 1 from pascaldent.patient_consents x where x.id = new.target_id and x.clinic_id = new.clinic_id and x.record_id = new.record_id)
    when 'clinical_images' then exists (select 1 from pascaldent.clinical_images x where x.id = new.target_id and x.clinic_id = new.clinic_id and x.record_id = new.record_id)
    else false end;
  if not ok then raise exception 'el registro al que se refiere la nota no existe en esta historia' using errcode = '23503'; end if;
  return new;
end $$;

-- ───────── Archivos: bucket privado. <clínica>/<paciente>/<imagen>.jpg|png|pdf y su miniatura -mini.jpg, hasta 10 MB. ─────────
-- Sin políticas de cambio ni borrado: nadie puede reemplazar un archivo ya subido.
-- El dueño los puede leer aunque la función esté apagada: los necesita para descargar los datos de su clínica.
do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'storage no existe: se omite el bucket de imágenes';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('pascaldent-imagenes', 'pascaldent-imagenes', false, 10485760, array['image/jpeg', 'image/png', 'application/pdf'])
  on conflict (id) do update set public = false, file_size_limit = 10485760, allowed_mime_types = array['image/jpeg', 'image/png', 'application/pdf'];
  execute $p$create policy pascaldent_imagenes_select on storage.objects for select to authenticated
    using (bucket_id = 'pascaldent-imagenes' and (storage.foldername(name))[1] = (select pascaldent.current_clinic_id())::text
           and (select pascaldent.can_read_history())
           and ((select pascaldent.feature_enabled(pascaldent.current_clinic_id(), (select auth.uid()), 'imagenes')) or (select pascaldent.current_role_code()) = 'owner'))$p$;
  execute $p$create policy pascaldent_imagenes_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'pascaldent-imagenes' and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}(-mini\.jpg|\.(jpg|png|pdf))$'
           and (storage.foldername(name))[1] = (select pascaldent.current_clinic_id())::text
           and (select pascaldent.can_write_history())
           and (select pascaldent.feature_enabled(pascaldent.current_clinic_id(), (select auth.uid()), 'imagenes'))
           and not (select pascaldent.solo_consulta()))$p$;
end $$;

-- La copia nocturna incluye las imágenes. Las miniaturas no: se pueden volver a hacer con el original.
create or replace function pascaldent.pending_file_backups(p_limit integer) returns table (object_id uuid, bucket_id text, name text, faltan bigint)
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select o.id, o.bucket_id, o.name, count(*) over ()
  from storage.objects o
  where o.bucket_id in ('pascaldent-firmas', 'pascaldent-presupuestos', 'pascaldent-cobros', 'pascaldent-marca', 'pascaldent-imagenes')
    and o.name not like '%-mini.jpg'
    and not exists (select 1 from pascaldent.file_backups f where f.object_id = o.id)
  order by o.created_at, o.id
  limit greatest(0, least(p_limit, 500))
$$;

-- La descarga de datos del dueño entrega también las imágenes.
create or replace function pascaldent._descarga_tablas() returns table (tabla text, llave text, quita text[], pagina int)
language sql immutable set search_path = pascaldent, pg_temp as $$
  values
    ('patients', 'id::text', array['busqueda', 'orden'], 1000), ('patient_agreements', 'patient_id::text', '{}'::text[], 1000),
    ('branches', 'id::text', '{}', 1000), ('chairs', 'id::text', '{}', 1000), ('professionals', 'id::text', '{}', 1000), ('profiles', 'user_id::text', array['is_platform_admin'], 1000), ('roles', 'id::text', '{}', 1000),
    ('visit_reasons', 'id::text', '{}', 1000), ('work_hours', 'id::text', '{}', 1000), ('schedule_blocks', 'id::text', '{}', 1000), ('clinic_agenda_settings', 'clinic_id::text', '{}', 1000),
    ('appointments', 'id::text', '{}', 1000), ('appointment_status_log', 'id::text', '{}', 1000),
    ('clinical_records', 'id::text', '{}', 1000), ('anamnesis_versions', 'id::text', '{}', 500), ('odontogram_entries', 'id::text', '{}', 1000), ('clinical_addenda', 'id::text', '{}', 1000),
    ('clinical_evolutions', 'id::text', '{}', 500), ('evolution_diagnoses', 'id::text', '{}', 1000), ('evolution_procedures', 'id::text', '{}', 1000),
    ('prescriptions', 'id::text', '{}', 1000), ('prescription_items', 'id::text', '{}', 1000), ('prescription_voids', 'id::text', '{}', 1000),
    ('clinical_images', 'id::text', '{}', 1000), ('clinical_image_voids', 'id::text', '{}', 1000),
    ('consent_templates', 'id::text', '{}', 200), ('patient_consents', 'id::text', '{}', 200), ('consent_voids', 'id::text', '{}', 1000),
    ('services', 'id::text', '{}', 1000), ('agreements', 'id::text', '{}', 1000), ('agreement_prices', 'agreement_id::text || service_id::text', '{}', 1000),
    ('treatment_plans', 'id::text', '{}', 1000), ('treatment_plan_items', 'id::text', '{}', 1000), ('treatment_plan_events', 'id::text', '{}', 1000), ('treatment_plan_acceptances', 'id::text', '{}', 1000),
    ('installment_plans', 'id::text', '{}', 1000), ('installments', 'id::text', '{}', 1000),
    ('payments', 'id::text', array['idempotency_key'], 1000), ('payment_lines', 'id::text', '{}', 1000), ('payment_allocations', 'id::text', '{}', 1000), ('payment_verifications', 'id::text', '{}', 1000),
    ('receipts', 'id::text', '{}', 500), ('credit_ledger', 'id::text', '{}', 1000), ('credit_refunds', 'id::text', array['idempotency_key'], 1000),
    ('cash_sessions', 'id::text', '{}', 500), ('cash_movements', 'id::text', array['idempotency_key'], 1000), ('payment_accounts', 'id::text', '{}', 1000),
    ('rips_documents', 'id::text', '{}', 5), ('rips_document_patients', 'document_id::text || patient_id::text', '{}', 1000), ('rips_lines', 'id::text', '{}', 1000), ('clinic_rips_settings', 'clinic_id::text', '{}', 1000),
    ('clinic_letterhead', 'clinic_id::text', '{}', 1000)
$$;

commit;
