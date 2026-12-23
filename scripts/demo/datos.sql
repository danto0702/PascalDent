-- Clínica FICTICIA para demostraciones y para las imágenes de los tutoriales. Personas, documentos, teléfonos y precios inventados.
-- Se corre sobre una base local ya migrada (ver scripts/demo/LEEME.md). Las fechas son relativas al día en que se corre.
\set ON_ERROR_STOP 1
begin;
\set c '''de0c0000-0000-4000-8000-00000000000c'''
insert into auth.users (id, email) values
  ('de000000-0000-4000-8000-000000000001', 'duena@demo.local'), ('de000000-0000-4000-8000-000000000002', 'doctor@demo.local'), ('de000000-0000-4000-8000-000000000003', 'recepcion@demo.local');
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code) select :c, 'Clínica de ejemplo', 'clinica-de-ejemplo', id, 'completo' from pascaldent.plans where code = 'premium';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name, username)
select u::uuid, :c, r.id, n, x from (values ('de000000-0000-4000-8000-000000000001', 'owner', 'Marcela Duarte', 'duena'), ('de000000-0000-4000-8000-000000000002', 'profesional', 'Dr. Andrés Rueda', 'doctor'),
  ('de000000-0000-4000-8000-000000000003', 'recepcion', 'Paola Niño', 'recepcion')) v(u, rol, n, x) join pascaldent.roles r on r.code = rol and r.clinic_id is null;
create function pg_temp.como(n int) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', 'de000000-0000-4000-8000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
create function pg_temp.h(d int, hora text) returns timestamptz language sql as $$ select ((pascaldent.hoy_co() + d) + hora::time) at time zone 'America/Bogota' $$;

grant select on all tables in schema pg_temp to authenticated;
set local role authenticated;
select pg_temp.como(1);
select pascaldent.ensure_default_branch() as sede \gset
update pascaldent.branches set address = 'Calle 10 # 5-20', phone = '6070000000' where id = :'sede';
select id as silla from pascaldent.chairs where branch_id = :'sede' limit 1 \gset
insert into pascaldent.chairs (clinic_id, branch_id, name) values (:c, :'sede', 'Sillón 2') returning id as silla2 \gset
insert into pascaldent.professionals (id, clinic_id, profile_id, nombre, color, especialidad, registro_profesional) values
  ('de100000-0000-4000-8000-000000000001', :c, 'de000000-0000-4000-8000-000000000002', 'Dr. Andrés Rueda', '#2A5C91', 'Odontología general', 'EJEMPLO-001'),
  ('de100000-0000-4000-8000-000000000002', :c, null, 'Dra. Lucía Peña', '#0F766E', 'Endodoncia', 'EJEMPLO-002');
insert into pascaldent.services (clinic_id, nombre, cups_codigo, categoria, precio_base, duracion_min) values
  (:c, 'Resina', '232102', 'Operatoria', 150000, 40), (:c, 'Limpieza profunda', '240201', 'Periodoncia', 120000, 40),
  (:c, 'Endodoncia de molar', '237303', 'Endodoncia', 650000, 90), (:c, 'Corona', '234105', 'Rehabilitación', 900000, 60),
  (:c, 'Extracción simple', '230101', 'Cirugía', 130000, 30), (:c, 'Blanqueamiento', '237903', 'Estética', 450000, 60);
insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, banco, tipo_cuenta, numero_cuenta, titular) values (:c, 'Cuenta principal', 'cuenta_bancaria', 'transferencia', 'Banco de ejemplo', 'ahorros', '0000000000', 'Clínica de ejemplo');
insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, numero_cuenta, titular) values (:c, 'Nequi de la clínica', 'nequi', 'nequi', '3000000000', 'Clínica de ejemplo');
insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos, fecha_nacimiento, sexo, telefono_movil, consentimiento_datos, consentimiento_fecha)
select ('de200000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, :c, 'CC', (1000000000 + n)::text, no, ap, f::date, s, (3000000000 + n)::text, true, now()
from (values (1, 'Camila', 'Rojas Prada', '1991-04-12', 'M'), (2, 'Hernando', 'Suárez Vega', '1956-09-03', 'H'), (3, 'Valentina', 'Ortiz León', '1998-01-25', 'M'), (4, 'Jorge', 'Mantilla Díaz', '1979-07-08', 'H'),
  (5, 'Rosalba', 'Contreras Pinto', '1962-11-30', 'M'), (6, 'Mateo', 'Quintero Salas', '2001-05-17', 'H'), (7, 'Diana', 'Acevedo Ruiz', '1987-02-14', 'M'), (8, 'Óscar', 'Pabón Gil', '1972-12-05', 'H'),
  (9, 'Luz', 'Barrera Mejía', '1968-06-21', 'M'), (10, 'Sebastián', 'Torres Lara', '1994-10-09', 'H'), (11, 'Nubia', 'Carrillo Soto', '1959-03-28', 'M'), (12, 'Felipe', 'Amaya Cruz', '1984-08-16', 'H')) v(n, no, ap, f, s);
\set pac '''de200000-0000-4000-8000-'''

-- Agenda: hoy, mañana y los tres días siguientes.
insert into pascaldent.appointments (clinic_id, branch_id, chair_id, professional_id, patient_id, visit_reason_id, inicio, fin, sobrecupo)
select :c, :'sede', case p when 1 then :'silla'::uuid else :'silla2'::uuid end, ('de100000-0000-4000-8000-00000000000' || p)::uuid, (:pac || lpad(n::text, 12, '0'))::uuid,
  (select id from pascaldent.visit_reasons where clinic_id = :c order by orden offset (n % 4) limit 1), pg_temp.h(d, h), pg_temp.h(d, h) + make_interval(mins => m), false
from (values (0,1,1,'08:00',40),(0,1,2,'09:00',40),(0,1,3,'10:00',60),(0,1,4,'11:20',40),(0,1,6,'14:30',40),(0,1,7,'15:30',60),(0,2,5,'08:30',90),(0,2,8,'10:30',60),(0,2,9,'14:00',60),(0,2,10,'15:20',40),
  (1,1,11,'08:20',40),(1,1,12,'09:20',60),(1,2,1,'09:00',90),(1,2,4,'11:00',40),(2,1,5,'08:00',40),(2,2,3,'10:00',60),(5,1,8,'08:40',40),(5,1,2,'10:00',60),(5,2,7,'09:20',60)) v(d, p, n, h, m);
update pascaldent.appointments set estado = 'confirmada' where inicio::date = pg_temp.h(0, '08:00')::date and patient_id <> (:pac || '000000000010')::uuid;
update pascaldent.appointments set estado = 'en_sala' where inicio in (pg_temp.h(0, '08:30'), pg_temp.h(0, '08:00'));
update pascaldent.appointments set estado = 'en_atencion' where inicio = pg_temp.h(0, '08:00');
update pascaldent.appointments set estado = 'confirmada' where inicio = pg_temp.h(1, '08:20');

-- Historia de Camila (la escribe el odontólogo).
select pg_temp.como(2);
\set cam '''de200000-0000-4000-8000-000000000001'''
select pascaldent.open_clinical_record(:cam) as rec \gset
insert into pascaldent.anamnesis_versions (clinic_id, patient_id, record_id, version, motivo_consulta, antecedentes_medicos, habitos, signos_vitales, alertas_medicas)
values (:c, :cam, :'rec', 1, 'Dolor al masticar en el lado derecho', '{"alergias":{"si":true,"detalle":"Penicilina"},"hipertension":{"si":false},"diabetes":{"si":false}}', '{"bruxismo":{"si":true}}', '{"ta":"118/76","fc":72}', 'Alergia: Penicilina');
insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, superficie, condition_code, tipo) values
  (:c, :cam, :'rec', 16, 'O', 'caries', 'diagnostico_inicial'), (:c, :cam, :'rec', 16, 'M', 'caries', 'diagnostico_inicial'), (:c, :cam, :'rec', 26, 'O', 'obt_amalgama', 'diagnostico_inicial'), (:c, :cam, :'rec', 36, 'O', 'obt_resina', 'diagnostico_inicial'),
  (:c, :cam, :'rec', 24, 'D', 'caries', 'diagnostico_inicial'), (:c, :cam, :'rec', 45, 'O', 'caries', 'diagnostico_inicial');
insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo) values
  (:c, :cam, :'rec', 46, 'corona', 'diagnostico_inicial'), (:c, :cam, :'rec', 38, 'ausente', 'diagnostico_inicial'), (:c, :cam, :'rec', 48, 'ausente', 'diagnostico_inicial');
insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo, cups_codigo) values (:c, :cam, :'rec', 16, 'endodoncia', 'plan', '237303');
select pascaldent.create_clinical_evolution(:cam, '{"formato":"soap","subjetivo":"Dolor al masticar desde hace una semana.","objetivo":"Caries profunda en 16.","analisis":"Pulpitis en 16.","plan_manejo":"Endodoncia y corona en 16. Resinas en 24 y 45.","diagnosticos":[{"tipo":"principal","cie10_codigo":"K040"}],"procedimientos":[{"cups_codigo":"232102","diente":45,"cantidad":1}]}'::jsonb) as evo \gset
select pascaldent.create_prescription(:cam, '{"diagnostico":"K040 Pulpitis","indicaciones_generales":"Volver si el dolor aumenta.","items":[{"medicamento":"Acetaminofén","presentacion":"Tableta 500 mg","dosis":"1 tableta","frecuencia":"cada 6 horas","via":"Oral","duracion":"3 días","cantidad":"12 (doce)"}]}'::jsonb) as rx \gset

-- Presupuestos (el del ejemplo queda aceptado y en cuotas).
create function pg_temp.items(variadic x text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('service_id', s.id, 'cantidad', 1) || case when split_part(i, ':', 2) <> '' then jsonb_build_object('diente', split_part(i, ':', 2)::int) else '{}'::jsonb end order by o)
  from unnest(x) with ordinality t(i, o) join pascaldent.services s on s.nombre = split_part(i, ':', 1) $$;
select pascaldent.create_treatment_plan(:cam, jsonb_build_object('items', pg_temp.items('Endodoncia de molar:16', 'Corona:16', 'Resina:24', 'Resina:45'))) as pl1 \gset
select pascaldent.create_treatment_plan((:pac || '000000000005')::uuid, jsonb_build_object('items', pg_temp.items('Limpieza profunda', 'Resina:36'))) as pl2 \gset
select pascaldent.create_treatment_plan((:pac || '000000000007')::uuid, jsonb_build_object('items', pg_temp.items('Blanqueamiento'))) as pl3 \gset
select pascaldent.create_treatment_plan((:pac || '000000000004')::uuid, jsonb_build_object('items', pg_temp.items('Extracción simple:28', 'Limpieza profunda'))) as pl4 \gset
select pascaldent.set_plan_status(:'pl3', 'presentado');
select pg_temp.como(3);
select pascaldent.open_cash_session(100000) as caja \gset
select pg_temp.como(1);
select pascaldent.accept_treatment_plan(p, jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(p))) from unnest(array[:'pl1', :'pl2', :'pl4']::uuid[]) p;
select pg_temp.como(3);
select pascaldent.create_installments(:'pl1', jsonb_build_object('cuotas', 5, 'periodicidad', 'mensual', 'primera', pascaldent.hoy_co()));
select pascaldent.register_payment(:cam, '[{"medio":"efectivo","monto":200000},{"medio":"nequi","monto":170000,"referencia":"M1234567"}]', null, 'demo-pago-0001') as r \gset
select pascaldent.register_payment((:pac || '000000000005')::uuid, '[{"medio":"efectivo","monto":120000}]', null, 'demo-pago-0002') as r \gset
select pascaldent.register_payment((:pac || '000000000004')::uuid, '[{"medio":"tarjeta_debito","monto":250000}]', null, 'demo-pago-0003') as r \gset
reset role;
-- La hora real de la firma y del cobro es la del momento en que se corre; aquí no se falsea nada más.
commit;
