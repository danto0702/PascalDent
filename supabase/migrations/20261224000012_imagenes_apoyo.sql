-- PascalDent · migración 35: el asistente y el auxiliar integral también suben imágenes.
--   * Sube quien puede leer la historia. Anular y agregar notas sigue siendo de quien la escribe (sin cambios).
--   * Si el paciente aún no tiene historia, subir la primera imagen la abre: es solo el contenedor vacío, sin contenido clínico.
begin;

drop policy clinical_images_insert on pascaldent.clinical_images;
create policy clinical_images_insert on pascaldent.clinical_images for insert to authenticated
  with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_read_history())
              and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'imagenes')));

-- El apoyo no crea historias por su cuenta: la abre esta función, y solo cuando ya hay una imagen suya subida para ese paciente.
create function pascaldent.open_record_for_images(p_patient uuid) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent.current_clinic_id(); v_id uuid;
begin
  if v_clinic is null or not pascaldent.can_read_history() or not pascaldent.feature_enabled(v_clinic, auth.uid(), 'imagenes')
     or not exists (select 1 from pascaldent.patients p where p.id = p_patient and p.clinic_id = v_clinic) then
    raise exception 'sin permiso para agregar imágenes a esta historia' using errcode = '42501';
  end if;
  select id into v_id from pascaldent.clinical_records where clinic_id = v_clinic and patient_id = p_patient;
  if v_id is not null then return v_id; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'pascaldent-imagenes' and o.owner_id = auth.uid()::text
                 and starts_with(o.name, v_clinic::text || '/' || p_patient::text || '/')) then
    raise exception 'el archivo no terminó de subir' using errcode = '23503', hint = 'sin_archivo';
  end if;
  insert into pascaldent.clinical_records (clinic_id, patient_id) values (v_clinic, p_patient) on conflict (clinic_id, patient_id) do nothing;
  select id into v_id from pascaldent.clinical_records where clinic_id = v_clinic and patient_id = p_patient;
  return v_id;
end $$;
revoke all on function pascaldent.open_record_for_images(uuid) from public, anon;
grant execute on function pascaldent.open_record_for_images(uuid) to authenticated;

do $$
begin
  if to_regclass('storage.objects') is null then return; end if;
  execute 'drop policy pascaldent_imagenes_insert on storage.objects';
  execute $p$create policy pascaldent_imagenes_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'pascaldent-imagenes' and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}(-mini\.jpg|\.(jpg|png|pdf))$'
           and (storage.foldername(name))[1] = (select pascaldent.current_clinic_id())::text
           and (select pascaldent.can_read_history())
           and (select pascaldent.feature_enabled(pascaldent.current_clinic_id(), (select auth.uid()), 'imagenes'))
           and not (select pascaldent.solo_consulta()))$p$;
end $$;

commit;
