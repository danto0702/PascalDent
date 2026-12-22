-- Prueba de los documentos RIPS (F4-2b): aislamiento, roles, feature, valores sugeridos, unicidad, transiciones, congelado,
-- anulación y plazo con festivos. TODOS los códigos de aquí son ficticios, salvo «04» (pago por evento), que la función usa.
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

\set G 'a6000000-0000-0000-0000-00000000000a'
\set H 'b6000000-0000-0000-0000-00000000000b'
\set OWNER 'a6100000-0000-0000-0000-000000000001'
\set ADMIN 'a6100000-0000-0000-0000-000000000002'
\set PROF 'a6100000-0000-0000-0000-000000000003'
\set RECEP 'a6100000-0000-0000-0000-000000000004'
\set OWNERH 'b6100000-0000-0000-0000-000000000001'
\set BG 'a6200000-0000-0000-0000-000000000001'
\set BH 'b6200000-0000-0000-0000-000000000001'
\set PRG 'a6300000-0000-0000-0000-000000000001'
\set P1 'a6400000-0000-0000-0000-000000000001'
\set P2 'a6400000-0000-0000-0000-000000000002'
\set SV 'a6500000-0000-0000-0000-000000000001'

insert into auth.users (id, email) values
  (:'OWNER', 'owner-r@test'), (:'ADMIN', 'admin-r@test'), (:'PROF', 'prof-r@test'), (:'RECEP', 'recep-r@test'), (:'OWNERH', 'owner-rh@test');
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select x.id::uuid, x.n, x.s, p.id, 'completo' from (values (:'G', 'Clínica R', 'clinica-r'), (:'H', 'Clínica S', 'clinica-s')) x(id, n, s),
  pascaldent.plans p where p.code = 'premium';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select u.uid::uuid, u.clinic::uuid, r.id, u.nombre
from (values (:'OWNER', :'G', 'owner', 'Dueño'), (:'ADMIN', :'G', 'admin', 'Admin'), (:'PROF', :'G', 'profesional', 'Dra. R'),
             (:'RECEP', :'G', 'recepcion', 'Recepción'), (:'OWNERH', :'H', 'owner', 'Dueño S')) as u(uid, clinic, rol, nombre)
join pascaldent.roles r on r.code = u.rol and r.clinic_id is null;
insert into pascaldent.branches (id, clinic_id, name) values (:'BG', :'G', 'Sede R'), (:'BH', :'H', 'Sede S');
insert into pascaldent.professionals (id, clinic_id, profile_id, nombre) values (:'PRG', :'G', :'PROF', 'Dra. R');
insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos) values
  (:'P1', :'G', 'CC', '96111111', 'Ana', 'Erre'), (:'P2', :'G', 'CC', '96222222', 'Beto', 'Erre');

-- Tablas de referencia ficticias (se escriben directo: la carga real ya se prueba en 15).
insert into pascaldent.rips_ref_values (table_code, codigo, nombre, extra) values
  ('CUPSRips', '000001', 'Consulta ficticia', '{"Extra_I:UsoCodigoCUP":"AC"}'),
  ('CUPSRips', '000002', 'Procedimiento ficticio', '{"Extra_I:UsoCodigoCUP":"AP"}'),
  ('CUPSRips', '000003', 'Otro servicio ficticio', '{"Extra_I:UsoCodigoCUP":"AT"}'),
  ('conceptoRecaudo', 'Z9', 'NO APLICA', '{}'), ('modalidadPago', '04', 'Pago por evento', '{}'), ('modalidadPago', 'Z1', 'Otra', '{}'),
  ('coberturaPlan', 'Z1', 'Cobertura ficticia', '{}');
update pascaldent.rips_ref_tables set cargada_en = now() where code in ('CUPSRips', 'conceptoRecaudo', 'modalidadPago', 'coberturaPlan');
insert into pascaldent.cups_versions (id, resolucion, vigencia_desde, estado, cantidad, published_at)
  values ('a6600000-0000-0000-0000-000000000001', 'Res. prueba', '2026-01-01', 'vigente', 3, now());
insert into pascaldent.cups_catalog (codigo, descripcion, es_odontologico, activo, version_id) values
  ('000001', 'Consulta ficticia', true, true, 'a6600000-0000-0000-0000-000000000001'),
  ('000002', 'Procedimiento ficticio', true, true, 'a6600000-0000-0000-0000-000000000001'),
  ('000003', 'Otro servicio ficticio', true, true, 'a6600000-0000-0000-0000-000000000001');
insert into pascaldent.services (id, clinic_id, nombre, cups_codigo, precio_base) values (:'SV', :'G', 'Procedimiento R', '000002', 100001);

select pg_temp.check('las tablas de documentos tienen RLS forzada y clinic_id',
  (select bool_and(relrowsecurity and relforcerowsecurity) from pg_class where oid in ('pascaldent.rips_documents'::regclass,
   'pascaldent.rips_lines'::regclass, 'pascaldent.rips_document_patients'::regclass, 'pascaldent.rips_document_counters'::regclass))
  and (select count(distinct table_name) from information_schema.columns where table_schema = 'pascaldent' and column_name = 'clinic_id'
       and table_name in ('rips_documents', 'rips_lines', 'rips_document_patients', 'rips_document_counters')) = 4);

-- ───────── Plazo: 22 días hábiles ─────────
select pg_temp.check('plazo con Semana Santa y 1 de mayo', pascaldent.rips_plazo('2026-04-01') = '2026-05-06');
select pg_temp.check('plazo en un año sin festivos cargados (2028, calculados: Reyes el 10 de enero)', pascaldent.rips_plazo('2027-12-24') = '2028-01-26');
select pg_temp.check('días restantes: antes, el último día y vencido',
  pascaldent.rips_dias_restantes('2026-04-01', '2026-05-04') = 2 and pascaldent.rips_dias_restantes('2026-04-01', '2026-05-06') = 0
  and pascaldent.rips_dias_restantes('2026-04-01', '2026-05-07') = -1 and pascaldent.rips_dias_restantes('2026-04-01', '2026-05-09') = -2);

-- ───────── Atenciones y un presupuesto realizado ─────────
set local role authenticated;
select pg_temp.como(:'PROF');
select pascaldent.create_clinical_evolution(:'P1', '{"formato":"libre","nota_libre":"Ficticia","diagnosticos":[{"tipo":"principal","descripcion":"Dx"}],
  "procedimientos":[{"cups_codigo":"000001"},{"cups_codigo":"000002","diente":11},{"cups_codigo":"000002","diente":12,"cantidad":3},{"cups_codigo":"000003"}]}'::jsonb);
select pascaldent.create_clinical_evolution(:'P2', '{"formato":"libre","nota_libre":"Ficticia","diagnosticos":[{"tipo":"principal","descripcion":"Dx"}],
  "procedimientos":[{"cups_codigo":"000002","diente":21}]}'::jsonb);
select pg_temp.como(:'OWNER');
select pascaldent.create_treatment_plan(:'P1', format('{"items":[{"service_id":"%s","cantidad":1,"diente":11},{"service_id":"%s","cantidad":3,"diente":12}]}', :'SV', :'SV')::jsonb) as plan \gset
select pascaldent.accept_treatment_plan(:'plan', jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(:'plan')));
select pascaldent.mark_plan_item_done(id) from pascaldent.treatment_plan_items where plan_id = :'plan';

reset role;
select id as pc from pascaldent.evolution_procedures where patient_id = :'P1' and cups_codigo = '000001' \gset
select id as pp from pascaldent.evolution_procedures where patient_id = :'P1' and diente = 11 \gset
select id as pt from pascaldent.evolution_procedures where patient_id = :'P1' and diente = 12 \gset
select id as po from pascaldent.evolution_procedures where patient_id = :'P1' and cups_codigo = '000003' \gset
select id as p2 from pascaldent.evolution_procedures where patient_id = :'P2' \gset
select format('{"branch_id":"%s","cobertura_plan":"Z1","modalidad_pago":"04","num_factura":"FV-1","fecha_factura":"%s","total_factura":200002,"periodo_desde":"%s","periodo_hasta":"%s"}',
  :'BG', pascaldent.hoy_co(), pascaldent.hoy_co(), pascaldent.hoy_co()) as enc, pascaldent.hoy_co() as hoy \gset
set local role authenticated;

-- ───────── Roles, clínica y feature ─────────
select pg_temp.como(:'RECEP');
select pg_temp.check('recepción no lista atenciones ni crea RIPS',
  pg_temp.err(format('select * from pascaldent.rips_candidates(%L, %L)', :'hoy', :'hoy')) like '42501%'
  and pg_temp.err(format($q$select pascaldent.rips_create_draft(%L::jsonb, array[%L]::uuid[])$q$, :'enc', :'pc')) like '42501%');
select pg_temp.como(:'PROF');
select pg_temp.check('el profesional no crea RIPS', pg_temp.err(format($q$select pascaldent.rips_create_draft(%L::jsonb, array[%L]::uuid[])$q$, :'enc', :'pc')) like '42501%');
select pg_temp.como(:'OWNERH');
select pg_temp.check('otra clínica no ve ni usa las atenciones',
  (select count(*) from pascaldent.rips_candidates(:'hoy', :'hoy')) = 0
  and pg_temp.err(format($q$select pascaldent.rips_create_draft(%L::jsonb, array[%L]::uuid[])$q$, replace(:'enc', :'BG', :'BH'), :'pc')) = '23503:no_existe');
select pg_temp.como(:'ADMIN');
select pg_temp.check('el administrador ve 5 atenciones, con el uso de cada código',
  (select count(*) from pascaldent.rips_candidates(:'hoy', :'hoy')) = 5
  and (select count(*) from pascaldent.rips_candidates(:'hoy', :'hoy') where uso = 'AT') = 1
  and (select count(*) from pascaldent.rips_candidates(:'hoy', :'hoy', null, :'P2')) = 1);
select pg_temp.check('no hay escritura directa',
  pg_temp.err($q$insert into pascaldent.rips_documents (clinic_id) values (gen_random_uuid())$q$) = '42501'
  and pg_temp.err($q$update pascaldent.rips_lines set vr_servicio = 1$q$) = '42501');
select pg_temp.check('«otros servicios» todavía no se soporta',
  pg_temp.err(format($q$select pascaldent.rips_create_draft(%L::jsonb, array[%L]::uuid[])$q$, :'enc', :'po')) = '23514:otros_servicios');

select pascaldent.rips_create_draft(:'enc'::jsonb, array[:'pc', :'pp', :'pt']::uuid[]) as d1 \gset
select pg_temp.check('consecutivo 1, particular y borrador',
  (select numero = 1 and pagador = 'particular' and estado = 'borrador' from pascaldent.rips_documents where id = :'d1'));
select pg_temp.check('tipo de cada línea según CUPSRips y una línea por unidad',
  (select count(*) from pascaldent.rips_lines where document_id = :'d1') = 5
  and (select count(*) from pascaldent.rips_lines where document_id = :'d1' and tipo = 'consulta') = 1
  and (select array_agg(unidad order by unidad) from pascaldent.rips_lines where procedure_id = :'pt') = '{1,2,3}');
select pg_temp.check('valor sugerido del presupuesto, repartido sin perder pesos; sin ítem queda en 0',
  (select vr_servicio from pascaldent.rips_lines where procedure_id = :'pp') = 100001
  and (select array_agg(vr_servicio order by unidad) from pascaldent.rips_lines where procedure_id = :'pt') = '{100001,100001,100001}'
  and (select vr_servicio from pascaldent.rips_lines where procedure_id = :'pc') = 0);
select pg_temp.check('concepto «no aplica» tomado de la tabla', (select bool_and(concepto_recaudo = 'Z9' and valor_moderador = 0) from pascaldent.rips_lines where document_id = :'d1'));
select pg_temp.check('una atención no va en dos RIPS',
  pg_temp.err(format($q$select pascaldent.rips_create_draft(%L::jsonb, array[%L]::uuid[])$q$, replace(:'enc', 'FV-1', 'FV-2'), :'pp')) = '23505:ya_incluida'
  and (select count(*) from pascaldent.rips_candidates(:'hoy', :'hoy')) = 2);
select pg_temp.check('una factura no tiene dos RIPS vigentes',
  pg_temp.err(format($q$select pascaldent.rips_create_draft(%L::jsonb, array[%L]::uuid[])$q$, replace(:'enc', 'FV-1', 'fv-1'), :'p2')) like '23505%');

-- ───────── Edición ─────────
select id as l1 from pascaldent.rips_lines where procedure_id = :'pc' \gset
select id as l3 from pascaldent.rips_lines where procedure_id = :'pt' and unidad = 3 \gset
select pascaldent.rips_update_line(:'l1', '{"vr_servicio":"5000","dx_principal":"a00.0","autorizacion":" 123 "}'::jsonb);
select pg_temp.check('editar línea normaliza y sube la revisión',
  (select vr_servicio = 5000 and dx_principal = 'A000' and autorizacion = '123' from pascaldent.rips_lines where id = :'l1')
  and (select revision = 2 from pascaldent.rips_documents where id = :'d1'));
select pg_temp.check('no se editan campos de otro tipo', pg_temp.err(format($q$select pascaldent.rips_update_line(%L, '{"cups":"000001"}')$q$, :'l1')) = '23514:campo_no_editable');
select pascaldent.rips_set_patient(:'d1', :'P1', '{"incapacidad":true,"registro_siras":"abc"}'::jsonb);
select pg_temp.check('datos del paciente en el documento', (select incapacidad and registro_siras = 'abc' from pascaldent.rips_document_patients where document_id = :'d1'));
select pascaldent.rips_remove_line(:'l3');
select pg_temp.check('quitar línea de un borrador', (select count(*) from pascaldent.rips_lines where document_id = :'d1') = 4);
select pg_temp.como(:'OWNERH');
select pg_temp.check('otra clínica no ve ni toca el documento',
  (select count(*) from pascaldent.rips_documents) = 0 and (select count(*) from pascaldent.rips_lines) = 0
  and pg_temp.err(format($q$select pascaldent.rips_update_line(%L, '{}')$q$, :'l1')) = '23503:no_existe'
  and pg_temp.err(format($q$select pascaldent.rips_annul(%L, 'motivo ajeno')$q$, :'d1')) = '23503:no_existe');
select pg_temp.como(:'RECEP');
select pg_temp.check('recepción no lee los documentos (tienen datos clínicos)',
  (select count(*) from pascaldent.rips_documents) = 0 and (select count(*) from pascaldent.rips_lines) = 0 and (select count(*) from pascaldent.rips_document_patients) = 0);

-- ───────── Generar, congelar, rechazar, aprobar, radicar ─────────
select pg_temp.como(:'OWNER');
select pg_temp.check('generar exige la revisión vigente y el mismo número de factura',
  pg_temp.err(format($q$select pascaldent.rips_mark_generated(%L, '{"numFactura":"FV-1"}', 1)$q$, :'d1')) = '23514:revision_cambiada'
  and pg_temp.err(format($q$select pascaldent.rips_mark_generated(%L, '{"numFactura":"X"}', 4)$q$, :'d1')) = '23514:json_invalido'
  and pg_temp.err(format($q$select pascaldent.rips_register_result(%L, repeat('a', 96))$q$, :'d1')) = '23514:transicion_invalida');
select pascaldent.rips_mark_generated(:'d1', '{"numFactura":"FV-1"}', 4) as sha \gset
select pg_temp.check('generado guarda el archivo y su huella',
  (select estado = 'generado' and sha256 = :'sha' and sha256 = encode(sha256(convert_to(json_texto, 'UTF8')), 'hex') from pascaldent.rips_documents where id = :'d1'));
select pg_temp.check('generado está congelado',
  pg_temp.err(format($q$select pascaldent.rips_update_line(%L, '{"vr_servicio":"1"}')$q$, :'l1')) = '23514:transicion_invalida'
  and pg_temp.err(format($q$select pascaldent.rips_remove_line(%L)$q$, :'l1')) = '23514:transicion_invalida'
  and pg_temp.err(format($q$select pascaldent.rips_save_header(%L, %L)$q$, :'d1', :'enc')) = '23514:transicion_invalida');
reset role;
select pg_temp.check('ni el propietario de la base cambia líneas ni borra documentos',
  pg_temp.err(format($q$update pascaldent.rips_lines set vr_servicio = 1 where id = %L$q$, :'l1')) = '42501:rips_congelado'
  and pg_temp.err(format($q$delete from pascaldent.rips_lines where id = %L$q$, :'l1')) = '42501:rips_congelado'
  and pg_temp.err(format($q$update pascaldent.rips_documents set total_factura = 1 where id = %L$q$, :'d1')) = '42501:rips_congelado'
  and pg_temp.err(format($q$delete from pascaldent.rips_documents where id = %L$q$, :'d1')) like '42501%');
set local role authenticated;
select pascaldent.rips_register_result(:'d1', null, 'Rechazado ficticio');
select pg_temp.check('sin CUV queda rechazado', (select estado = 'rechazado' and cuv is null and respuesta = 'Rechazado ficticio' from pascaldent.rips_documents where id = :'d1'));
select pascaldent.rips_back_to_draft(:'d1');
select pg_temp.check('vuelve a borrador sin el archivo anterior', (select estado = 'borrador' and json_texto is null and sha256 is null from pascaldent.rips_documents where id = :'d1'));
select revision as rev from pascaldent.rips_documents where id = :'d1' \gset
select pascaldent.rips_mark_generated(:'d1', '{"numFactura":"FV-1"}', :rev);
select pg_temp.check('aprobar exige un CUV con forma', pg_temp.err(format($q$select pascaldent.rips_register_result(%L, 'corto')$q$, :'d1')) = '23514:cuv_invalido'
  and pg_temp.err(format($q$select pascaldent.rips_register_result(%L, null, null)$q$, :'d1')) = '23514:sin_respuesta'
  and pg_temp.err(format($q$select pascaldent.rips_radicar(%L)$q$, :'d1')) = '23514:transicion_invalida');
select pascaldent.rips_register_result(:'d1', repeat('a', 96), '{"ResultState":true}');
select pg_temp.check('aprobado no se modifica ni vuelve a borrador',
  (select estado = 'aprobado' and cuv_en is not null from pascaldent.rips_documents where id = :'d1')
  and pg_temp.err(format($q$select pascaldent.rips_back_to_draft(%L)$q$, :'d1')) = '23514:transicion_invalida'
  and pg_temp.err(format($q$select pascaldent.rips_register_result(%L, repeat('b', 96))$q$, :'d1')) = '23514:transicion_invalida');
select pascaldent.rips_radicar(:'d1');
select pg_temp.check('radicar una sola vez',
  (select radicado_en is not null from pascaldent.rips_documents where id = :'d1')
  and pg_temp.err(format($q$select pascaldent.rips_radicar(%L)$q$, :'d1')) = '23514:ya_radicado');
select pg_temp.check('campos calculados del plazo',
  (select pascaldent.limite_radicacion(d) = pascaldent.rips_plazo(d.fecha_factura) and pascaldent.dias_restantes(d) > 0 from pascaldent.rips_documents d where id = :'d1'));

-- ───────── Anular ─────────
select pg_temp.check('anular exige motivo', pg_temp.err(format($q$select pascaldent.rips_annul(%L, 'x')$q$, :'d1')) = '23514:motivo_requerido');
select pascaldent.rips_annul(:'d1', 'Factura anulada en el otro programa');
select pg_temp.check('anulado conserva las líneas y libera las atenciones y la factura',
  (select estado = 'anulado' from pascaldent.rips_documents where id = :'d1')
  and (select count(*) from pascaldent.rips_lines where document_id = :'d1' and not vigente) = 4
  and (select count(*) from pascaldent.rips_candidates(:'hoy', :'hoy')) = 5);
select pg_temp.check('anulado no cambia', pg_temp.err(format($q$select pascaldent.rips_annul(%L, 'otra vez')$q$, :'d1')) = '23514:transicion_invalida');
select pascaldent.rips_create_draft(:'enc'::jsonb, array[:'pp', :'p2']::uuid[]) as d2 \gset
select pg_temp.check('se puede volver a incluir; el valor se vuelve a sugerir y el consecutivo avanza',
  (select numero = 2 from pascaldent.rips_documents where id = :'d2')
  and (select vr_servicio = 100001 from pascaldent.rips_lines where document_id = :'d2' and procedure_id = :'pp'));
select pascaldent.rips_annul(:'d2', 'Prueba de modalidad');
select pascaldent.rips_create_draft(replace(:'enc', '"04"', '"Z1"')::jsonb, array[:'pp']::uuid[]) as d3 \gset
select pg_temp.check('si no es pago por evento no se sugiere valor', (select vr_servicio = 0 and plan_item_id is null from pascaldent.rips_lines where document_id = :'d3'));

-- Dos atenciones iguales el mismo día y un solo ítem realizado: no se adivina cuál es.
select pg_temp.como(:'PROF');
select pascaldent.create_clinical_evolution(:'P2', '{"formato":"libre","nota_libre":"Ficticia","diagnosticos":[{"tipo":"principal","descripcion":"Dx"}],
  "procedimientos":[{"cups_codigo":"000002","diente":31},{"cups_codigo":"000002","diente":31}]}'::jsonb);
select pg_temp.como(:'OWNER');
select pascaldent.create_treatment_plan(:'P2', format('{"items":[{"service_id":"%s","cantidad":1,"diente":31}]}', :'SV')::jsonb) as plan2 \gset
select pascaldent.accept_treatment_plan(:'plan2', jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(:'plan2')));
select pascaldent.mark_plan_item_done(id) from pascaldent.treatment_plan_items where plan_id = :'plan2';
select pascaldent.rips_create_draft(replace(:'enc', 'FV-1', 'FV-3')::jsonb, array(select procedure_id from pascaldent.rips_candidates(:'hoy', :'hoy', null, :'P2') where diente = 31)) as d4 \gset
select pg_temp.check('ambiguo: las dos quedan en 0',
  (select count(*) = 2 and sum(vr_servicio) = 0 and count(plan_item_id) = 0 from pascaldent.rips_lines where document_id = :'d4'));

reset role;
select pg_temp.check('auditoría en cada transición',
  (select count(distinct action) from pascaldent.audit_log where clinic_id = :'G' and table_name = 'rips_documents') >= 10
  and exists (select 1 from pascaldent.audit_log where action = 'rips.doc.anular' and new_data ->> 'estado_anterior' = 'aprobado' and new_data ->> 'motivo' like 'Factura%'));

-- ───────── Feature apagada y sin factura electrónica ─────────
insert into pascaldent.clinic_rips_settings (clinic_id, factura_electronica) values (:'G', false);
set local role authenticated;
select pg_temp.como(:'OWNER');
select pg_temp.check('sin factura electrónica todavía no',
  pg_temp.err(format($q$select pascaldent.rips_create_draft(%L::jsonb, array[%L]::uuid[])$q$, replace(:'enc', 'FV-1', 'FV-9'), :'pc')) = '23514:sin_factura');
reset role;
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values (:'G', 'rips', false);
set local role authenticated;
select pg_temp.como(:'OWNER');
select pg_temp.check('con RIPS apagado no se lee ni se escribe',
  (select count(*) from pascaldent.rips_documents) = 0 and (select count(*) from pascaldent.rips_lines) = 0
  and pg_temp.err(format($q$select pascaldent.rips_annul(%L, 'apagado ya')$q$, :'d3')) = '42501:modulo_apagado'
  and pg_temp.err(format('select * from pascaldent.rips_candidates(%L, %L)', :'hoy', :'hoy')) = '42501:modulo_apagado');

rollback;
