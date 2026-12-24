-- Datos FICTICIOS de la «Clínica de ejemplo»: personas, documentos, teléfonos y precios inventados. Fechas relativas al día en que se corre.
-- Escribe solo en la clínica de los usuarios de demostración: «demo.duena», «demo.doctor» y «demo.recepcion» (en local, sin «demo.»).
-- Suma a lo que ya haya, sin cambiar ni borrar nada, y corre una sola vez. Es una sola instrucción: si algo falla, no queda nada a medias.
do $carga$
#variable_conflict use_variable
declare
  c uuid; duena uuid; doctor uuid; recep uuid; sede uuid; silla uuid; silla2 uuid; rec uuid; prof2 uuid; x record; planes uuid[] := array[null, null, null, null]::uuid[];
  hoy date := pascaldent.hoy_co(); pac constant text := 'de200000-0000-4000-8000-'; cam constant uuid := 'de200000-0000-4000-8000-000000000001';
begin
select clinic_id into strict c from pascaldent.profiles where username in ('demo.duena', 'duena') and clinic_id is not null;
if exists (select 1 from pascaldent.patients where id = cam) then raise exception 'Los datos de ejemplo ya están cargados'; end if;
select p.user_id into strict duena from pascaldent.profiles p join pascaldent.roles r on r.id = p.role_id where p.clinic_id = c and p.username in ('demo.duena', 'duena') and r.code = 'owner';
select p.user_id into strict doctor from pascaldent.profiles p join pascaldent.roles r on r.id = p.role_id where p.clinic_id = c and p.username in ('demo.doctor', 'doctor') and r.code = 'profesional';
select p.user_id into strict recep from pascaldent.profiles p join pascaldent.roles r on r.id = p.role_id where p.clinic_id = c and p.username in ('demo.recepcion', 'recepcion') and r.code = 'recepcion';
set local role authenticated;
perform set_config('request.jwt.claims', json_build_object('sub', duena, 'role', 'authenticated')::text, true);
sede := pascaldent.ensure_default_branch();
update pascaldent.branches set address = 'Calle 10 # 5-20', phone = '6070000000' where id = sede and address is null;
select id into silla from pascaldent.chairs where branch_id = sede order by created_at limit 1;
insert into pascaldent.chairs (clinic_id, branch_id, name) values (c, sede, 'Sillón 2') returning id into silla2;
insert into pascaldent.professionals (id, clinic_id, profile_id, nombre, color, especialidad, registro_profesional) values
  ('de100000-0000-4000-8000-000000000001', c, doctor, (select full_name from pascaldent.profiles where user_id = doctor), '#0F766E', 'Odontología general', 'EJEMPLO-001');
-- La segunda columna de la agenda: un profesional que ya exista o, si no hay, uno inventado.
select id into prof2 from pascaldent.professionals where clinic_id = c and activo and profile_id is distinct from doctor order by created_at limit 1;
if prof2 is null then
  insert into pascaldent.professionals (clinic_id, nombre, color, especialidad, registro_profesional) values (c, 'Dra. Lucía Peña', '#2A5C91', 'Endodoncia', 'EJEMPLO-002') returning id into prof2;
end if;
insert into pascaldent.services (clinic_id, nombre, cups_codigo, categoria, precio_base, duracion_min) values
  (c, 'Resina', '232102', 'Operatoria', 150000, 40), (c, 'Limpieza profunda', '240201', 'Periodoncia', 120000, 40),
  (c, 'Endodoncia de molar', '237303', 'Endodoncia', 650000, 90), (c, 'Corona', '234105', 'Rehabilitación', 900000, 60),
  (c, 'Extracción simple', '230101', 'Cirugía', 130000, 30), (c, 'Blanqueamiento', '237903', 'Estética', 450000, 60);
insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, banco, tipo_cuenta, numero_cuenta, titular) values (c, 'Cuenta principal', 'cuenta_bancaria', 'transferencia', 'Banco de ejemplo', 'ahorros', '0000000000', 'Clínica de ejemplo');
insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, numero_cuenta, titular) values (c, 'Nequi de la clínica', 'nequi', 'nequi', '3000000000', 'Clínica de ejemplo');
insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos, fecha_nacimiento, sexo, telefono_movil, consentimiento_datos, consentimiento_fecha)
select ('de200000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, c, 'CC', (1000000000 + n)::text, no, ap, f::date, s, (3000000000 + n)::text, true, now()
from (values (1, 'Camila', 'Rojas Prada', '1991-04-12', 'M'), (2, 'Hernando', 'Suárez Vega', '1956-09-03', 'H'), (3, 'Valentina', 'Ortiz León', '1998-01-25', 'M'), (4, 'Jorge', 'Mantilla Díaz', '1979-07-08', 'H'),
  (5, 'Rosalba', 'Contreras Pinto', '1962-11-30', 'M'), (6, 'Mateo', 'Quintero Salas', '2001-05-17', 'H'), (7, 'Diana', 'Acevedo Ruiz', '1987-02-14', 'M'), (8, 'Óscar', 'Pabón Gil', '1972-12-05', 'H'),
  (9, 'Luz', 'Barrera Mejía', '1968-06-21', 'M'), (10, 'Sebastián', 'Torres Lara', '1994-10-09', 'H'), (11, 'Nubia', 'Carrillo Soto', '1959-03-28', 'M'), (12, 'Felipe', 'Amaya Cruz', '1984-08-16', 'H')) v(n, no, ap, f, s);

-- Agenda: hoy, mañana y los tres días siguientes.
insert into pascaldent.appointments (clinic_id, branch_id, chair_id, professional_id, patient_id, visit_reason_id, inicio, fin, sobrecupo)
select c, sede, case p when 1 then silla::uuid else silla2::uuid end, case p when 1 then 'de100000-0000-4000-8000-000000000001'::uuid else prof2 end, (pac || lpad(n::text, 12, '0'))::uuid,
  (select id from pascaldent.visit_reasons where clinic_id = c order by orden offset (n % 4) limit 1), ((hoy + d + h::time) at time zone 'America/Bogota'), ((hoy + d + h::time) at time zone 'America/Bogota') + make_interval(mins => m), false
from (values (0,1,1,'08:00',40),(0,1,2,'09:00',40),(0,1,3,'10:00',60),(0,1,4,'11:20',40),(0,1,6,'14:30',40),(0,1,7,'15:30',60),(0,2,5,'08:30',90),(0,2,8,'10:30',60),(0,2,9,'14:00',60),(0,2,10,'15:20',40),
  (1,1,11,'08:20',40),(1,1,12,'09:20',60),(1,2,1,'09:00',90),(1,2,4,'11:00',40),(2,1,5,'08:00',40),(2,2,3,'10:00',60),(5,1,8,'08:40',40),(5,1,2,'10:00',60),(5,2,7,'09:20',60)) v(d, p, n, h, m);
-- Agenda llena los 45 días siguientes, para poder mostrarla cualquier día.
insert into pascaldent.appointments (clinic_id, branch_id, chair_id, professional_id, patient_id, visit_reason_id, inicio, fin, sobrecupo)
select c, sede, case p when 1 then silla else silla2 end, case p when 1 then 'de100000-0000-4000-8000-000000000001'::uuid else prof2 end, (pac || lpad(((n + d) % 12 + 1)::text, 12, '0'))::uuid,
  (select id from pascaldent.visit_reasons where clinic_id = c order by orden offset (n % 4) limit 1), (hoy + d + h::time) at time zone 'America/Bogota', ((hoy + d + h::time) at time zone 'America/Bogota') + make_interval(mins => m), false
from generate_series(3, 45) d, (values (1,1,'08:00',40),(1,2,'09:00',40),(1,3,'10:00',60),(1,4,'11:20',40),(1,5,'14:30',40),(2,6,'08:30',60),(2,7,'10:30',60),(2,8,'14:00',60)) v(p, n, h, m)
where d <> 5 and extract(isodow from hoy + d) <> 7;
update pascaldent.appointments set estado = 'confirmada' where clinic_id = c and patient_id::text like 'de200000-%' and inicio::date > hoy + 5 and extract(hour from inicio at time zone 'America/Bogota') in (8, 9, 10);
update pascaldent.appointments set estado = 'confirmada' where clinic_id = c and patient_id::text like 'de200000-%' and inicio::date = ((hoy + 0 + '08:00'::time) at time zone 'America/Bogota')::date and patient_id <> (pac || '000000000010')::uuid;
update pascaldent.appointments set estado = 'en_sala' where clinic_id = c and patient_id::text like 'de200000-%' and inicio in (((hoy + 0 + '08:30'::time) at time zone 'America/Bogota'), ((hoy + 0 + '08:00'::time) at time zone 'America/Bogota'));
update pascaldent.appointments set estado = 'en_atencion' where clinic_id = c and patient_id::text like 'de200000-%' and inicio = ((hoy + 0 + '08:00'::time) at time zone 'America/Bogota');
update pascaldent.appointments set estado = 'confirmada' where clinic_id = c and patient_id::text like 'de200000-%' and inicio = ((hoy + 1 + '08:20'::time) at time zone 'America/Bogota');

-- Historia de Camila (la escribe el odontólogo).
perform set_config('request.jwt.claims', json_build_object('sub', doctor, 'role', 'authenticated')::text, true);
rec := pascaldent.open_clinical_record(cam);
insert into pascaldent.anamnesis_versions (clinic_id, patient_id, record_id, version, motivo_consulta, antecedentes_medicos, habitos, signos_vitales, alertas_medicas)
values (c, cam, rec, 1, 'Dolor al masticar en el lado derecho', '{"alergias":{"si":true,"detalle":"Penicilina"},"hipertension":{"si":false},"diabetes":{"si":false}}', '{"bruxismo":{"si":true}}', '{"ta":"118/76","fc":72}', 'Alergia: Penicilina');
insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, superficie, condition_code, tipo) values
  (c, cam, rec, 16, 'O', 'caries', 'diagnostico_inicial'), (c, cam, rec, 16, 'M', 'caries', 'diagnostico_inicial'), (c, cam, rec, 26, 'O', 'obt_amalgama', 'diagnostico_inicial'), (c, cam, rec, 36, 'O', 'obt_resina', 'diagnostico_inicial'),
  (c, cam, rec, 24, 'D', 'caries', 'diagnostico_inicial'), (c, cam, rec, 45, 'O', 'caries', 'diagnostico_inicial');
insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo) values
  (c, cam, rec, 46, 'corona', 'diagnostico_inicial'), (c, cam, rec, 38, 'ausente', 'diagnostico_inicial'), (c, cam, rec, 48, 'ausente', 'diagnostico_inicial');
insert into pascaldent.odontogram_entries (clinic_id, patient_id, record_id, diente, condition_code, tipo, cups_codigo) values (c, cam, rec, 16, 'endodoncia', 'plan', '237303');
perform pascaldent.create_clinical_evolution(cam, '{"formato":"soap","subjetivo":"Dolor al masticar desde hace una semana.","objetivo":"Caries profunda en 16.","analisis":"Pulpitis en 16.","plan_manejo":"Endodoncia y corona en 16. Resinas en 24 y 45.","diagnosticos":[{"tipo":"principal","cie10_codigo":"K040"}],"procedimientos":[{"cups_codigo":"232102","diente":45,"cantidad":1}]}'::jsonb);
perform pascaldent.create_prescription(cam, '{"diagnostico":"K040 Pulpitis","indicaciones_generales":"Volver si el dolor aumenta.","items":[{"medicamento":"Acetaminofén","presentacion":"Tableta 500 mg","dosis":"1 tableta","frecuencia":"cada 6 horas","via":"Oral","duracion":"3 días","cantidad":"12 (doce)"}]}'::jsonb);

-- Presupuestos (el del ejemplo queda aceptado y en cuotas).
for x in select * from (values (1, 1, array['Endodoncia de molar:16', 'Corona:16', 'Resina:24', 'Resina:45']), (2, 5, array['Limpieza profunda', 'Resina:36']), (3, 7, array['Blanqueamiento']), (4, 4, array['Extracción simple:28', 'Limpieza profunda'])) v(k, pac, items) order by k loop
  planes[x.k] := pascaldent.create_treatment_plan((pac || lpad(x.pac::text, 12, '0'))::uuid, jsonb_build_object('items', (
    select jsonb_agg(jsonb_build_object('service_id', s.id, 'cantidad', 1) || case when split_part(i, ':', 2) <> '' then jsonb_build_object('diente', split_part(i, ':', 2)::int) else '{}'::jsonb end order by o)
    from unnest(x.items) with ordinality t(i, o) join pascaldent.services s on s.clinic_id = c and s.nombre = split_part(i, ':', 1))));
end loop;
perform pascaldent.set_plan_status(planes[3], 'presentado');
perform set_config('request.jwt.claims', json_build_object('sub', recep, 'role', 'authenticated')::text, true);
perform pascaldent.open_cash_session(100000);
perform set_config('request.jwt.claims', json_build_object('sub', duena, 'role', 'authenticated')::text, true);
perform pascaldent.accept_treatment_plan(p, jsonb_build_object('hash_esperado', pascaldent.plan_content_hash(p))) from unnest(array[planes[1], planes[2], planes[4]]) p;
perform set_config('request.jwt.claims', json_build_object('sub', recep, 'role', 'authenticated')::text, true);
perform pascaldent.create_installments(planes[1], jsonb_build_object('cuotas', 5, 'periodicidad', 'mensual', 'primera', pascaldent.hoy_co()));
perform pascaldent.register_payment(cam, '[{"medio":"efectivo","monto":200000},{"medio":"nequi","monto":170000,"referencia":"M1234567"}]', null, 'demo-pago-0001');
perform pascaldent.register_payment((pac || '000000000005')::uuid, '[{"medio":"efectivo","monto":120000}]', null, 'demo-pago-0002');
perform pascaldent.register_payment((pac || '000000000004')::uuid, '[{"medio":"tarjeta_debito","monto":250000}]', null, 'demo-pago-0003');
reset role;
perform set_config('request.jwt.claims', '', true);
end $carga$;
