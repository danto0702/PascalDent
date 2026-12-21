-- Bucket privado de firmas (Supabase Storage) y sus políticas. Las firmas del paciente y del profesional son PNG en
-- clinic_id/patient_id/<consentimiento>-paciente.png. Aislamiento por clínica (primera carpeta de la ruta = clínica del
-- usuario), solo roles de la historia y feature «consentimientos». Sin políticas de UPDATE ni DELETE: la firma es inmutable.
-- Si el esquema storage no existe (Postgres plano de pruebas sin shim) no hace nada.
begin;

do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'storage no existe: se omite el bucket de firmas';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('pascaldent-firmas', 'pascaldent-firmas', false, 524288, array['image/png'])
  on conflict (id) do update set public = false, file_size_limit = 524288, allowed_mime_types = array['image/png'];

  execute $p$create policy pascaldent_firmas_select on storage.objects for select to authenticated
    using (bucket_id = 'pascaldent-firmas'
           and (storage.foldername(name))[1] = (select pascaldent.current_clinic_id())::text
           and (select pascaldent.can_read_history())
           and (select pascaldent.feature_enabled(pascaldent.current_clinic_id(), (select auth.uid()), 'consentimientos')))$p$;
  execute $p$create policy pascaldent_firmas_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'pascaldent-firmas'
           and (storage.foldername(name))[1] = (select pascaldent.current_clinic_id())::text
           and (select pascaldent.can_write_history())
           and (select pascaldent.feature_enabled(pascaldent.current_clinic_id(), (select auth.uid()), 'consentimientos')))$p$;
end $$;

commit;
