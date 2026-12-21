-- Prueba del módulo de agenda: siembra por defecto, choques y sobrecupo (las 3 políticas), aislamiento entre clínicas,
-- feature apagada, solo dueño/admin configura, sin DELETE, festivos de Colombia, historial de estados y auditoría.
\set ON_ERROR_STOP on
begin;

create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FALLA: %', label; end if;
  raise notice 'OK: %', label;
end $$;

-- Ejecuta una sentencia y devuelve «SQLSTATE» o «SQLSTATE:pista» (o 'ok').
create function pg_temp.err(sql text) returns text language plpgsql as $$
declare v_hint text;
begin
  execute sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_hint = pg_exception_hint;
  return sqlstate || coalesce(':' || nullif(v_hint, ''), '');
end $$;

insert into auth.users (id, email) values
  ('a1111111-0000-0000-0000-000000000001', 'owner-g@test'),
  ('a1111111-0000-0000-0000-000000000002', 'recep-g@test'),
  ('b2222222-0000-0000-0000-000000000001', 'owner-h@test');
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select 'a0a0a0a0-0000-0000-0000-00000000000a', 'Clínica G', 'clinica-g', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select 'b0b0b0b0-0000-0000-0000-00000000000b', 'Clínica H', 'clinica-h', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select 'a1111111-0000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-00000000000a', id, 'Dueña G' from pascaldent.roles where code = 'owner' and clinic_id is null;
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select 'a1111111-0000-0000-0000-000000000002', 'a0a0a0a0-0000-0000-0000-00000000000a', id, 'Recepción G' from pascaldent.roles where code = 'recepcion' and clinic_id is null;
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select 'b2222222-0000-0000-0000-000000000001', 'b0b0b0b0-0000-0000-0000-00000000000b', id, 'Dueño H' from pascaldent.roles where code = 'owner' and clinic_id is null;

-- ───────── Siembra al crear la clínica ─────────
select pg_temp.check('siembra: zona Bogotá, 30 min, grilla 15, sobrecupo «preguntar»',
  (select (timezone, duracion_cita_min, intervalo_min, politica_sobrecupo) = ('America/Bogota', 30, 15, 'preguntar')
   from pascaldent.clinic_agenda_settings where clinic_id = 'a0a0a0a0-0000-0000-0000-00000000000a'));
select pg_temp.check('siembra: plantilla de WhatsApp con las 5 variables',
  (select plantilla_whatsapp ~ '\{nombre\}.*\{clinica\}.*\{dia\}.*\{hora\}.*\{profesional\}' from pascaldent.clinic_agenda_settings where clinic_id = 'a0a0a0a0-0000-0000-0000-00000000000a'));
select pg_temp.check('siembra: lunes a viernes 8:00–18:00 y sábado 8:00–12:00 (y nada más)',
  (select array_agg(dia_semana || ' ' || hora_inicio || '-' || hora_fin order by dia_semana)
   from pascaldent.work_hours where clinic_id = 'a0a0a0a0-0000-0000-0000-00000000000a')
  = array['1 08:00:00-18:00:00', '2 08:00:00-18:00:00', '3 08:00:00-18:00:00', '4 08:00:00-18:00:00', '5 08:00:00-18:00:00', '6 08:00:00-12:00:00']);
select pg_temp.check('siembra: 5 motivos con sus duraciones',
  (select array_agg(nombre || ' ' || duracion_min order by orden) from pascaldent.visit_reasons where clinic_id = 'a0a0a0a0-0000-0000-0000-00000000000a')
  = array['Valoración primera vez 30', 'Control 20', 'Urgencia 30', 'Limpieza 40', 'Tratamiento 60']);
select pg_temp.check('las dos clínicas tienen su propia siembra',
  (select count(*) from pascaldent.work_hours where clinic_id = 'b0b0b0b0-0000-0000-0000-00000000000b') = 6);

-- Datos de prueba (superusuario).
insert into pascaldent.branches (id, clinic_id, name) values
  ('a3000000-0000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-00000000000a', 'Sede G'),
  ('b3000000-0000-0000-0000-000000000001', 'b0b0b0b0-0000-0000-0000-00000000000b', 'Sede H');
insert into pascaldent.chairs (id, clinic_id, branch_id, name) values
  ('a4000000-0000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'Sillón 1'),
  ('a4000000-0000-0000-0000-000000000002', 'a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'Sillón 2'),
  ('b4000000-0000-0000-0000-000000000001', 'b0b0b0b0-0000-0000-0000-00000000000b', 'b3000000-0000-0000-0000-000000000001', 'Sillón H');
insert into pascaldent.professionals (id, clinic_id, nombre, color) values
  ('a5000000-0000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-00000000000a', 'Dra. Yolanda Ríos', '#2A5C91'),
  ('a5000000-0000-0000-0000-000000000002', 'a0a0a0a0-0000-0000-0000-00000000000a', 'Dr. Mateo Salas', '#0F766E'),
  ('b5000000-0000-0000-0000-000000000001', 'b0b0b0b0-0000-0000-0000-00000000000b', 'Dr. Otro', '#2A5C91');
insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos, telefono_movil) values
  ('a6000000-0000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-00000000000a', 'CC', '11111111', 'Ana', 'Pérez', '3001112233'),
  ('a6000000-0000-0000-0000-000000000002', 'a0a0a0a0-0000-0000-0000-00000000000a', 'CC', '22222222', 'Luis', 'Gómez', '3002223344'),
  ('b6000000-0000-0000-0000-000000000001', 'b0b0b0b0-0000-0000-0000-00000000000b', 'CC', '33333333', 'Eva', 'Otra', '3003334455');
insert into pascaldent.appointments (id, clinic_id, branch_id, chair_id, professional_id, patient_id, inicio, fin) values
  ('a7000000-0000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'a4000000-0000-0000-0000-000000000001',
   'a5000000-0000-0000-0000-000000000001', 'a6000000-0000-0000-0000-000000000001', '2026-12-22 09:00-05', '2026-12-22 09:30-05'),
  ('b7000000-0000-0000-0000-000000000001', 'b0b0b0b0-0000-0000-0000-00000000000b', 'b3000000-0000-0000-0000-000000000001', null,
   'b5000000-0000-0000-0000-000000000001', 'b6000000-0000-0000-0000-000000000001', '2026-12-22 09:00-05', '2026-12-22 09:30-05');

-- ───────── Festivos de Colombia 2026 y 2027 ─────────
select pg_temp.check('festivos: 18 en 2026 y 18 en 2027',
  (select count(*) from pascaldent.holidays_co where fecha between '2026-01-01' and '2026-12-31') = 18
  and (select count(*) from pascaldent.holidays_co where fecha between '2027-01-01' and '2027-12-31') = 18);
select pg_temp.check('festivos 2026: Reyes se traslada al lunes 12 de enero (no el 6)',
  exists (select 1 from pascaldent.holidays_co where fecha = '2026-01-12' and nombre like '%Reyes%') and not exists (select 1 from pascaldent.holidays_co where fecha = '2026-01-06'));
select pg_temp.check('festivos 2026: San José lunes 23 de marzo; Jueves y Viernes Santo 2 y 3 de abril',
  exists (select 1 from pascaldent.holidays_co where fecha = '2026-03-23')
  and (select nombre from pascaldent.holidays_co where fecha = '2026-04-02') = 'Jueves Santo'
  and (select nombre from pascaldent.holidays_co where fecha = '2026-04-03') = 'Viernes Santo');
select pg_temp.check('festivos 2026: Ascensión 18/05, Corpus Christi 8/06, Sagrado Corazón 15/06 (lunes, Pascua 5/04)',
  (select array_agg(fecha order by fecha) from pascaldent.holidays_co where tipo = 'pascua_emiliani' and fecha < '2027-01-01')
  = array['2026-05-18', '2026-06-08', '2026-06-15']::date[]);
select pg_temp.check('festivos 2026: San Pedro 29/06 (ya es lunes), Asunción 17/08, Todos los Santos 2/11, Cartagena 16/11',
  (select count(*) from pascaldent.holidays_co where fecha in ('2026-06-29', '2026-08-17', '2026-11-02', '2026-11-16')) = 4
  and exists (select 1 from pascaldent.holidays_co where fecha = '2026-10-12'));
select pg_temp.check('festivos 2026: fijos 1/01, 1/05, 20/07, 7/08, 8/12, 25/12',
  (select count(*) from pascaldent.holidays_co where tipo = 'fijo' and fecha < '2027-01-01'
     and to_char(fecha, 'MM-DD') in ('01-01', '05-01', '07-20', '08-07', '12-08', '12-25')) = 6);
select pg_temp.check('festivos 2027: Pascua 28/03 → Viernes Santo 26/03, Ascensión 10/05, Corpus 31/05, Sagrado Corazón 7/06',
  exists (select 1 from pascaldent.holidays_co where fecha = '2027-03-26' and nombre = 'Viernes Santo')
  and (select array_agg(fecha order by fecha) from pascaldent.holidays_co where tipo = 'pascua_emiliani' and fecha > '2027-01-01')
  = array['2027-05-10', '2027-05-31', '2027-06-07']::date[]);
select pg_temp.check('festivos: todos los trasladables caen en lunes',
  (select bool_and(extract(isodow from fecha) = 1) from pascaldent.holidays_co where tipo in ('emiliani', 'pascua_emiliani')));
select pg_temp.check('festivos: el 15 de marzo de 2026 no es festivo', not exists (select 1 from pascaldent.holidays_co where fecha = '2026-03-15'));

-- ───────── Recepción de G ─────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1111111-0000-0000-0000-000000000002"}', true);

select pg_temp.check('G recepción: holiday_name() devuelve el nombre', pascaldent.holiday_name('2026-12-25') = 'Navidad');
select pg_temp.check('G recepción: ve sus citas y no las de H', (select count(*) from pascaldent.appointments) = 1
  and (select count(*) from pascaldent.appointments where clinic_id = 'b0b0b0b0-0000-0000-0000-00000000000b') = 0);
select pg_temp.check('G recepción: no ve profesionales, motivos ni horarios de H',
  (select count(*) from pascaldent.professionals where clinic_id = 'b0b0b0b0-0000-0000-0000-00000000000b') = 0
  and (select count(*) from pascaldent.visit_reasons where clinic_id = 'b0b0b0b0-0000-0000-0000-00000000000b') = 0
  and (select count(*) from pascaldent.work_hours where clinic_id = 'b0b0b0b0-0000-0000-0000-00000000000b') = 0
  and (select count(*) from pascaldent.clinic_agenda_settings where clinic_id = 'b0b0b0b0-0000-0000-0000-00000000000b') = 0);

-- Choques: mismo profesional.
select pg_temp.check('conflictos: detecta la cita de Ana con la Dra. Ríos',
  (select count(*) from pascaldent.appointment_conflicts('a5000000-0000-0000-0000-000000000001', null, '2026-12-22 09:15-05', '2026-12-22 09:45-05')) = 1
  and (select paciente_nombre from pascaldent.appointment_conflicts('a5000000-0000-0000-0000-000000000001', null, '2026-12-22 09:15-05', '2026-12-22 09:45-05')) = 'Ana Pérez'
  and (select profesional_nombre from pascaldent.appointment_conflicts('a5000000-0000-0000-0000-000000000001', null, '2026-12-22 09:15-05', '2026-12-22 09:45-05')) = 'Dra. Yolanda Ríos');
select pg_temp.check('conflictos: citas contiguas (fin = inicio) no chocan',
  (select count(*) from pascaldent.appointment_conflicts('a5000000-0000-0000-0000-000000000001', null, '2026-12-22 09:30-05', '2026-12-22 10:00-05')) = 0
  and (select count(*) from pascaldent.appointment_conflicts('a5000000-0000-0000-0000-000000000001', null, '2026-12-22 08:30-05', '2026-12-22 09:00-05')) = 0);
select pg_temp.check('conflictos: otro profesional sin sillón no choca',
  (select count(*) from pascaldent.appointment_conflicts('a5000000-0000-0000-0000-000000000002', null, '2026-12-22 09:00-05', '2026-12-22 09:30-05')) = 0);
select pg_temp.check('conflictos: otro profesional en el mismo sillón sí choca (cita_sillon)',
  (select tipo from pascaldent.appointment_conflicts('a5000000-0000-0000-0000-000000000002', 'a4000000-0000-0000-0000-000000000001', '2026-12-22 09:00-05', '2026-12-22 09:30-05')) = 'cita_sillon');
select pg_temp.check('conflictos: se puede excluir la propia cita',
  (select count(*) from pascaldent.appointment_conflicts('a5000000-0000-0000-0000-000000000001', null, '2026-12-22 09:00-05', '2026-12-22 09:30-05', 'a7000000-0000-0000-0000-000000000001')) = 0);

-- Política «preguntar» (por defecto).
select pg_temp.check('preguntar: choque sin sobrecupo → P0001 con mensaje claro',
  pg_temp.err($q$insert into pascaldent.appointments (clinic_id, branch_id, professional_id, patient_id, inicio, fin)
    values ('a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', 'a6000000-0000-0000-0000-000000000002', '2026-12-22 09:15-05', '2026-12-22 09:45-05')$q$) = 'P0001:conflicto');
do $$ begin
  begin
    insert into pascaldent.appointments (clinic_id, branch_id, professional_id, patient_id, inicio, fin)
    values ('a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', 'a6000000-0000-0000-0000-000000000002', '2026-12-22 09:15-05', '2026-12-22 09:45-05');
  exception when sqlstate 'P0001' then
    perform pg_temp.check('preguntar: el mensaje nombra a la paciente, la profesional y la hora',
      sqlerrm like 'Ya hay una cita de Ana Pérez a esa hora con Dra. Yolanda Ríos (09:00 a 09:30)%');
  end;
end $$;
select pg_temp.check('preguntar: sin choque se agenda y sobrecupo queda en false aunque se pida true',
  pg_temp.err($q$insert into pascaldent.appointments (id, clinic_id, branch_id, professional_id, patient_id, inicio, fin, sobrecupo)
    values ('a7000000-0000-0000-0000-000000000002', 'a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', 'a6000000-0000-0000-0000-000000000002', '2026-12-22 10:00-05', '2026-12-22 10:30-05', true)$q$) = 'ok');
select pg_temp.check('preguntar: …y sobrecupo quedó en false', not (select sobrecupo from pascaldent.appointments where id = 'a7000000-0000-0000-0000-000000000002'));
select pg_temp.check('preguntar: con sobrecupo = true el choque se permite y queda marcado',
  pg_temp.err($q$insert into pascaldent.appointments (id, clinic_id, branch_id, professional_id, patient_id, inicio, fin, sobrecupo)
    values ('a7000000-0000-0000-0000-000000000003', 'a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', 'a6000000-0000-0000-0000-000000000002', '2026-12-22 09:15-05', '2026-12-22 09:45-05', true)$q$) = 'ok');
select pg_temp.check('preguntar: …y la cita quedó marcada como sobrecupo', (select sobrecupo from pascaldent.appointments where id = 'a7000000-0000-0000-0000-000000000003'));
select pg_temp.check('choque por sillón sin sobrecupo → P0001 y el mensaje habla del sillón',
  pg_temp.err($q$insert into pascaldent.appointments (clinic_id, branch_id, chair_id, professional_id, patient_id, inicio, fin)
    values ('a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'a4000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000002', 'a6000000-0000-0000-0000-000000000002', '2026-12-22 09:00-05', '2026-12-22 09:30-05')$q$) = 'P0001:conflicto');

-- Mover una cita sobre otra.
select pg_temp.check('mover una cita sobre otra sin sobrecupo → P0001',
  pg_temp.err($q$update pascaldent.appointments set inicio = '2026-12-22 09:10-05', fin = '2026-12-22 09:40-05' where id = 'a7000000-0000-0000-0000-000000000002'$q$) = 'P0001:conflicto');
select pg_temp.check('mover a un hueco libre es válido y limpia el sobrecupo',
  pg_temp.err($q$update pascaldent.appointments set inicio = '2026-12-22 11:00-05', fin = '2026-12-22 11:30-05' where id = 'a7000000-0000-0000-0000-000000000003'$q$) = 'ok');
select pg_temp.check('mover a un hueco libre: el sobrecupo se limpió', not (select sobrecupo from pascaldent.appointments where id = 'a7000000-0000-0000-0000-000000000003'));

-- Canceladas no ocupan horario; reactivar revisa de nuevo.
select pg_temp.check('cancelar exige motivo (23514)',
  pg_temp.err($q$update pascaldent.appointments set estado = 'cancelada' where id = 'a7000000-0000-0000-0000-000000000003'$q$) = '23514');
update pascaldent.appointments set estado = 'cancelada', motivo_cancelacion = 'El paciente avisó' where id = 'a7000000-0000-0000-0000-000000000003';
select pg_temp.check('una cita cancelada libera el horario',
  (select count(*) from pascaldent.appointment_conflicts('a5000000-0000-0000-0000-000000000001', null, '2026-12-22 11:00-05', '2026-12-22 11:30-05')) = 0);
insert into pascaldent.appointments (id, clinic_id, branch_id, professional_id, patient_id, inicio, fin)
values ('a7000000-0000-0000-0000-000000000004', 'a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', 'a6000000-0000-0000-0000-000000000001', '2026-12-22 11:00-05', '2026-12-22 11:30-05');
select pg_temp.check('reactivar la cancelada sobre un horario ya ocupado → P0001',
  pg_temp.err($q$update pascaldent.appointments set estado = 'agendada' where id = 'a7000000-0000-0000-0000-000000000003'$q$) = 'P0001:conflicto');

-- Estados y historial.
update pascaldent.appointments set estado = 'confirmada' where id = 'a7000000-0000-0000-0000-000000000001';
update pascaldent.appointments set estado = 'en_sala' where id = 'a7000000-0000-0000-0000-000000000001';
update pascaldent.appointments set inicio = '2026-12-22 12:00-05', fin = '2026-12-22 12:30-05' where id = 'a7000000-0000-0000-0000-000000000001';
select pg_temp.check('historial: alta, confirmada, en sala y el movimiento quedan registrados en orden',
  (select array_agg(coalesce(estado_anterior, '-') || '>' || estado_nuevo order by id) from pascaldent.appointment_status_log
     where appointment_id = 'a7000000-0000-0000-0000-000000000001')
  = array['->agendada', 'agendada>confirmada', 'confirmada>en_sala', 'en_sala>en_sala']);
select pg_temp.check('historial: el movimiento guarda el inicio anterior y el nuevo',
  (select (inicio_anterior, inicio_nuevo) = ('2026-12-22 09:00-05'::timestamptz, '2026-12-22 12:00-05'::timestamptz)
   from pascaldent.appointment_status_log where appointment_id = 'a7000000-0000-0000-0000-000000000001' order by id desc limit 1));
select pg_temp.check('historial: no se puede modificar ni escribir directo',
  pg_temp.err($q$update pascaldent.appointment_status_log set nota = 'x'$q$) = '42501'
  and pg_temp.err($q$insert into pascaldent.appointment_status_log (clinic_id, appointment_id, estado_nuevo) values ('a0a0a0a0-0000-0000-0000-00000000000a', 'a7000000-0000-0000-0000-000000000001', 'x')$q$) = '42501');

-- Aislamiento: no se mezclan clínicas.
select pg_temp.check('aislamiento: no se puede agendar con el profesional de otra clínica (23503)',
  pg_temp.err($q$insert into pascaldent.appointments (clinic_id, branch_id, professional_id, patient_id, inicio, fin)
    values ('a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'b5000000-0000-0000-0000-000000000001', 'a6000000-0000-0000-0000-000000000001', '2026-12-23 09:00-05', '2026-12-23 09:30-05')$q$) = '23503');
select pg_temp.check('aislamiento: no se puede agendar con un paciente de otra clínica (23503)',
  pg_temp.err($q$insert into pascaldent.appointments (clinic_id, branch_id, professional_id, patient_id, inicio, fin)
    values ('a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', 'b6000000-0000-0000-0000-000000000001', '2026-12-23 09:00-05', '2026-12-23 09:30-05')$q$) = '23503');
select pg_temp.check('aislamiento: no se puede insertar una cita en la clínica H (42501)',
  pg_temp.err($q$insert into pascaldent.appointments (clinic_id, branch_id, professional_id, patient_id, inicio, fin)
    values ('b0b0b0b0-0000-0000-0000-00000000000b', 'b3000000-0000-0000-0000-000000000001', 'b5000000-0000-0000-0000-000000000001', 'b6000000-0000-0000-0000-000000000001', '2026-12-23 09:00-05', '2026-12-23 09:30-05')$q$) = '42501');
with u as (update pascaldent.appointments set notas = 'hack' where id = 'b7000000-0000-0000-0000-000000000001' returning 1)
select pg_temp.check('aislamiento: actualizar una cita de H no afecta filas', (select count(*) from u) = 0);
select pg_temp.check('aislamiento: los choques no cuentan citas de otra clínica',
  (select count(*) from pascaldent.appointment_conflicts('b5000000-0000-0000-0000-000000000001', null, '2026-12-22 09:00-05', '2026-12-22 09:30-05')) = 0);

-- Sin DELETE.
select pg_temp.check('sin DELETE: citas, motivos, horarios, bloqueos, profesionales y configuración (42501)',
  pg_temp.err('delete from pascaldent.appointments') = '42501'
  and pg_temp.err('delete from pascaldent.visit_reasons') = '42501'
  and pg_temp.err('delete from pascaldent.work_hours') = '42501'
  and pg_temp.err('delete from pascaldent.schedule_blocks') = '42501'
  and pg_temp.err('delete from pascaldent.professionals') = '42501'
  and pg_temp.err('delete from pascaldent.clinic_agenda_settings') = '42501');

-- Recepción no configura.
select pg_temp.check('recepción no puede crear profesionales ni cambiar la configuración (42501 / 0 filas)',
  pg_temp.err($q$insert into pascaldent.professionals (clinic_id, nombre) values ('a0a0a0a0-0000-0000-0000-00000000000a', 'Intruso')$q$) = '42501'
  and pg_temp.err($q$insert into pascaldent.visit_reasons (clinic_id, nombre, duracion_min) values ('a0a0a0a0-0000-0000-0000-00000000000a', 'X', 10)$q$) = '42501'
  and pg_temp.err($q$insert into pascaldent.schedule_blocks (clinic_id, inicio, fin) values ('a0a0a0a0-0000-0000-0000-00000000000a', now(), now() + interval '1 hour')$q$) = '42501');
with u as (update pascaldent.clinic_agenda_settings set politica_sobrecupo = 'permitir' returning 1)
select pg_temp.check('recepción: cambiar la política de sobrecupo no afecta filas', (select count(*) from u) = 0);
select pg_temp.check('recepción: save_work_hours no inserta (42501)', pg_temp.err($q$select pascaldent.save_work_hours(null, null, '[{"dia_semana":7,"hora_inicio":"08:00","hora_fin":"09:00"}]')$q$) = '42501');
select pg_temp.check('recepción: ensure_default_branch devuelve la sede existente sin crear otra',
  pascaldent.ensure_default_branch() = 'a3000000-0000-0000-0000-000000000001');

-- ───────── Dueña de G: configuración y las 3 políticas ─────────
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1111111-0000-0000-0000-000000000001"}', true);

select pg_temp.check('dueña: puede cambiar la configuración',
  pg_temp.err($q$update pascaldent.clinic_agenda_settings set duracion_cita_min = 45, intervalo_min = 10 where clinic_id = 'a0a0a0a0-0000-0000-0000-00000000000a'$q$) = 'ok');
select pg_temp.check('dueña: …y los valores quedaron', (select (duracion_cita_min, intervalo_min) = (45, 10) from pascaldent.clinic_agenda_settings));
select pg_temp.check('intervalo de grilla solo 5, 10, 15, 20 o 30 (23514)',
  pg_temp.err($q$update pascaldent.clinic_agenda_settings set intervalo_min = 25$q$) = '23514');
select pg_temp.check('política de sobrecupo solo preguntar, permitir o bloquear (23514)',
  pg_temp.err($q$update pascaldent.clinic_agenda_settings set politica_sobrecupo = 'siempre'$q$) = '23514');
select pg_temp.check('zona horaria inexistente se rechaza', pg_temp.err($q$update pascaldent.clinic_agenda_settings set timezone = 'Marte/Olimpo'$q$) = '22023');
select pg_temp.check('la duración de un motivo es libre entre 5 y 480 minutos',
  pg_temp.err($q$insert into pascaldent.visit_reasons (clinic_id, nombre, duracion_min) values ('a0a0a0a0-0000-0000-0000-00000000000a', 'Cirugía larga', 180)$q$) = 'ok');
select pg_temp.check('la duración de un motivo: 0 minutos se rechaza', pg_temp.err($q$insert into pascaldent.visit_reasons (clinic_id, nombre, duracion_min) values ('a0a0a0a0-0000-0000-0000-00000000000a', 'Cero', 0)$q$) = '23514');

-- Horario semanal.
select pg_temp.check('save_work_hours: el sábado pasa a 8:00–13:00 y se inactiva el tramo anterior (sin borrar)',
  pascaldent.save_work_hours(null, null, '[{"dia_semana":1,"hora_inicio":"08:00","hora_fin":"18:00"},{"dia_semana":2,"hora_inicio":"08:00","hora_fin":"18:00"},{"dia_semana":3,"hora_inicio":"08:00","hora_fin":"18:00"},{"dia_semana":4,"hora_inicio":"08:00","hora_fin":"18:00"},{"dia_semana":5,"hora_inicio":"08:00","hora_fin":"18:00"},{"dia_semana":6,"hora_inicio":"08:00","hora_fin":"13:00"}]') = 1);
select pg_temp.check('save_work_hours: …quedan 6 tramos activos y el del sábado anterior inactivo, sin borrar',
  (select count(*) from pascaldent.work_hours where activo and professional_id is null) = 6
  and (select count(*) from pascaldent.work_hours where not activo and dia_semana = 6) = 1);
select pg_temp.check('save_work_hours: es idempotente (no duplica)',
  pascaldent.save_work_hours(null, null, '[{"dia_semana":6,"hora_inicio":"08:00","hora_fin":"13:00"}]') = 0);
select pg_temp.check('save_work_hours: …y con solo el sábado quedan 1 tramo activo', (select count(*) from pascaldent.work_hours where activo and professional_id is null) = 1);
select pg_temp.check('save_work_hours: horario propio de un profesional con almuerzo (dos tramos)',
  pascaldent.save_work_hours('a5000000-0000-0000-0000-000000000001', null, '[{"dia_semana":1,"hora_inicio":"08:00","hora_fin":"12:00"},{"dia_semana":1,"hora_inicio":"14:00","hora_fin":"18:00"}]') = 2);
select pg_temp.check('save_work_hours: …el profesional tiene 2 tramos propios', (select count(*) from pascaldent.work_hours where activo and professional_id = 'a5000000-0000-0000-0000-000000000001') = 2);
select pg_temp.check('hora de fin debe ser posterior al inicio (23514)',
  pg_temp.err($q$select pascaldent.save_work_hours(null, null, '[{"dia_semana":1,"hora_inicio":"10:00","hora_fin":"09:00"}]')$q$) = '23514');

-- Bloqueo (almuerzo) y política «permitir».
insert into pascaldent.schedule_blocks (id, clinic_id, professional_id, inicio, fin, tipo, motivo)
values ('a8000000-0000-0000-0000-000000000001', 'a0a0a0a0-0000-0000-0000-00000000000a', 'a5000000-0000-0000-0000-000000000001', '2026-12-22 13:00-05', '2026-12-22 14:00-05', 'almuerzo', 'Almuerzo');
select pg_temp.check('bloqueo: agendar en el almuerzo sin sobrecupo → P0001',
  pg_temp.err($q$insert into pascaldent.appointments (clinic_id, branch_id, professional_id, patient_id, inicio, fin)
    values ('a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', 'a6000000-0000-0000-0000-000000000002', '2026-12-22 13:15-05', '2026-12-22 13:45-05')$q$) = 'P0001:conflicto');
select pg_temp.check('bloqueo: el bloqueo de un profesional no afecta a otro',
  (select count(*) from pascaldent.appointment_conflicts('a5000000-0000-0000-0000-000000000002', null, '2026-12-22 13:15-05', '2026-12-22 13:45-05')) = 0);
update pascaldent.schedule_blocks set activo = false where id = 'a8000000-0000-0000-0000-000000000001';
select pg_temp.check('bloqueo inactivo ya no choca',
  (select count(*) from pascaldent.appointment_conflicts('a5000000-0000-0000-0000-000000000001', null, '2026-12-22 13:15-05', '2026-12-22 13:45-05')) = 0);

update pascaldent.clinic_agenda_settings set politica_sobrecupo = 'permitir';
select pg_temp.check('permitir: el choque con sobrecupo = true se acepta',
  pg_temp.err($q$insert into pascaldent.appointments (id, clinic_id, branch_id, professional_id, patient_id, inicio, fin, sobrecupo)
    values ('a7000000-0000-0000-0000-000000000005', 'a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', 'a6000000-0000-0000-0000-000000000002', '2026-12-22 11:10-05', '2026-12-22 11:40-05', true)$q$) = 'ok');
select pg_temp.check('permitir: sin la marca de sobrecupo la base igual protege (P0001)',
  pg_temp.err($q$insert into pascaldent.appointments (clinic_id, branch_id, professional_id, patient_id, inicio, fin)
    values ('a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', 'a6000000-0000-0000-0000-000000000002', '2026-12-22 11:10-05', '2026-12-22 11:40-05')$q$) = 'P0001:conflicto');

update pascaldent.clinic_agenda_settings set politica_sobrecupo = 'bloquear';
select pg_temp.check('bloquear: aun con sobrecupo = true el choque se rechaza (P0001, pista «bloqueado»)',
  pg_temp.err($q$insert into pascaldent.appointments (clinic_id, branch_id, professional_id, patient_id, inicio, fin, sobrecupo)
    values ('a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', 'a6000000-0000-0000-0000-000000000002', '2026-12-22 11:10-05', '2026-12-22 11:40-05', true)$q$) = 'P0001:bloqueado');
select pg_temp.check('bloquear: sin choque se agenda con normalidad',
  pg_temp.err($q$insert into pascaldent.appointments (clinic_id, branch_id, professional_id, patient_id, inicio, fin)
    values ('a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', 'a6000000-0000-0000-0000-000000000002', '2026-12-24 08:00-05', '2026-12-24 08:30-05')$q$) = 'ok');
update pascaldent.clinic_agenda_settings set politica_sobrecupo = 'preguntar';

-- Profesional inactivo no recibe citas.
update pascaldent.professionals set activo = false where id = 'a5000000-0000-0000-0000-000000000002';
select pg_temp.check('profesional inactivo no recibe citas nuevas (P0001)',
  pg_temp.err($q$insert into pascaldent.appointments (clinic_id, branch_id, professional_id, patient_id, inicio, fin)
    values ('a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000002', 'a6000000-0000-0000-0000-000000000002', '2026-12-24 09:00-05', '2026-12-24 09:30-05')$q$) = 'P0001:profesional_inactivo');

-- Auditoría (la lee el dueño).
select pg_temp.check('auditoría: altas de cita y cambio de estado quedan en audit_log',
  (select count(*) from pascaldent.audit_log where action = 'appointment.insert' and clinic_id = 'a0a0a0a0-0000-0000-0000-00000000000a') >= 4
  and exists (select 1 from pascaldent.audit_log where action = 'appointment.cancelada' and record_id = 'a7000000-0000-0000-0000-000000000003'
              and (old_data ->> 'estado') = 'agendada' and (new_data ->> 'estado') = 'cancelada'));
select pg_temp.check('auditoría: configuración, horarios, profesionales y bloqueos también',
  exists (select 1 from pascaldent.audit_log where action = 'agenda_settings.update')
  and exists (select 1 from pascaldent.audit_log where action = 'work_hours.insert')
  and exists (select 1 from pascaldent.audit_log where action = 'work_hours.update')
  and exists (select 1 from pascaldent.audit_log where action = 'schedule_block.insert')
  and exists (select 1 from pascaldent.audit_log where action = 'professional.update'));
select pg_temp.check('auditoría: guarda quién hizo el cambio',
  exists (select 1 from pascaldent.audit_log where action = 'appointment.cancelada' and user_id = 'a1111111-0000-0000-0000-000000000002'));
select pg_temp.check('auditoría: no se puede alterar', pg_temp.err($q$update pascaldent.audit_log set action = 'x' where action like 'appointment.%'$q$) = '42501');
select pg_temp.check('dueña G no ve la auditoría de H', (select count(*) from pascaldent.audit_log where clinic_id = 'b0b0b0b0-0000-0000-0000-00000000000b') = 0);

-- ───────── Feature «agenda» apagada ─────────
reset role;
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) values ('a0a0a0a0-0000-0000-0000-00000000000a', 'agenda', false);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1111111-0000-0000-0000-000000000002"}', true);
select pg_temp.check('feature apagada: no ve citas, motivos, horarios ni configuración',
  (select count(*) from pascaldent.appointments) = 0 and (select count(*) from pascaldent.visit_reasons) = 0
  and (select count(*) from pascaldent.work_hours) = 0 and (select count(*) from pascaldent.professionals) = 0
  and (select count(*) from pascaldent.clinic_agenda_settings) = 0 and (select count(*) from pascaldent.appointment_status_log) = 0);
select pg_temp.check('feature apagada: no puede agendar (42501)',
  pg_temp.err($q$insert into pascaldent.appointments (clinic_id, branch_id, professional_id, patient_id, inicio, fin)
    values ('a0a0a0a0-0000-0000-0000-00000000000a', 'a3000000-0000-0000-0000-000000000001', 'a5000000-0000-0000-0000-000000000001', 'a6000000-0000-0000-0000-000000000001', '2026-12-28 09:00-05', '2026-12-28 09:30-05')$q$) = '42501');
select pg_temp.check('feature apagada: ensure_default_branch se niega (42501)', pg_temp.err('select pascaldent.ensure_default_branch()') = '42501');
reset role;
select set_config('request.jwt.claims', '{"sub":"a1111111-0000-0000-0000-000000000001"}', true);
set local role authenticated;
select pg_temp.check('feature apagada: ni la dueña escribe configuración (42501)',
  pg_temp.err($q$insert into pascaldent.visit_reasons (clinic_id, nombre, duracion_min) values ('a0a0a0a0-0000-0000-0000-00000000000a', 'Con feature apagada', 10)$q$) = '42501');
reset role;

-- La clínica H sigue con su agenda.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b2222222-0000-0000-0000-000000000001"}', true);
select pg_temp.check('H: sigue viendo su cita y solo la suya', (select count(*) from pascaldent.appointments) = 1);
reset role;
set local role anon;
select pg_temp.check('anon: sin acceso a la agenda (42501)', pg_temp.err('select * from pascaldent.appointments') = '42501' and pg_temp.err('select * from pascaldent.holidays_co') = '42501');
reset role;

rollback;
