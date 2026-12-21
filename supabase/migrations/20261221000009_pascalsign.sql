-- Firmas con PascalSign (F2-3). No edita migraciones aplicadas: solo agrega.
--   * patient_consents: el consentimiento firmado pasa a ser un PDF firmado con PascalSign (firma incrustada, hoja de evidencia
--     y SHA-256 del PDF). Se conservan los PNG de las firmas cuando existen (firma en la tableta de la clínica).
--     Un consentimiento firmado a distancia (el paciente firma en su celular, en PascalSign) no tiene PNG: solo el PDF firmado
--     que se importa de vuelta, con su huella.
--   * consent_signature_requests: seguimiento de los envíos a firmar por PascalSign (estado, vencimiento). La clave de cifrado
--     del documento y el token de seguimiento se guardan CIFRADOS por la app con un secreto del servidor (nunca en claro).
--   * Bucket pascaldent-firmas: acepta también application/pdf y sube el tope a 3 MB.
begin;

-- ───────── patient_consents: columnas de PascalSign ─────────
alter table pascaldent.patient_consents
  add column firma_origen text not null default 'lienzo' check (firma_origen in ('lienzo', 'pascalsign_presencial', 'pascalsign_remoto')),
  add column firma_metodo text check (firma_metodo in ('dibujada', 'escrita')),
  add column pdf_path text,
  add column pdf_sha256 text check (pdf_sha256 ~ '^[0-9a-f]{64}$'),
  add column pdf_original_sha256 text check (pdf_original_sha256 ~ '^[0-9a-f]{64}$'),
  add column pascalsign_solicitud_id uuid,
  add column pascalsign_correo text check (char_length(pascalsign_correo) <= 254),
  add column pascalsign_verificado_en timestamptz;

-- En la firma a distancia no hay imagen de la firma guardada por la clínica: solo el PDF firmado.
alter table pascaldent.patient_consents alter column firma_paciente_path drop not null;
alter table pascaldent.patient_consents alter column firma_paciente_sha256 drop not null;

alter table pascaldent.patient_consents
  add constraint consents_pdf_en_su_clinica check (pdf_path is null or pdf_path like clinic_id::text || '/%'),
  add constraint consents_pdf_coherente check ((pdf_path is null) = (pdf_sha256 is null)),
  add constraint consents_firma_png_coherente check ((firma_paciente_path is null) = (firma_paciente_sha256 is null)),
  add constraint consents_origen_pdf check (firma_origen = 'lienzo' or pdf_path is not null),
  add constraint consents_origen_firma check (
    (firma_origen = 'pascalsign_remoto' and firma_paciente_path is null and pascalsign_solicitud_id is not null)
    or (firma_origen <> 'pascalsign_remoto' and firma_paciente_path is not null)),
  add constraint consents_firma_prof_sin_remoto check (firma_origen <> 'pascalsign_remoto' or firma_profesional_path is null);
create unique index consents_pascalsign_solicitud_uk on pascaldent.patient_consents (pascalsign_solicitud_id) where pascalsign_solicitud_id is not null;

-- El hash del documento (misma fórmula de siempre) usa la huella de la firma del paciente; en la firma a distancia, la huella del PDF firmado.
create or replace function pascaldent.consents_before_insert() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare pr pascaldent.professionals; v_nombre text; v_inst timestamptz;
begin
  new.created_by := auth.uid();
  new.created_at := now();
  v_inst := date_trunc('milliseconds', now());
  new.firmado_en := v_inst;
  select * into pr from pascaldent.professionals where clinic_id = new.clinic_id and profile_id = auth.uid() and activo;
  select full_name into v_nombre from pascaldent.profiles where user_id = auth.uid();
  new.professional_id := pr.id;
  new.profesional_nombre := coalesce(pr.nombre, v_nombre, 'Usuario');
  new.profesional_registro := pr.registro_profesional;
  new.documento_hash := pascaldent.consent_hash(new.texto_snapshot, coalesce(new.firma_paciente_sha256, new.pdf_sha256), new.firma_profesional_sha256, new.firmante_nombre, new.firmante_documento, v_inst);
  return new;
end $$;
revoke all on function pascaldent.consents_before_insert() from public, anon, authenticated;

-- ───────── Envíos a firmar por PascalSign ─────────
create table pascaldent.consent_signature_requests (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  template_id uuid,
  template_codigo text not null,
  template_titulo text not null,
  template_version int not null,
  -- Copia exacta del texto enviado a firmar (con los datos ya reemplazados).
  texto_snapshot text not null check (char_length(texto_snapshot) between 20 and 30000),
  firmante_tipo text not null default 'paciente' check (firmante_tipo in ('paciente', 'representante')),
  firmante_nombre text not null check (char_length(btrim(firmante_nombre)) between 3 and 200),
  firmante_documento text not null check (char_length(btrim(firmante_documento)) between 3 and 40),
  firmante_parentesco text check (char_length(firmante_parentesco) <= 100),
  firmante_correo text not null check (char_length(firmante_correo) between 6 and 254 and firmante_correo ~ '^[^[:space:]@]+@[^[:space:]@]+\.[a-z]{2,24}$'),
  pdf_original_path text not null,
  pdf_original_sha256 text not null check (pdf_original_sha256 ~ '^[0-9a-f]{64}$'),
  -- Identificador de la solicitud en PascalSign y secretos CIFRADOS (AES-256-GCM con PASCALSIGN_CLAVE_LOCAL, que vive solo en el servidor).
  pascalsign_id uuid not null,
  clave_cifrada text not null,
  token_cifrado text not null,
  estado text not null default 'enviada' check (estado in ('enviada', 'firmada', 'importada', 'cancelada', 'vencida')),
  vence_en timestamptz not null,
  consent_id uuid,
  estado_revisado_en timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint consent_requests_patient_fk foreign key (patient_id, clinic_id) references pascaldent.patients (id, clinic_id),
  constraint consent_requests_template_fk foreign key (template_id, clinic_id) references pascaldent.consent_templates (id, clinic_id),
  constraint consent_requests_consent_fk foreign key (consent_id, clinic_id) references pascaldent.patient_consents (id, clinic_id),
  constraint consent_requests_pdf_en_su_clinica check (pdf_original_path like clinic_id::text || '/%'),
  constraint consent_requests_representante check (firmante_tipo = 'paciente' or char_length(btrim(coalesce(firmante_parentesco, ''))) > 0),
  constraint consent_requests_importada check ((estado = 'importada') = (consent_id is not null)),
  constraint consent_requests_pascalsign_uk unique (pascalsign_id)
);
create index consent_requests_patient_idx on pascaldent.consent_signature_requests (clinic_id, patient_id, created_at desc);

create function pascaldent.consent_requests_before_insert() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin
  new.created_by := auth.uid();
  new.created_at := now();
  new.estado := 'enviada';
  new.consent_id := null;
  return new;
end $$;
create trigger consent_requests_before_insert before insert on pascaldent.consent_signature_requests
  for each row execute function pascaldent.consent_requests_before_insert();
revoke all on function pascaldent.consent_requests_before_insert() from public, anon, authenticated;

-- Solo cambian el estado, el consentimiento importado y la fecha de revisión; y el estado solo avanza.
create function pascaldent.consent_requests_before_update() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
declare permitidas text[] := array['estado', 'consent_id', 'estado_revisado_en'];
begin
  if (to_jsonb(new) - permitidas) is distinct from (to_jsonb(old) - permitidas) then
    raise exception 'el envío a firmar solo permite actualizar su estado' using errcode = '42501';
  end if;
  if old.estado in ('importada', 'cancelada', 'vencida') and (new.estado is distinct from old.estado or new.consent_id is distinct from old.consent_id) then
    raise exception 'este envío ya terminó y no cambia' using errcode = '42501';
  end if;
  if old.estado = 'firmada' and new.estado not in ('firmada', 'importada') then
    raise exception 'un envío firmado solo puede importarse' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger consent_requests_before_update before update on pascaldent.consent_signature_requests
  for each row execute function pascaldent.consent_requests_before_update();
revoke all on function pascaldent.consent_requests_before_update() from public, anon, authenticated;

create function pascaldent.consent_requests_no_delete() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin raise exception 'los envíos a firmar no se borran: se cancelan' using errcode = '42501'; end $$;
create trigger consent_requests_no_delete before delete on pascaldent.consent_signature_requests
  for each row execute function pascaldent.consent_requests_no_delete();
create trigger consent_requests_no_truncate before truncate on pascaldent.consent_signature_requests
  for each statement execute function pascaldent.consent_requests_no_delete();
revoke all on function pascaldent.consent_requests_no_delete() from public, anon, authenticated;

create trigger consent_requests_audit_insert after insert on pascaldent.consent_signature_requests
  for each row execute function pascaldent.historia_audit('historia.consentimiento_enviar');
create trigger consent_requests_audit_update after update on pascaldent.consent_signature_requests
  for each row when (old.estado is distinct from new.estado) execute function pascaldent.historia_audit('historia.consentimiento_envio_estado');

alter table pascaldent.consent_signature_requests enable row level security;
alter table pascaldent.consent_signature_requests force row level security;
revoke all on pascaldent.consent_signature_requests from anon, authenticated;
grant select, insert, update on pascaldent.consent_signature_requests to authenticated;
create policy consent_requests_select on pascaldent.consent_signature_requests for select to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_read_history())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'consentimientos')));
create policy consent_requests_insert on pascaldent.consent_signature_requests for insert to authenticated
  with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_write_history())
              and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'consentimientos')));
create policy consent_requests_update on pascaldent.consent_signature_requests for update to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_write_history())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'consentimientos')))
  with check (clinic_id = (select pascaldent.current_clinic_id()));

-- ───────── Bucket: también PDF ─────────
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage no existe: se omite el ajuste del bucket de firmas';
    return;
  end if;
  update storage.buckets set public = false, file_size_limit = 3145728, allowed_mime_types = array['image/png', 'application/pdf']
  where id = 'pascaldent-firmas';
end $$;

commit;
