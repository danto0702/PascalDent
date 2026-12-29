-- Radiografías y fotos: quién sube, quién ve, archivo real y propio, solo se agrega, anular con motivo, notas, copia y descarga.
\set ON_ERROR_STOP on
begin;
create function pg_temp.check(n text, ok boolean) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FALLA: %', n; end if; raise notice 'OK: %', n; end $$;
create function pg_temp.err(q text) returns text language plpgsql as $$
declare h text; begin execute q; return 'ok'; exception when others then get stacked diagnostics h = pg_exception_hint; return sqlstate || coalesce(nullif(':' || h, ':'), ''); end $$;
create function pg_temp.soy(u int) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', '32000000-0000-4000-8000-00000000000' || u)::text, true) $$;
create function pg_temp.subir(p_ruta text) returns text language sql as $$
  select pg_temp.err(format('insert into storage.objects (bucket_id, name, owner_id, metadata) values (%L, %L, auth.uid()::text, %L)', 'pascaldent-imagenes', p_ruta, '{"size": 1234}')) $$;
create function pg_temp.registrar(p_id int, p_ext text default 'jpg', p_fecha date default current_date - 1, p_clinica text default 'a') returns text language sql as $$
  select pg_temp.err(format('insert into pascaldent.clinical_images (id, clinic_id, patient_id, record_id, tipo, fecha, extension) values (%L, %L, %L, %L, %L, %L, %L)',
    '32c00000-0000-4000-8000-00000000000' || p_id, '32' || p_clinica || '00000-0000-4000-8000-00000000000' || p_clinica, '32d00000-0000-4000-8000-000000000001', '32e00000-0000-4000-8000-000000000001', 'periapical', p_fecha, p_ext)) $$;
\set carpeta '32a00000-0000-4000-8000-00000000000a/32d00000-0000-4000-8000-000000000001/32c00000-0000-4000-8000-00000000000'

insert into auth.users (id, email) select ('32000000-0000-4000-8000-00000000000' || n)::uuid, 'u' || n || '@img' from generate_series(1, 9) n;
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code) select v.i::uuid, v.s, v.s, p.id, 'simple' from pascaldent.plans p,
  (values ('32a00000-0000-4000-8000-00000000000a', 'img-a'), ('32b00000-0000-4000-8000-00000000000b', 'img-b')) v(i, s) where p.code = 'basico';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select ('32000000-0000-4000-8000-00000000000' || v.u)::uuid, v.c::uuid, r.id, 'Persona ' || v.u from (values (1, '32a00000-0000-4000-8000-00000000000a', 'owner'), (2, '32a00000-0000-4000-8000-00000000000a', 'admin'),
  (3, '32a00000-0000-4000-8000-00000000000a', 'profesional'), (4, '32a00000-0000-4000-8000-00000000000a', 'recepcion'), (5, '32a00000-0000-4000-8000-00000000000a', 'auxiliar'),
  (6, '32b00000-0000-4000-8000-00000000000b', 'owner'), (7, '32a00000-0000-4000-8000-00000000000a', 'asistente'), (9, '32a00000-0000-4000-8000-00000000000a', 'caja'))
  v(u, c, r) join pascaldent.roles r on r.code = v.r and r.clinic_id is null;
insert into pascaldent.profiles (user_id, is_platform_admin, full_name) values ('32000000-0000-4000-8000-000000000008', true, 'Plataforma');
insert into pascaldent.patients (id, clinic_id, nombres, apellidos, tipo_documento, numero_documento) values ('32d00000-0000-4000-8000-000000000001', '32a00000-0000-4000-8000-00000000000a', 'Imagen', 'Prueba', 'CC', '320001');
insert into pascaldent.patients (id, clinic_id, nombres, apellidos, tipo_documento, numero_documento) values ('32d00000-0000-4000-8000-000000000002', '32a00000-0000-4000-8000-00000000000a', 'Sin', 'Historia', 'CC', '320002');
insert into pascaldent.clinical_records (id, clinic_id, patient_id) values ('32e00000-0000-4000-8000-000000000001', '32a00000-0000-4000-8000-00000000000a', '32d00000-0000-4000-8000-000000000001');

set local role authenticated;
select pg_temp.soy(3);
select pg_temp.check('sin archivo no se registra', pg_temp.registrar(1) = '23503:sin_archivo');
select pg_temp.check('el odontólogo sube y registra', pg_temp.subir(:'carpeta' || '1.jpg') = 'ok' and pg_temp.subir(:'carpeta' || '1-mini.jpg') = 'ok' and pg_temp.registrar(1) = 'ok');
select pg_temp.check('queda con su autor, su tamaño y su ruta', (select created_by = auth.uid() and bytes = 1234 and path = :'carpeta' || '1.jpg' from pascaldent.clinical_images));
select pg_temp.check('repetir no duplica', pg_temp.registrar(1) = '23505');
select pg_temp.check('fecha futura no', pg_temp.subir(:'carpeta' || '2.pdf') = 'ok' and pg_temp.registrar(2, 'pdf', current_date + 3) = '23514:fecha_futura');
select pg_temp.check('la extensión debe ser la del archivo subido', pg_temp.registrar(2, 'png') = '23503:sin_archivo' and pg_temp.registrar(2, 'exe') <> 'ok');
select pg_temp.check('rutas raras y de otra clínica no', pg_temp.subir(:'carpeta' || '3.html') = '42501' and pg_temp.subir('suelto.jpg') = '42501'
  and pg_temp.subir('32b00000-0000-4000-8000-00000000000b/32d00000-0000-4000-8000-000000000001/32c00000-0000-4000-8000-000000000003.jpg') = '42501');
select pg_temp.check('registrar en otra clínica no', pg_temp.registrar(2, 'pdf', current_date, 'b') <> 'ok');
select pg_temp.check('diente inexistente no', pg_temp.err(format('insert into pascaldent.clinical_images (id, clinic_id, patient_id, record_id, tipo, fecha, extension, diente) values (%L, %L, %L, %L, %L, current_date - 1, %L, 59)',
  '32c00000-0000-4000-8000-000000000002', '32a00000-0000-4000-8000-00000000000a', '32d00000-0000-4000-8000-000000000001', '32e00000-0000-4000-8000-000000000001', 'periapical', 'pdf')) = '23514');
select pg_temp.soy(1);
select pg_temp.check('no se registra el archivo que subió otra persona', pg_temp.registrar(2, 'pdf') = '23503:sin_archivo');
select pg_temp.check('el dueño ve la imagen y su archivo', (select count(*) = 1 from pascaldent.clinical_images) and (select count(*) >= 2 from storage.objects where bucket_id = 'pascaldent-imagenes'));

do $$ declare u int; begin
  foreach u in array array[5, 7] loop perform pg_temp.soy(u);
    perform pg_temp.check('apoyo ' || u || ' ve y sube, pero no anula ni anota', (select count(*) >= 1 from pascaldent.clinical_images) and (select count(*) > 0 from storage.objects where bucket_id = 'pascaldent-imagenes')
      and pg_temp.subir('32a00000-0000-4000-8000-00000000000a/32d00000-0000-4000-8000-000000000001/32c00000-0000-4000-8000-00000000000' || u || '.jpg') = 'ok' and pg_temp.registrar(u) = 'ok'
      and pg_temp.err($q$insert into pascaldent.clinical_addenda (clinic_id, patient_id, record_id, target_table, target_id, texto) values ('32a00000-0000-4000-8000-00000000000a', '32d00000-0000-4000-8000-000000000001', '32e00000-0000-4000-8000-000000000001', 'clinical_images', '32c00000-0000-4000-8000-000000000001', 'Nota de apoyo')$q$) = '42501'
      and pg_temp.err($q$insert into pascaldent.clinical_image_voids (clinic_id, patient_id, image_id, motivo) values ('32a00000-0000-4000-8000-00000000000a', '32d00000-0000-4000-8000-000000000001', '32c00000-0000-4000-8000-000000000001', 'motivo x')$q$) = '42501');
  end loop;
  perform pg_temp.check('el apoyo no abre historias sin haber subido algo', pg_temp.err('select pascaldent.open_record_for_images(''32d00000-0000-4000-8000-000000000002'')') = '23503:sin_archivo'
    and pg_temp.err('select pascaldent.open_clinical_record(''32d00000-0000-4000-8000-000000000002'')') = '42501');
  perform pg_temp.check('el apoyo abre la historia al subir la primera imagen', pg_temp.subir('32a00000-0000-4000-8000-00000000000a/32d00000-0000-4000-8000-000000000002/32c00000-0000-4000-8000-000000000008.jpg') = 'ok'
    and pascaldent.open_record_for_images('32d00000-0000-4000-8000-000000000002') is not null);
  foreach u in array array[2, 4, 6, 8, 9] loop perform pg_temp.soy(u);
    perform pg_temp.check('persona ' || u || ' no ve ni sube', (select count(*) = 0 from pascaldent.clinical_images) and (select count(*) = 0 from storage.objects where bucket_id = 'pascaldent-imagenes')
      and pg_temp.subir('32a00000-0000-4000-8000-00000000000a/32d00000-0000-4000-8000-000000000001/32c00000-0000-4000-8000-000000000005.jpg') = '42501' and pg_temp.registrar(2, 'pdf') <> 'ok'
      and pg_temp.err('select pascaldent.open_record_for_images(''32d00000-0000-4000-8000-000000000001'')') = '42501');
  end loop;
end $$;

select pg_temp.soy(3);
select pg_temp.check('no se edita ni se borra', pg_temp.err('update pascaldent.clinical_images set tipo = ''otra''') = '42501' and pg_temp.err('delete from pascaldent.clinical_images') = '42501');
with b as (delete from storage.objects where bucket_id = 'pascaldent-imagenes' returning 1), c as (update storage.objects set name = 'x' where bucket_id = 'pascaldent-imagenes' returning 1)
select pg_temp.check('el archivo no se reemplaza ni se borra', (select count(*) from b) = 0 and (select count(*) from c) = 0);
select pg_temp.check('nota aclaratoria sobre la imagen', pg_temp.err($q$insert into pascaldent.clinical_addenda (clinic_id, patient_id, record_id, target_table, target_id, texto) values ('32a00000-0000-4000-8000-00000000000a', '32d00000-0000-4000-8000-000000000001', '32e00000-0000-4000-8000-000000000001', 'clinical_images', '32c00000-0000-4000-8000-000000000001', 'Es el diente 36')$q$) = 'ok');
select pg_temp.check('se anula una sola vez y con motivo',
  pg_temp.err($q$insert into pascaldent.clinical_image_voids (clinic_id, patient_id, image_id, motivo) values ('32a00000-0000-4000-8000-00000000000a', '32d00000-0000-4000-8000-000000000001', '32c00000-0000-4000-8000-000000000001', 'x')$q$) = '23514'
  and pg_temp.err($q$insert into pascaldent.clinical_image_voids (clinic_id, patient_id, image_id, motivo) values ('32a00000-0000-4000-8000-00000000000a', '32d00000-0000-4000-8000-000000000001', '32c00000-0000-4000-8000-000000000001', 'Era de otro paciente')$q$) = 'ok'
  and pg_temp.err($q$insert into pascaldent.clinical_image_voids (clinic_id, patient_id, image_id, motivo) values ('32a00000-0000-4000-8000-00000000000a', '32d00000-0000-4000-8000-000000000001', '32c00000-0000-4000-8000-000000000001', 'Otra vez igual')$q$) = '23505');
reset role;
select pg_temp.check('auditoría', (select count(*) = 4 from pascaldent.audit_log where clinic_id = '32a00000-0000-4000-8000-00000000000a' and action in ('historia.imagen', 'historia.imagen_anular')));
select pg_temp.check('la copia lleva el original y no la miniatura', (select count(*) filter (where name like '%1.jpg') = 1 and count(*) filter (where name like '%-mini.jpg') = 0 from pascaldent.pending_file_backups(500) where bucket_id = 'pascaldent-imagenes'));

-- Función apagada: solo el dueño alcanza los archivos (para su descarga). Solo consulta: se ve, no se sube.
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values ('32a00000-0000-4000-8000-00000000000a', 'imagenes', false);
set local role authenticated;
select pg_temp.soy(3);
select pg_temp.check('apagada, el odontólogo no ve ni sube', (select count(*) = 0 from pascaldent.clinical_images) and (select count(*) = 0 from storage.objects where bucket_id = 'pascaldent-imagenes') and pg_temp.subir(:'carpeta' || '6.jpg') = '42501');
select pg_temp.soy(1);
select pascaldent.start_data_download();
select pg_temp.check('apagada, el dueño descarga las suyas', jsonb_array_length(pascaldent.data_download_page('clinical_images') -> 'filas') = 3 and jsonb_array_length(pascaldent.data_download_page('clinical_image_voids') -> 'filas') = 1
  and (select count(*) >= 2 from storage.objects where bucket_id = 'pascaldent-imagenes'));
reset role;
delete from pascaldent.clinic_features where clinic_id = '32a00000-0000-4000-8000-00000000000a';
set local role authenticated;
select pg_temp.soy(8); select pascaldent.set_subscription('32a00000-0000-4000-8000-00000000000a', pascaldent.hoy_co() - 40, 5, 'vencida');
select pg_temp.soy(3);
select pg_temp.check('en solo consulta se ve y no se sube', (select count(*) = 3 from pascaldent.clinical_images) and pg_temp.subir(:'carpeta' || '7.jpg') = '42501' and pg_temp.registrar(2, 'pdf') like '42501%');
reset role;
rollback;
