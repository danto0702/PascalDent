begin;

-- Recepción hace firmar consentimientos en su teléfono o tableta SIN ver la historia clínica (decisión del dueño de la plataforma,
-- 22 de diciembre de 2026). No se le enciende la feature «consentimientos»: es un permiso propio y mínimo.
--   * Ve: plantillas activas y SOLO los consentimientos que ella misma hizo firmar.
--   * Firma: solo presencial y siempre a nombre de un profesional activo de la clínica (quien dio la explicación al paciente).
--   * No anula, no agrega notas, no edita plantillas, no envía a distancia y no lee nada más de la historia.
-- Se apaga con: consentimientos apagado en la clínica, una fila false del rol en la clínica o una fila false del usuario.
create function pascaldent.can_reception_sign() returns boolean
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent.current_clinic_id();
  v_user uuid := auth.uid();
begin
  if v_clinic is null or v_user is null then return false; end if;
  return coalesce(pascaldent.current_role_code() = 'recepcion', false)
    and pascaldent._feature_enabled_core(v_clinic, null, 'consentimientos')
    and pascaldent._feature_enabled_core(v_clinic, v_user, 'pacientes')
    and not exists (select 1 from pascaldent.role_features rf join pascaldent.profiles p on p.role_id = rf.role_id and p.user_id = v_user
                    where rf.clinic_id = v_clinic and rf.feature_code = 'consentimientos' and not rf.enabled)
    and not exists (select 1 from pascaldent.user_features u
                    where u.user_id = v_user and u.clinic_id = v_clinic and u.feature_code = 'consentimientos' and not u.enabled);
end $$;
revoke all on function pascaldent.can_reception_sign() from public, anon;
grant execute on function pascaldent.can_reception_sign() to authenticated;

create policy consent_templates_select_recepcion on pascaldent.consent_templates for select to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and activo and (select pascaldent.can_reception_sign()));
create policy patient_consents_select_recepcion on pascaldent.patient_consents for select to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and created_by = (select auth.uid()) and (select pascaldent.can_reception_sign()));
create policy patient_consents_insert_recepcion on pascaldent.patient_consents for insert to authenticated
  with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_reception_sign())
              and firma_origen = 'pascalsign_presencial' and firma_profesional_path is null and professional_id is not null);
create policy consent_voids_select_recepcion on pascaldent.consent_voids for select to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_reception_sign())
         and exists (select 1 from pascaldent.patient_consents c where c.id = consent_id and c.created_by = (select auth.uid())));

-- El profesional: quien firma en su sesión; si es recepción, el que ella eligió (la base verifica que sea de la clínica y esté activo).
create or replace function pascaldent.consents_before_insert() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare pr pascaldent.professionals; v_nombre text; v_inst timestamptz; v_recepcion boolean := pascaldent.can_reception_sign();
begin
  new.created_by := auth.uid();
  new.created_at := now();
  v_inst := date_trunc('milliseconds', now());
  new.firmado_en := v_inst;
  if v_recepcion then
    select * into pr from pascaldent.professionals where clinic_id = new.clinic_id and id = new.professional_id and activo;
    if pr.id is null then
      raise exception 'elige el profesional que atiende al paciente' using errcode = '23514', hint = 'profesional_requerido';
    end if;
    if not exists (select 1 from pascaldent.consent_templates t where t.id = new.template_id and t.clinic_id = new.clinic_id and t.activo) then
      raise exception 'el consentimiento no existe o está desactivado' using errcode = '23503';
    end if;
  else
    select * into pr from pascaldent.professionals where clinic_id = new.clinic_id and profile_id = auth.uid() and activo;
  end if;
  select full_name into v_nombre from pascaldent.profiles where user_id = auth.uid();
  new.professional_id := pr.id;
  new.profesional_nombre := coalesce(pr.nombre, v_nombre, 'Usuario');
  new.profesional_registro := pr.registro_profesional;
  new.documento_hash := pascaldent.consent_hash(new.texto_snapshot, coalesce(new.firma_paciente_sha256, new.pdf_sha256), new.firma_profesional_sha256, new.firmante_nombre, new.firmante_documento, v_inst);
  return new;
end $$;
revoke all on function pascaldent.consents_before_insert() from public, anon, authenticated;

-- El consentimiento cuelga de la historia: recepción obtiene (o abre vacía) la carpeta del paciente, sin poder leerla.
create function pascaldent.open_record_for_consent(p_patient uuid) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent.current_clinic_id(); v_id uuid;
begin
  if not pascaldent.can_reception_sign() or not exists (select 1 from pascaldent.patients p where p.id = p_patient and p.clinic_id = v_clinic) then
    raise exception 'sin permiso para hacer firmar a este paciente' using errcode = '42501';
  end if;
  insert into pascaldent.clinical_records (clinic_id, patient_id) values (v_clinic, p_patient) on conflict (clinic_id, patient_id) do nothing;
  select id into v_id from pascaldent.clinical_records where patient_id = p_patient and clinic_id = v_clinic;
  return v_id;
end $$;
revoke all on function pascaldent.open_record_for_consent(uuid) from public, anon;
grant execute on function pascaldent.open_record_for_consent(uuid) to authenticated;

-- Auditoría: recepción abrió el PDF de un consentimiento que hizo firmar.
create function pascaldent.log_consent_access(p_consent uuid) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent.current_clinic_id();
begin
  if not pascaldent.can_reception_sign()
     or not exists (select 1 from pascaldent.patient_consents c where c.id = p_consent and c.clinic_id = v_clinic and c.created_by = auth.uid()) then
    raise exception 'sin permiso para abrir este consentimiento' using errcode = '42501';
  end if;
  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id)
  values (v_clinic, auth.uid(), 'historia.consentimiento_lectura', 'patient_consents', p_consent::text);
end $$;
revoke all on function pascaldent.log_consent_access(uuid) from public, anon;
grant execute on function pascaldent.log_consent_access(uuid) to authenticated;

-- Archivos: sube a la carpeta de su clínica y solo vuelve a abrir los que ella subió.
do $$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'storage no existe: se omiten las políticas del bucket de firmas';
    return;
  end if;
  execute $p$create policy pascaldent_firmas_select_recepcion on storage.objects for select to authenticated
    using (bucket_id = 'pascaldent-firmas' and owner_id = (select auth.uid())::text
           and (storage.foldername(name))[1] = (select pascaldent.current_clinic_id())::text
           and (select pascaldent.can_reception_sign()))$p$;
  execute $p$create policy pascaldent_firmas_insert_recepcion on storage.objects for insert to authenticated
    with check (bucket_id = 'pascaldent-firmas'
           and (storage.foldername(name))[1] = (select pascaldent.current_clinic_id())::text
           and (select pascaldent.can_reception_sign())
           and not (select pascaldent.solo_consulta()))$p$;
end $$;

commit;
