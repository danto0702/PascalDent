-- Prueba de evoluciones (CIE-10 y CUPS), recetas y anulación: inmutabilidad, roles, aislamiento, features, auditoría y consecutivo.
\set ON_ERROR_STOP on
begin;

create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FALLA: %', label; end if;
  raise notice 'OK: %', label;
end $$;

create function pg_temp.err(sql text) returns text language plpgsql as $$
declare v_hint text;
begin
  execute sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_hint = pg_exception_hint;
  return sqlstate || coalesce(':' || nullif(v_hint, ''), '');
end $$;

create function pg_temp.como(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid)::text, true);
end $$;

insert into auth.users (id, email) values
  ('c1000000-0000-0000-0000-000000000001', 'owner-k@test'),
  ('c1000000-0000-0000-0000-000000000002', 'prof-k@test'),
  ('c1000000-0000-0000-0000-000000000003', 'asist-k@test'),
  ('c1000000-0000-0000-0000-000000000004', 'recep-k@test'),
  ('c1000000-0000-0000-0000-000000000005', 'caja-k@test'),
  ('c1000000-0000-0000-0000-000000000006', 'plat@test'),
  ('d1000000-0000-0000-0000-000000000001', 'owner-l@test');
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select 'c0c0c0c0-0000-0000-0000-00000000000c', 'Clínica K', 'clinica-k', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select 'd0d0d0d0-0000-0000-0000-00000000000d', 'Clínica L', 'clinica-l', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select u.uid::uuid, u.clinic::uuid, r.id, u.nombre
from (values
  ('c1000000-0000-0000-0000-000000000001', 'c0c0c0c0-0000-0000-0000-00000000000c', 'owner', 'Dueño K'),
  ('c1000000-0000-0000-0000-000000000002', 'c0c0c0c0-0000-0000-0000-00000000000c', 'profesional', 'Dra. K'),
  ('c1000000-0000-0000-0000-000000000003', 'c0c0c0c0-0000-0000-0000-00000000000c', 'asistente', 'Asistente K'),
  ('c1000000-0000-0000-0000-000000000004', 'c0c0c0c0-0000-0000-0000-00000000000c', 'recepcion', 'Recepción K'),
  ('c1000000-0000-0000-0000-000000000005', 'c0c0c0c0-0000-0000-0000-00000000000c', 'caja', 'Caja K'),
  ('d1000000-0000-0000-0000-000000000001', 'd0d0d0d0-0000-0000-0000-00000000000d', 'owner', 'Dueño L')) as u(uid, clinic, rol, nombre)
join pascaldent.roles r on r.code = u.rol and r.clinic_id is null;
insert into pascaldent.profiles (user_id, is_platform_admin, full_name) values ('c1000000-0000-0000-0000-000000000006', true, 'Plataforma');

insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos, telefono_movil) values
  ('c2000000-0000-0000-0000-000000000001', 'c0c0c0c0-0000-0000-0000-00000000000c', 'CC', '11111111', 'Ana', 'Pérez', '3001112233'),
  ('d2000000-0000-0000-0000-000000000001', 'd0d0d0d0-0000-0000-0000-00000000000d', 'CC', '33333333', 'Eva', 'Otra', '3003334455');


-- Catálogos de prueba (cargados por el super administrador; aquí con permisos de dueño de la tabla).
select pg_temp.check('CIE-10: el catálogo se entrega vacío', (select count(*) from pascaldent.cie10_catalog) = 0);
insert into pascaldent.cups_versions (id, resolucion, vigencia_desde, estado, cantidad, published_at) values ('c6000000-0000-0000-0000-000000000001', 'Res. prueba', '2026-01-01', 'vigente', 2, now());
-- Con el catálogo vacío se permite el texto libre.
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000002');
select pascaldent.create_clinical_evolution('c2000000-0000-0000-0000-000000000001',
  '{"formato":"soap","subjetivo":"Dolor","diagnosticos":[{"tipo":"principal","descripcion":"Caries de dentina (texto libre)"}],"procedimientos":[{"descripcion":"Resina (libre)","diente":26}]}'::jsonb) as ev0 \gset
select pg_temp.check('evolución con catálogos vacíos: diagnóstico y procedimiento en texto libre',
  (select count(*) from pascaldent.evolution_diagnoses) = 1 and (select count(*) from pascaldent.evolution_procedures where cups_codigo is null) = 1);
reset role;

insert into pascaldent.cie10_catalog (codigo, nombre, descripcion, capitulo, aplica_sexo, edad_min, edad_max, es_odontologico) values
  ('K021', 'CARIES DE LA DENTINA', 'CARIES DENTAL', 'Cap. XI', 3, 0, 999, true),
  ('K040', 'PULPITIS', 'ENFERMEDADES DE LA PULPA', 'Cap. XI', 3, 0, 999, true),
  ('A009', 'COLERA, NO ESPECIFICADO', 'COLERA', 'Cap. I', 3, 0, 999, false);
insert into pascaldent.cups_catalog (codigo, descripcion, es_odontologico, activo, version_id) values
  ('TST001', 'Obturación en resina, una superficie (prueba)', true, true, 'c6000000-0000-0000-0000-000000000001'),
  ('TST002', 'Extracción dental simple (prueba)', true, true, 'c6000000-0000-0000-0000-000000000001'),
  ('TST003', 'Consulta de cardiología (prueba)', false, true, 'c6000000-0000-0000-0000-000000000001');
update pascaldent.professionals set registro_profesional = 'RM-1234' where false;
insert into pascaldent.professionals (id, clinic_id, profile_id, nombre, registro_profesional)
values ('c7000000-0000-0000-0000-000000000001', 'c0c0c0c0-0000-0000-0000-00000000000c', 'c1000000-0000-0000-0000-000000000002', 'Dra. Karina', 'RM-1234');

-- ───────── Profesional escribe una evolución completa ─────────
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000002');
select pg_temp.check('CIE-10: búsqueda por código con o sin punto', (select array_agg(codigo) from pascaldent.search_cie10('k02.1')) = array['K021']
  and (select array_agg(codigo) from pascaldent.search_cie10('k04')) = array['K040']);
select pg_temp.check('CIE-10: búsqueda por palabras sin tildes y odontológicos primero',
  (select array_agg(codigo) from pascaldent.search_cie10('caries dentina')) = array['K021']
  and (select codigo from pascaldent.search_cie10(null) limit 1) in ('K021', 'K040')
  and (select count(*) from pascaldent.search_cie10('colera', true)) = 0
  and (select count(*) from pascaldent.search_cie10('colera', false)) = 1);

select pascaldent.create_clinical_evolution('c2000000-0000-0000-0000-000000000001', $j$
  {"formato":"soap","subjetivo":"Dolor al frío","objetivo":"Caries profunda en 26","analisis":"Caries de dentina","plan_manejo":"Resina",
   "diagnosticos":[{"tipo":"principal","cie10_codigo":"K02.1"},{"tipo":"relacionado","cie10_codigo":"K040"}],
   "procedimientos":[{"cups_codigo":"tst001","diente":26,"cantidad":1,"observacion":"Oclusal"},{"cups_codigo":"TST002","cantidad":2}]}$j$::jsonb) as ev1 \gset
select pg_temp.check('evolución: se guarda con 2 diagnósticos y 2 procedimientos',
  (select count(*) from pascaldent.evolution_diagnoses where evolution_id = :'ev1'::uuid) = 2
  and (select count(*) from pascaldent.evolution_procedures where evolution_id = :'ev1'::uuid) = 2);
select pg_temp.check('evolución: la base toma el nombre CIE-10 y la descripción CUPS del catálogo (el cliente no los decide)',
  (select descripcion from pascaldent.evolution_diagnoses where evolution_id = :'ev1'::uuid and tipo = 'principal') = 'CARIES DE LA DENTINA'
  and (select descripcion from pascaldent.evolution_procedures where cups_codigo = 'TST001') = 'Obturación en resina, una superficie (prueba)'
  and (select cups_version_id from pascaldent.evolution_procedures where cups_codigo = 'TST001') = 'c6000000-0000-0000-0000-000000000001');
select pg_temp.check('evolución: guarda profesional y registro de ese momento',
  (select (profesional_nombre, profesional_registro, created_by) = ('Dra. Karina', 'RM-1234', 'c1000000-0000-0000-0000-000000000002'::uuid) from pascaldent.clinical_evolutions where id = :'ev1'::uuid));
select pg_temp.check('evolución: con el catálogo CIE-10 cargado el texto libre se rechaza',
  pg_temp.err($q$select pascaldent.create_clinical_evolution('c2000000-0000-0000-0000-000000000001', '{"formato":"libre","nota_libre":"x","diagnosticos":[{"tipo":"principal","descripcion":"libre"}]}'::jsonb)$q$) = '23514:cie10_requerido');
select pg_temp.check('evolución: con el catálogo CUPS cargado el procedimiento sin código se rechaza',
  pg_temp.err($q$select pascaldent.create_clinical_evolution('c2000000-0000-0000-0000-000000000001', '{"formato":"libre","nota_libre":"x","diagnosticos":[{"tipo":"principal","cie10_codigo":"K021"}],"procedimientos":[{"descripcion":"libre"}]}'::jsonb)$q$) = '23514:cups_requerido');
select pg_temp.check('evolución: un CUPS inexistente se rechaza',
  pg_temp.err($q$select pascaldent.create_clinical_evolution('c2000000-0000-0000-0000-000000000001', '{"formato":"libre","nota_libre":"x","diagnosticos":[{"tipo":"principal","cie10_codigo":"K021"}],"procedimientos":[{"cups_codigo":"ZZZ999"}]}'::jsonb)$q$) = '23514:cups_inactivo');
select pg_temp.check('evolución: exige diagnóstico principal',
  pg_temp.err($q$select pascaldent.create_clinical_evolution('c2000000-0000-0000-0000-000000000001', '{"formato":"libre","nota_libre":"x","diagnosticos":[{"tipo":"relacionado","cie10_codigo":"K021"}]}'::jsonb)$q$) = '23514:dx_principal');
select pg_temp.check('evolución: solo un diagnóstico principal',
  pg_temp.err($q$select pascaldent.create_clinical_evolution('c2000000-0000-0000-0000-000000000001', '{"formato":"libre","nota_libre":"x","diagnosticos":[{"tipo":"principal","cie10_codigo":"K021"},{"tipo":"principal","cie10_codigo":"K040"}]}'::jsonb)$q$) = '23505');
select pg_temp.check('evolución: SOAP sin contenido o libre sin nota se rechazan',
  pg_temp.err($q$select pascaldent.create_clinical_evolution('c2000000-0000-0000-0000-000000000001', '{"formato":"soap","diagnosticos":[{"tipo":"principal","cie10_codigo":"K021"}]}'::jsonb)$q$) = '23514'
  and pg_temp.err($q$select pascaldent.create_clinical_evolution('c2000000-0000-0000-0000-000000000001', '{"formato":"libre","diagnosticos":[{"tipo":"principal","cie10_codigo":"K021"}]}'::jsonb)$q$) = '23514');
select pg_temp.check('evolución: las rechazadas no dejaron nada a medias (transacción)', (select count(*) from pascaldent.clinical_evolutions) = 2);
select pg_temp.check('CUPS: el buscador cuenta los usos de las evoluciones', (select usos from pascaldent.search_cups('tst001') limit 1) = 1);

select pg_temp.check('inmutable: UPDATE de una evolución bloqueado', pg_temp.err($q$update pascaldent.clinical_evolutions set subjetivo = 'x'$q$) = '42501');
select pg_temp.check('inmutable: DELETE de un diagnóstico bloqueado', pg_temp.err($q$delete from pascaldent.evolution_diagnoses$q$) = '42501');
select pg_temp.check('inmutable: UPDATE de un procedimiento bloqueado', pg_temp.err($q$update pascaldent.evolution_procedures set cantidad = 9$q$) = '42501');
select pg_temp.check('inmutable: TRUNCATE bloqueado', pg_temp.err($q$truncate pascaldent.clinical_evolutions cascade$q$) in ('42501', '42501:'));

-- Nota aclaratoria sobre una evolución
insert into pascaldent.clinical_addenda (clinic_id, patient_id, record_id, target_table, target_id, texto)
select clinic_id, patient_id, record_id, 'clinical_evolutions', id, 'Corrección: el diente era el 27' from pascaldent.clinical_evolutions where id = :'ev1'::uuid;
select pg_temp.check('nota aclaratoria: se puede ligar a una evolución', (select count(*) from pascaldent.clinical_addenda where target_table = 'clinical_evolutions') = 1);

-- ───────── Recetas ─────────
select pascaldent.create_prescription('c2000000-0000-0000-0000-000000000001', jsonb_build_object('evolution_id', :'ev1', 'diagnostico', 'K021 Caries', 'indicaciones_generales', 'Tomar con comida',
  'items', jsonb_build_array(jsonb_build_object('medicamento', 'Ibuprofeno', 'presentacion', 'Tableta 400 mg', 'dosis', '1 tableta', 'frecuencia', 'cada 8 horas', 'via', 'Oral', 'duracion', '3 días', 'cantidad', '9 (nueve)', 'indicaciones', 'Con comida'),
                             jsonb_build_object('medicamento', 'Amoxicilina', 'dosis', '500 mg')))) as rx1 \gset
select pascaldent.create_prescription('c2000000-0000-0000-0000-000000000001', '{"items":[{"medicamento":"Acetaminofén"}]}'::jsonb) as rx2 \gset
select pg_temp.check('receta: consecutivo por clínica (1, 2) y datos del profesional',
  (select array_agg(consecutivo order by consecutivo) from pascaldent.prescriptions) = array[1, 2]
  and (select (profesional_nombre, profesional_registro, evolution_id) = ('Dra. Karina', 'RM-1234', :'ev1'::uuid) from pascaldent.prescriptions where id = :'rx1'::uuid));
select pg_temp.check('receta: 2 ítems con todos los campos', (select count(*) from pascaldent.prescription_items where prescription_id = :'rx1'::uuid) = 2
  and (select (via, duracion, cantidad) = ('Oral', '3 días', '9 (nueve)') from pascaldent.prescription_items where medicamento = 'Ibuprofeno'));
select pg_temp.check('receta: sin medicamentos se rechaza', pg_temp.err($q$select pascaldent.create_prescription('c2000000-0000-0000-0000-000000000001', '{"items":[]}'::jsonb)$q$) = '23514:sin_items');
select pg_temp.check('receta: no se edita ni se borra',
  pg_temp.err($q$update pascaldent.prescriptions set diagnostico = 'x'$q$) = '42501'
  and pg_temp.err($q$delete from pascaldent.prescription_items$q$) = '42501'
  and pg_temp.err($q$update pascaldent.prescription_items set dosis = 'x'$q$) = '42501');
insert into pascaldent.prescription_voids (clinic_id, patient_id, prescription_id, motivo)
select clinic_id, patient_id, id, 'Dosis equivocada' from pascaldent.prescriptions where id = :'rx2'::uuid;
select pg_temp.check('receta: se anula con motivo (otra fila), una sola vez',
  (select count(*) from pascaldent.prescription_voids) = 1
  and pg_temp.err($q$insert into pascaldent.prescription_voids (clinic_id, patient_id, prescription_id, motivo) select clinic_id, patient_id, id, 'Otra vez más' from pascaldent.prescriptions where consecutivo = 2$q$) = '23505'
  and pg_temp.err($q$insert into pascaldent.prescription_voids (clinic_id, patient_id, prescription_id, motivo) select clinic_id, patient_id, id, 'no' from pascaldent.prescriptions where consecutivo = 1$q$) = '23514');
select pg_temp.check('receta: la anulación es inmutable', pg_temp.err($q$delete from pascaldent.prescription_voids$q$) = '42501');
reset role;

-- ───────── Auditoría ─────────
select pg_temp.check('auditoría: evolución, diagnósticos, procedimientos, receta y anulación quedan en audit_log',
  (select count(*) from pascaldent.audit_log where action = 'historia.evolucion') = 2
  and (select count(*) from pascaldent.audit_log where action = 'historia.evolucion_dx') = 3
  and (select count(*) from pascaldent.audit_log where action = 'historia.evolucion_proc') = 3
  and (select count(*) from pascaldent.audit_log where action = 'historia.receta') = 2
  and (select count(*) from pascaldent.audit_log where action = 'historia.receta_item') = 3
  and (select count(*) from pascaldent.audit_log where action = 'historia.receta_anular') = 1
  and (select new_data ->> 'consecutivo' from pascaldent.audit_log where action = 'historia.receta' order by created_at, id limit 1) = '1');
select pg_temp.check('auditoría: no duplica el contenido clínico',
  not exists (select 1 from pascaldent.audit_log where action like 'historia.evolucion%' and (new_data::text ilike '%Dolor al frío%')));

-- ───────── Roles ─────────
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000003');   -- asistente: lee, no escribe
select pg_temp.check('asistente: lee evoluciones, diagnósticos, procedimientos y recetas',
  (select count(*) from pascaldent.clinical_evolutions) = 2 and (select count(*) from pascaldent.evolution_procedures) = 3 and (select count(*) from pascaldent.prescriptions) = 2);
select pg_temp.check('asistente: no escribe evoluciones ni recetas',
  pg_temp.err($q$select pascaldent.create_clinical_evolution('c2000000-0000-0000-0000-000000000001', '{"formato":"libre","nota_libre":"x","diagnosticos":[{"tipo":"principal","cie10_codigo":"K021"}]}'::jsonb)$q$) = '42501'
  and pg_temp.err($q$select pascaldent.create_prescription('c2000000-0000-0000-0000-000000000001', '{"items":[{"medicamento":"X"}]}'::jsonb)$q$) = '42501');
select pg_temp.como('c1000000-0000-0000-0000-000000000004');   -- recepción
select pg_temp.check('recepción: no lee evoluciones, diagnósticos, procedimientos, recetas ni sus ítems',
  (select count(*) from pascaldent.clinical_evolutions) = 0 and (select count(*) from pascaldent.evolution_diagnoses) = 0
  and (select count(*) from pascaldent.evolution_procedures) = 0 and (select count(*) from pascaldent.prescriptions) = 0
  and (select count(*) from pascaldent.prescription_items) = 0 and (select count(*) from pascaldent.prescription_voids) = 0);
select pg_temp.como('c1000000-0000-0000-0000-000000000005');   -- caja
select pg_temp.check('caja: tampoco', (select count(*) from pascaldent.clinical_evolutions) = 0 and (select count(*) from pascaldent.prescriptions) = 0);
select pg_temp.como('d1000000-0000-0000-0000-000000000001');   -- dueño de otra clínica
select pg_temp.check('aislamiento: otra clínica no ve nada', (select count(*) from pascaldent.clinical_evolutions) = 0 and (select count(*) from pascaldent.prescriptions) = 0
  and (select count(*) from pascaldent.evolution_procedures) = 0);
select pg_temp.check('aislamiento: otra clínica no puede escribir sobre el paciente ajeno',
  pg_temp.err($q$select pascaldent.create_clinical_evolution('c2000000-0000-0000-0000-000000000001', '{"formato":"libre","nota_libre":"x","diagnosticos":[{"tipo":"principal","cie10_codigo":"K021"}]}'::jsonb)$q$) <> 'ok');
select pg_temp.check('CIE-10: el dueño de una clínica no escribe el catálogo ni lo importa',
  pg_temp.err($q$insert into pascaldent.cie10_catalog (codigo, nombre) values ('Z999', 'x')$q$) = '42501'
  and pg_temp.err($q$select pascaldent.import_cie10('[{"codigo":"Z999","nombre":"x"}]'::jsonb)$q$) = '42501');
select pg_temp.como('c1000000-0000-0000-0000-000000000006');   -- super administrador
select pascaldent.import_cie10('[{"codigo":"k01.1","nombre":"DIENTES IMPACTADOS","habilitado":true,"aplica_sexo":3,"edad_min":0,"edad_max":999,"capitulo":"XI","es_odontologico":true},{"codigo":"K021","nombre":"CARIES DE LA DENTINA (v2)","habilitado":false}]'::jsonb) as imp \gset
select pg_temp.check('CIE-10: el super administrador importa por lote (código sin punto, upsert)',
  :imp = 2 and (select nombre from pascaldent.cie10_catalog where codigo = 'K011') = 'DIENTES IMPACTADOS'
  and (select activo from pascaldent.cie10_catalog where codigo = 'K021') = false
  and (select count(*) from pascaldent.audit_log where action = 'cie10.importar') = 1);
reset role;

-- ───────── Features: apagar un módulo lo bloquea en la base ─────────
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values ('c0c0c0c0-0000-0000-0000-00000000000c', 'recetas', false);
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000002');
select pg_temp.check('feature recetas apagada: no se lee ni se escribe receta, pero las evoluciones siguen',
  (select count(*) from pascaldent.prescriptions) = 0
  and pg_temp.err($q$select pascaldent.create_prescription('c2000000-0000-0000-0000-000000000001', '{"items":[{"medicamento":"X"}]}'::jsonb)$q$) = '42501'
  and (select count(*) from pascaldent.clinical_evolutions) = 2);
reset role;
delete from pascaldent.clinic_features where feature_code = 'recetas';
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values ('c0c0c0c0-0000-0000-0000-00000000000c', 'evoluciones', false);
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000002');
select pg_temp.check('feature evoluciones apagada: no se leen ni se escriben evoluciones, y recetas (que no depende de ellas) sigue',
  (select count(*) from pascaldent.clinical_evolutions) = 0 and (select count(*) from pascaldent.evolution_procedures) = 0
  and pg_temp.err($q$select pascaldent.create_clinical_evolution('c2000000-0000-0000-0000-000000000001', '{"formato":"libre","nota_libre":"x","diagnosticos":[{"tipo":"principal","cie10_codigo":"K040"}]}'::jsonb)$q$) = '42501'
  and (select count(*) from pascaldent.prescriptions) = 2);
reset role;
delete from pascaldent.clinic_features where feature_code = 'evoluciones';
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values ('c0c0c0c0-0000-0000-0000-00000000000c', 'historia_clinica', false);
set local role authenticated;
select pg_temp.como('c1000000-0000-0000-0000-000000000002');
select pg_temp.check('feature historia_clinica apagada: arrastra evoluciones, recetas y consentimientos (depends_on)',
  (select count(*) from pascaldent.clinical_evolutions) = 0 and (select count(*) from pascaldent.prescriptions) = 0 and (select count(*) from pascaldent.consent_templates) = 0);
reset role;
delete from pascaldent.clinic_features where feature_code = 'historia_clinica';

select pg_temp.check('features: recetas y consentimientos dependen de historia_clinica; evoluciones también',
  (select count(*) from pascaldent.features where code in ('evoluciones', 'recetas', 'consentimientos') and depends_on = '{historia_clinica}') = 3);
select pg_temp.check('RLS forzada en las tablas de evoluciones, recetas y CIE-10',
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'pascaldent' and c.relname in ('clinical_evolutions', 'evolution_diagnoses', 'evolution_procedures', 'prescriptions', 'prescription_items', 'prescription_voids', 'cie10_catalog')
     and c.relrowsecurity and c.relforcerowsecurity) = 7);

rollback;
