begin;

-- Consentimientos informados con firma en pantalla (F2-2).
--   * consent_templates: plantillas por clínica, editables SOLO por owner/admin (cada cambio sube la versión y queda en
--     audit_log). Se siembran 4 plantillas genéricas por clínica, marcadas «revisión legal pendiente».
--   * patient_consents: consentimiento firmado. Guarda una COPIA del texto, la firma del paciente (PNG en el bucket
--     privado pascaldent-firmas, ruta clinic_id/...), su sha256 y un hash del documento calculado por la base.
--     Solo inserción: nada se edita ni se borra; «anular» crea una fila en consent_voids con motivo.
--   * Leen owner, admin, profesional y asistente; firman (escriben) owner, admin y profesional. Feature «consentimientos».

-- ───────── Plantillas ─────────
create table pascaldent.consent_templates (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  codigo text not null check (codigo ~ '^[a-z][a-z0-9_]{1,40}$'),
  titulo text not null check (char_length(btrim(titulo)) between 3 and 200),
  -- Admite {{paciente}}, {{documento}}, {{clinica}}, {{profesional}} y {{fecha}}; la app los reemplaza al firmar.
  cuerpo text not null check (char_length(btrim(cuerpo)) between 20 and 20000),
  version int not null default 1 check (version >= 1),
  activo boolean not null default true,
  revision_legal_pendiente boolean not null default true,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint consent_templates_codigo unique (clinic_id, codigo),
  constraint consent_templates_llave unique (id, clinic_id)
);

create function pascaldent.consent_templates_guard() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  if tg_op = 'UPDATE' then
    if new.clinic_id <> old.clinic_id or new.codigo <> old.codigo then
      raise exception 'la plantilla no puede cambiar de clínica ni de código' using errcode = '42501';
    end if;
    if new.cuerpo is distinct from old.cuerpo or new.titulo is distinct from old.titulo then
      new.version := old.version + 1;
      -- Quien edita el texto asume su revisión: ya no es la redacción genérica original.
      new.revision_legal_pendiente := coalesce(new.revision_legal_pendiente, true);
    end if;
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
create trigger consent_templates_guard before insert or update on pascaldent.consent_templates
  for each row execute function pascaldent.consent_templates_guard();

create function pascaldent.consent_templates_audit() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
  values (new.clinic_id, auth.uid(), case tg_op when 'INSERT' then 'consentimiento.plantilla_crear' else 'consentimiento.plantilla_editar' end,
          'consent_templates', new.id::text, null,
          jsonb_build_object('codigo', new.codigo, 'version', new.version, 'activo', new.activo));
  return null;
end $$;
create trigger consent_templates_audit after insert or update on pascaldent.consent_templates
  for each row execute function pascaldent.consent_templates_audit();
revoke all on function pascaldent.consent_templates_guard() from public, anon, authenticated;
revoke all on function pascaldent.consent_templates_audit() from public, anon, authenticated;

-- Las plantillas no se borran (los consentimientos firmados las referencian): se desactivan.
create function pascaldent.consent_templates_no_delete() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin raise exception 'las plantillas no se borran; desactívala' using errcode = '42501'; end $$;
create trigger consent_templates_no_delete before delete on pascaldent.consent_templates
  for each row execute function pascaldent.consent_templates_no_delete();
create trigger consent_templates_no_truncate before truncate on pascaldent.consent_templates
  for each statement execute function pascaldent.consent_templates_no_delete();
revoke all on function pascaldent.consent_templates_no_delete() from public, anon, authenticated;

alter table pascaldent.consent_templates enable row level security;
alter table pascaldent.consent_templates force row level security;
revoke all on pascaldent.consent_templates from anon, authenticated;
grant select, insert, update on pascaldent.consent_templates to authenticated;
create policy consent_templates_select on pascaldent.consent_templates for select to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_read_history())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'consentimientos')));
create policy consent_templates_insert on pascaldent.consent_templates for insert to authenticated
  with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())
              and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'consentimientos')));
create policy consent_templates_update on pascaldent.consent_templates for update to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'consentimientos')))
  with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()));

-- ───────── Plantillas genéricas (redacción general; cada clínica debe validarla con su asesor jurídico) ─────────
create function pascaldent.seed_consent_templates(p_clinic uuid) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  insert into pascaldent.consent_templates (clinic_id, codigo, titulo, cuerpo) values
  (p_clinic, 'general', 'Consentimiento informado para atención odontológica',
$t$Yo, {{paciente}}, identificado(a) con documento {{documento}}, declaro que el/la odontólogo(a) {{profesional}} de {{clinica}} me explicó, en un lenguaje claro y comprensible, mi diagnóstico, el plan de tratamiento propuesto, sus beneficios, sus riesgos más frecuentes, las alternativas disponibles y las consecuencias de no recibir tratamiento.

Entiendo que ningún tratamiento odontológico ofrece garantía absoluta de resultado y que pueden presentarse molestias, inflamación, sangrado, sensibilidad o reacciones a los medicamentos y anestésicos, entre otras complicaciones.

Informé con veracidad mis antecedentes médicos, mis alergias y los medicamentos que tomo, y me comprometo a seguir las indicaciones y a asistir a los controles. Tuve la oportunidad de hacer preguntas y fueron resueltas.

Autorizo el tratamiento y el uso de mis datos y de mi historia clínica conforme a la Ley 1581 de 2012 y la Resolución 1995 de 1999. Sé que puedo retirar este consentimiento en cualquier momento antes del procedimiento.

Fecha: {{fecha}}$t$),
  (p_clinic, 'exodoncia', 'Consentimiento informado para exodoncia (extracción dental)',
$t$Yo, {{paciente}}, identificado(a) con documento {{documento}}, autorizo al/la odontólogo(a) {{profesional}} de {{clinica}} para realizar la extracción de la(s) pieza(s) dental(es) que me fue(ron) explicada(s), bajo anestesia local.

Me explicaron que, como en todo procedimiento quirúrgico, pueden presentarse: dolor e inflamación posoperatoria, sangrado, infección, alveolitis (inflamación del alvéolo), fractura de la pieza o de la raíz con necesidad de retirarla por partes, lesión de dientes vecinos u obturaciones, comunicación con el seno maxilar, adormecimiento temporal o, rara vez, permanente de labio, lengua o mentón, limitación para abrir la boca y reacciones a la anestesia o a los medicamentos.

Entiendo las alternativas al procedimiento, que la extracción es irreversible y que debo seguir las instrucciones posoperatorias y asistir a los controles. Resolví mis dudas antes de firmar.

Fecha: {{fecha}}$t$),
  (p_clinic, 'endodoncia', 'Consentimiento informado para endodoncia (tratamiento de conducto)',
$t$Yo, {{paciente}}, identificado(a) con documento {{documento}}, autorizo al/la odontólogo(a) {{profesional}} de {{clinica}} para realizar el tratamiento de conducto de la(s) pieza(s) que me fue(ron) explicada(s), bajo anestesia local.

Me explicaron que el tratamiento busca conservar el diente retirando el tejido pulpar inflamado o infectado, y que puede requerir varias citas. Entiendo que pueden presentarse: dolor o inflamación posoperatoria, fractura o perforación de la raíz, fractura de instrumentos dentro del conducto, imposibilidad de limpiar o sellar todos los conductos, persistencia de la infección que requiera retratamiento, cirugía o extracción, y cambio de color del diente.

Entiendo que la pieza tratada suele requerir una restauración definitiva (por ejemplo, una corona) para protegerla, que no hay garantía absoluta de éxito y que debo asistir a los controles. Resolví mis dudas antes de firmar.

Fecha: {{fecha}}$t$),
  (p_clinic, 'ortodoncia', 'Consentimiento informado para tratamiento de ortodoncia',
$t$Yo, {{paciente}}, identificado(a) con documento {{documento}}, autorizo al/la odontólogo(a) {{profesional}} de {{clinica}} para realizar el tratamiento de ortodoncia que me fue explicado, incluidos estudios, aparatos fijos o removibles y controles periódicos.

Me explicaron los objetivos, la duración estimada y las alternativas. Entiendo que pueden presentarse: molestias y aftas al inicio y después de los ajustes, descalcificación o caries por higiene deficiente, inflamación de encías, acortamiento de raíces, movilidad dental temporal, recesión de encías, problemas de articulación temporomandibular y que el resultado depende de mi colaboración (higiene, uso de elásticos y aparatos, dieta y asistencia a controles).

Entiendo que, al terminar, necesitaré retenedores y que sin ellos los dientes pueden volver a moverse. No hay garantía absoluta de resultado ni del tiempo de tratamiento. Resolví mis dudas antes de firmar.

Fecha: {{fecha}}$t$)
  on conflict (clinic_id, codigo) do nothing;
end $$;
revoke all on function pascaldent.seed_consent_templates(uuid) from public, anon, authenticated;

select pascaldent.seed_consent_templates(id) from pascaldent.clinics;

create function pascaldent.clinics_seed_consents() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  perform pascaldent.seed_consent_templates(new.id);
  return null;
end $$;
create trigger clinics_seed_consents after insert on pascaldent.clinics
  for each row execute function pascaldent.clinics_seed_consents();
revoke all on function pascaldent.clinics_seed_consents() from public, anon, authenticated;

-- ───────── Consentimientos firmados ─────────
create table pascaldent.patient_consents (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  record_id uuid not null,
  template_id uuid,
  template_codigo text not null,
  template_titulo text not null,
  template_version int not null,
  -- Copia exacta del texto que el paciente leyó y firmó (con los datos ya reemplazados).
  texto_snapshot text not null check (char_length(texto_snapshot) between 20 and 30000),
  firmante_tipo text not null default 'paciente' check (firmante_tipo in ('paciente', 'representante')),
  firmante_nombre text not null check (char_length(btrim(firmante_nombre)) between 3 and 200),
  firmante_documento text not null check (char_length(btrim(firmante_documento)) between 3 and 40),
  firmante_parentesco text check (char_length(firmante_parentesco) <= 100),
  firma_paciente_path text not null,
  firma_paciente_sha256 text not null check (firma_paciente_sha256 ~ '^[0-9a-f]{64}$'),
  firma_profesional_path text,
  firma_profesional_sha256 text check (firma_profesional_sha256 ~ '^[0-9a-f]{64}$'),
  professional_id uuid,
  profesional_nombre text,
  profesional_registro text,
  -- sha256 de: texto + firmas + firmante + instante (ver consent_hash). Lo calcula la base; el cliente no lo decide.
  documento_hash text,
  firmado_en timestamptz not null default now(),
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint consents_record_fk foreign key (record_id, patient_id, clinic_id) references pascaldent.clinical_records (id, patient_id, clinic_id),
  constraint consents_template_fk foreign key (template_id, clinic_id) references pascaldent.consent_templates (id, clinic_id),
  constraint consents_professional_fk foreign key (professional_id, clinic_id) references pascaldent.professionals (id, clinic_id),
  constraint consents_llave unique (id, patient_id, clinic_id),
  constraint consents_llave2 unique (id, clinic_id),
  constraint consents_firma_en_su_clinica check (
    firma_paciente_path like clinic_id::text || '/%' and (firma_profesional_path is null or firma_profesional_path like clinic_id::text || '/%')),
  constraint consents_firma_prof_coherente check ((firma_profesional_path is null) = (firma_profesional_sha256 is null)),
  constraint consents_representante check (firmante_tipo = 'paciente' or char_length(btrim(coalesce(firmante_parentesco, ''))) > 0)
);
create index consents_patient_idx on pascaldent.patient_consents (clinic_id, patient_id, firmado_en desc);

-- Misma fórmula que la app (src/lib/historia/consentimiento.ts → hashDocumento). Instante en UTC con milisegundos.
create function pascaldent.consent_hash(p_texto text, p_firma_pac text, p_firma_prof text, p_nombre text, p_documento text, p_instante timestamptz)
returns text language sql immutable set search_path = pascaldent, pg_temp as $$
  select encode(sha256(convert_to(
    p_texto || E'\n---\n' || p_firma_pac || E'\n---\n' || coalesce(p_firma_prof, '') || E'\n---\n' || p_nombre || E'\n---\n' || p_documento || E'\n---\n'
    || to_char(p_instante at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'UTF8')), 'hex')
$$;
revoke all on function pascaldent.consent_hash(text, text, text, text, text, timestamptz) from public, anon;
grant execute on function pascaldent.consent_hash(text, text, text, text, text, timestamptz) to authenticated;

create function pascaldent.consents_before_insert() returns trigger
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
  new.documento_hash := pascaldent.consent_hash(new.texto_snapshot, new.firma_paciente_sha256, new.firma_profesional_sha256, new.firmante_nombre, new.firmante_documento, v_inst);
  return new;
end $$;
create trigger consents_before_insert before insert on pascaldent.patient_consents
  for each row execute function pascaldent.consents_before_insert();
revoke all on function pascaldent.consents_before_insert() from public, anon, authenticated;

create table pascaldent.consent_voids (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  consent_id uuid not null,
  motivo text not null check (char_length(btrim(motivo)) between 5 and 1000),
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint consentvoids_fk foreign key (consent_id, patient_id, clinic_id) references pascaldent.patient_consents (id, patient_id, clinic_id),
  constraint consentvoids_una unique (consent_id)
);
create function pascaldent.consent_voids_before_insert() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin new.created_by := auth.uid(); new.created_at := now(); return new; end $$;
create trigger consent_voids_before_insert before insert on pascaldent.consent_voids
  for each row execute function pascaldent.consent_voids_before_insert();
revoke all on function pascaldent.consent_voids_before_insert() from public, anon, authenticated;

-- Notas aclaratorias también sobre consentimientos.
alter table pascaldent.clinical_addenda drop constraint clinical_addenda_target_table_check;
alter table pascaldent.clinical_addenda add constraint clinical_addenda_target_table_check
  check (target_table in ('clinical_records', 'anamnesis_versions', 'odontogram_entries', 'clinical_addenda', 'clinical_evolutions', 'prescriptions', 'patient_consents'));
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
    else false end;
  if not ok then raise exception 'el registro al que se refiere la nota no existe en esta historia' using errcode = '23503'; end if;
  return new;
end $$;

do $$
declare t text; v_accion text;
begin
  foreach t in array array['patient_consents', 'consent_voids'] loop
    v_accion := case t when 'patient_consents' then 'historia.consentimiento' else 'historia.consentimiento_anular' end;
    execute format('create trigger %I before update or delete on pascaldent.%I for each row execute function pascaldent.historia_inmutable()', t || '_no_update_delete', t);
    execute format('create trigger %I before truncate on pascaldent.%I for each statement execute function pascaldent.historia_inmutable()', t || '_no_truncate', t);
    execute format('create trigger %I after insert on pascaldent.%I for each row execute function pascaldent.historia_audit(%L)', t || '_audit', t, v_accion);
    execute format('alter table pascaldent.%I enable row level security', t);
    execute format('alter table pascaldent.%I force row level security', t);
    execute format('revoke all on pascaldent.%I from anon, authenticated', t);
    execute format('grant select, insert on pascaldent.%I to authenticated', t);
    execute format('create policy %I on pascaldent.%I for select to authenticated using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_read_history()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), %L)))', t || '_select', t, 'consentimientos');
    execute format('create policy %I on pascaldent.%I for insert to authenticated with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_write_history()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), %L)))', t || '_insert', t, 'consentimientos');
  end loop;
end $$;

-- Antes de firmar la app abre la historia del paciente (invoker: la RLS exige rol de escritura).
-- (open_clinical_record ya existe; no hace falta otra función.)

commit;
