-- Envíos que no se duplican, consentimiento de menores y permiso comprobado una vez por consulta.
\set ON_ERROR_STOP on
begin;
create function pg_temp.check(n text, ok boolean) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FALLA: %', n; end if; raise notice 'OK: %', n; end $$;
create function pg_temp.err(q text) returns text language plpgsql as $$
declare h text; begin execute q; return 'ok'; exception when others then get stacked diagnostics h = pg_exception_hint; return sqlstate || coalesce(nullif(':' || h, ':'), ''); end $$;
create function pg_temp.soy(u int) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', '33000000-0000-4000-8000-00000000000' || u)::text, true) $$;

select pg_temp.check('ninguna regla pregunta el permiso fila por fila', not exists (select 1 from pg_policies where schemaname = 'pascaldent'
  and (coalesce(qual, '') || coalesce(with_check, '')) ~ '(feature_enabled|cobro_feature_ver)\(([a-z_]+\.)?clinic_id'));

insert into auth.users (id, email) select ('33000000-0000-4000-8000-00000000000' || n)::uuid, 'u' || n || '@corr' from generate_series(1, 5) n;
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code) select v.i::uuid, v.s, v.s, p.id, 'completo' from pascaldent.plans p,
  (values ('33a00000-0000-4000-8000-00000000000a', 'corr-a'), ('33b00000-0000-4000-8000-00000000000b', 'corr-b')) v(i, s) where p.code = 'premium';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select ('33000000-0000-4000-8000-00000000000' || v.u)::uuid, v.c::uuid, r.id, 'Persona ' || v.u from (values (1, '33a00000-0000-4000-8000-00000000000a', 'owner'),
  (3, '33a00000-0000-4000-8000-00000000000a', 'profesional'), (4, '33a00000-0000-4000-8000-00000000000a', 'recepcion'), (5, '33b00000-0000-4000-8000-00000000000b', 'owner'))
  v(u, c, r) join pascaldent.roles r on r.code = v.r and r.clinic_id is null;
insert into pascaldent.patients (id, clinic_id, nombres, apellidos, tipo_documento, numero_documento, fecha_nacimiento) values
  ('33d00000-0000-4000-8000-000000000001', '33a00000-0000-4000-8000-00000000000a', 'Adulta', 'Prueba', 'CC', '330001', (pascaldent.hoy_co() - interval '18 years')::date),
  ('33d00000-0000-4000-8000-000000000002', '33a00000-0000-4000-8000-00000000000a', 'Menor', 'Prueba', 'TI', '330002', (pascaldent.hoy_co() - interval '18 years')::date + 1),
  ('33d00000-0000-4000-8000-000000000003', '33a00000-0000-4000-8000-00000000000a', 'Sin fecha', 'Prueba', 'RC', '330003', null);
insert into pascaldent.services (clinic_id, nombre, precio_base) values ('33a00000-0000-4000-8000-00000000000a', 'Limpieza corr', 50000);
insert into pascaldent.cie10_catalog (codigo, nombre, activo) values ('K021', 'Caries de la dentina', true) on conflict (codigo) do nothing;

set local role authenticated;
select pg_temp.soy(3);
\set ev '''{"llave":"llave-evolucion-1","formato":"libre","nota_libre":"Control","diagnosticos":[{"tipo":"principal","cie10_codigo":"K021"}]}'''
\set ev2 '''{"llave":"llave-evolucion-1","formato":"libre","nota_libre":"Control corregido","diagnosticos":[{"tipo":"principal","cie10_codigo":"K021"}]}'''
\set ev0 '''{"formato":"libre","nota_libre":"Control","diagnosticos":[{"tipo":"principal","cie10_codigo":"K021"}]}'''
\set rx '''{"llave":"llave-receta-0001","items":[{"medicamento":"Ibuprofeno"}]}'''
\set pa '''33d00000-0000-4000-8000-000000000001'''
select pascaldent.create_clinical_evolution(:pa, :ev) as uno \gset
select pascaldent.create_clinical_evolution(:pa, :ev) as dos \gset
select pg_temp.check('la misma evolución dos veces queda una', :'uno' = :'dos' and (select count(*) = 1 from pascaldent.clinical_evolutions));
select pg_temp.check('con sus diagnósticos sin repetir', (select count(*) = 1 from pascaldent.evolution_diagnoses));
select pg_temp.check('misma llave con otro texto: avisa', pg_temp.err(format('select pascaldent.create_clinical_evolution(%L, %L)', :pa, :ev2)) = '23514:envio_distinto');
select pg_temp.check('misma llave en otro paciente: avisa', pg_temp.err(format('select pascaldent.create_clinical_evolution(%L, %L)', '33d00000-0000-4000-8000-000000000002', :ev)) = '23514:envio_distinto');
select pascaldent.create_clinical_evolution(:pa, :ev0) as uno \gset
select pascaldent.create_clinical_evolution(:pa, :ev0) as dos \gset
select pg_temp.check('sin llave funciona como antes', :'uno' <> :'dos' and (select count(*) = 3 from pascaldent.clinical_evolutions));
select pascaldent.create_prescription(:pa, :rx) as uno \gset
select pascaldent.create_prescription(:pa, :rx) as dos \gset
select pg_temp.check('la misma receta dos veces queda una', :'uno' = :'dos' and (select count(*) = 1 from pascaldent.prescriptions) and (select count(*) = 1 from pascaldent.prescription_items));
select pg_temp.check('un envío que falla no gasta la llave', pg_temp.err(format('select pascaldent.create_prescription(%L, %L)', :pa, '{"llave":"llave-receta-0002","items":[]}')) = '23514:sin_items'
  and pascaldent.create_prescription(:pa, '{"llave":"llave-receta-0002","items":[{"medicamento":"Otro"}]}') is not null);
select pg_temp.check('nadie lee ni escribe la tabla de envíos', pg_temp.err('select 1 from pascaldent.envios_unicos') = '42501' and pg_temp.err('delete from pascaldent.envios_unicos') = '42501');
select pg_temp.soy(4);
select pg_temp.check('recepción no escribe evoluciones ni con una llave usada', pg_temp.err(format('select pascaldent.create_clinical_evolution(%L, %L)', :pa, :ev)) like '42501%');
select pg_temp.soy(1);
create function pg_temp.plan() returns uuid language sql as $$ select pascaldent.create_treatment_plan('33d00000-0000-4000-8000-000000000001',
  jsonb_build_object('llave', 'llave-presupuesto', 'items', jsonb_build_array(jsonb_build_object('service_id', (select id from pascaldent.services where nombre = 'Limpieza corr'), 'cantidad', 1)))) $$;
select pg_temp.plan() as uno \gset
select pg_temp.plan() as dos \gset
select pg_temp.check('el mismo presupuesto dos veces queda uno', :'uno' = :'dos' and (select count(*) = 1 and max(numero) = 1 from pascaldent.treatment_plans) and (select count(*) = 1 from pascaldent.treatment_plan_items));

-- Menores.
select pg_temp.soy(3);
create function pg_temp.firma(p int, p_tipo text, p_motivo text) returns text language sql as $$
  select pg_temp.err(format('insert into pascaldent.patient_consents (clinic_id, patient_id, record_id, template_codigo, template_titulo, template_version, texto_snapshot, firmante_tipo, firmante_nombre, firmante_documento, firmante_parentesco, firmante_motivo_menor, firma_paciente_path, firma_paciente_sha256)
    values (%L, %L, pascaldent.open_clinical_record(%L), %L, %L, 1, %L, %L, %L, %L, %L, %L, %L, %L)', '33a00000-0000-4000-8000-00000000000a', '33d00000-0000-4000-8000-00000000000' || p, '33d00000-0000-4000-8000-00000000000' || p,
    'x', 'Consentimiento', repeat('texto ', 10), p_tipo, 'Quien Firma', '12345', case when p_tipo = 'representante' then 'Madre' end, p_motivo, '33a00000-0000-4000-8000-00000000000a/f.png', repeat('a', 64))) $$;
select pg_temp.check('quien cumple 18 hoy firma', pg_temp.firma(1, 'paciente', null) = 'ok');
select pg_temp.check('quien los cumple mañana no firma sin motivo', pg_temp.firma(2, 'paciente', null) = '23514:menor_sin_motivo');
select pg_temp.check('sin fecha de nacimiento decide el documento', pg_temp.firma(3, 'paciente', null) = '23514:menor_sin_motivo');
select pg_temp.check('el motivo no puede ser un espacio', pg_temp.firma(2, 'paciente', '          ') like '23514%');
select pg_temp.check('firma su representante, o el menor con motivo', pg_temp.firma(2, 'representante', null) = 'ok' and pg_temp.firma(2, 'paciente', 'Adolescente, decide sobre su tratamiento') = 'ok');

-- Las reglas siguen iguales: cada clínica ve lo suyo y apagar el módulo lo cierra.
select pg_temp.check('ve sus pacientes', (select count(*) = 3 from pascaldent.patients));
select pg_temp.soy(5);
select pg_temp.check('la otra clínica no ve nada ni escribe aquí', (select count(*) = 0 from pascaldent.patients) and (select count(*) = 0 from pascaldent.clinical_evolutions) and (select count(*) = 0 from pascaldent.treatment_plans)
  and pg_temp.err($q$insert into pascaldent.patients (clinic_id, nombres, apellidos, tipo_documento, numero_documento) values ('33a00000-0000-4000-8000-00000000000a', 'X', 'Y', 'CC', '339999')$q$) = '42501');
reset role;
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values ('33a00000-0000-4000-8000-00000000000a', 'pacientes', false)
  on conflict (clinic_id, feature_code) do update set enabled = false;
set local role authenticated;
select pg_temp.soy(3);
select pg_temp.check('con el módulo apagado no ve pacientes', (select count(*) = 0 from pascaldent.patients));
rollback;
