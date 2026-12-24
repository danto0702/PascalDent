-- Perfiles y niveles: el administrador entra a la historia solo si atiende, el auxiliar integral consulta y cobra sin escribir la historia,
-- cambio de rol desde la plataforma y nivel de la clínica.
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

-- Actúa como un usuario de verdad: rol authenticated con su sesión.
create function pg_temp.haz(uid text, sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid)::text, true);
  set local role authenticated;
  v := pg_temp.err(sql);
  reset role;
  return v;
end $$;
create function pg_temp.vale(uid text, sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid)::text, true);
  set local role authenticated;
  execute sql into v;
  reset role;
  return v;
end $$;

insert into auth.users (id, email) select ('23000000-0000-4000-8000-00000000000' || n)::uuid, 'u' || n || '@perfiles' from generate_series(1, 7) n;
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select x.id::uuid, x.n, x.s, p.id, 'completo' from pascaldent.plans p,
  (values ('23a00000-0000-4000-8000-00000000000a', 'Perfiles', 'perfiles'), ('23b00000-0000-4000-8000-00000000000b', 'Otra', 'otra-perfiles')) x(id, n, s) where p.code = 'premium';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select ('23000000-0000-4000-8000-00000000000' || u.n)::uuid, '23a00000-0000-4000-8000-00000000000a', r.id, u.nombre
from (values (1, 'owner', 'Dueña'), (2, 'admin', 'Admin'), (3, 'auxiliar', 'Auxiliar'), (4, 'recepcion', 'Laura Gómez'), (5, 'admin', 'Admin Dos')) u(n, rol, nombre)
join pascaldent.roles r on r.code = u.rol and r.clinic_id is null;
insert into pascaldent.profiles (user_id, is_platform_admin, full_name) values ('23000000-0000-4000-8000-000000000007', true, 'Plataforma');
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name) select '23000000-0000-4000-8000-000000000006', '23b00000-0000-4000-8000-00000000000b', id, 'Dueño B' from pascaldent.roles where code = 'owner' and clinic_id is null;
insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos, telefono_movil)
values ('23c00000-0000-4000-8000-000000000001', '23a00000-0000-4000-8000-00000000000a', 'CC', '23230001', 'Ana', 'Perfil', '3001112233');
insert into pascaldent.professionals (id, clinic_id, nombre) values
  ('23d00000-0000-4000-8000-000000000001', '23a00000-0000-4000-8000-00000000000a', ' laura gómez '),
  ('23d00000-0000-4000-8000-000000000002', '23a00000-0000-4000-8000-00000000000a', 'Sin cuenta');

create function pg_temp.perfil(uid text, u text, rol text, atiende boolean) returns text language sql as $$
  select pg_temp.haz(uid, format('select pascaldent.set_user_profile(%L, %L, %L)', u, (select id from pascaldent.roles where code = rol and clinic_id is null), atiende))
$$;
create function pg_temp.puede(uid text) returns text language sql as $$
  select pg_temp.vale(uid, 'select concat_ws('','', pascaldent.can_read_history(), pascaldent.can_write_history())')
$$;

-- ───────── Administrador: la historia depende de «también atiende pacientes» ─────────
select pg_temp.check('la dueña lee y escribe la historia sin estar en la agenda', pg_temp.puede('23000000-0000-4000-8000-000000000001') = 't,t');
select pg_temp.check('el administrador que no atiende no lee ni escribe la historia', pg_temp.puede('23000000-0000-4000-8000-000000000002') = 'f,f');
select pg_temp.check('el administrador que no atiende sí hace firmar consentimientos', pg_temp.vale('23000000-0000-4000-8000-000000000002', 'select pascaldent.can_reception_sign()') = 'true');
select pg_temp.check('un administrador no se vincula a sí mismo a un profesional',
  pg_temp.haz('23000000-0000-4000-8000-000000000002', $q$update pascaldent.professionals set profile_id = '23000000-0000-4000-8000-000000000002' where id = '23d00000-0000-4000-8000-000000000002'$q$) = '42501:solo_dueno_atiende');
select pg_temp.check('ni crea un profesional nuevo con su cuenta',
  pg_temp.haz('23000000-0000-4000-8000-000000000002', $q$insert into pascaldent.professionals (clinic_id, nombre, profile_id) values ('23a00000-0000-4000-8000-00000000000a', 'Yo', '23000000-0000-4000-8000-000000000002')$q$) = '42501:solo_dueno_atiende');
select pg_temp.check('ni vincula a otro administrador',
  pg_temp.haz('23000000-0000-4000-8000-000000000002', $q$update pascaldent.professionals set profile_id = '23000000-0000-4000-8000-000000000005' where id = '23d00000-0000-4000-8000-000000000002'$q$) = '42501:solo_dueno_atiende');
select pg_temp.check('la dueña sí puede vincular al administrador',
  pg_temp.haz('23000000-0000-4000-8000-000000000001', $q$update pascaldent.professionals set profile_id = '23000000-0000-4000-8000-000000000005' where id = '23d00000-0000-4000-8000-000000000002'$q$) = 'ok');
select pg_temp.check('y entonces lee y escribe la historia', pg_temp.puede('23000000-0000-4000-8000-000000000005') = 't,t');
select pg_temp.check('el que atiende firma como profesional, no como recepción', pg_temp.vale('23000000-0000-4000-8000-000000000005', 'select pascaldent.can_reception_sign()') = 'false');
select pg_temp.check('el administrador vinculado puede editar su propio color',
  pg_temp.haz('23000000-0000-4000-8000-000000000005', $q$update pascaldent.professionals set color = '#0F766E' where id = '23d00000-0000-4000-8000-000000000002'$q$) = 'ok');
select pg_temp.haz('23000000-0000-4000-8000-000000000001', $q$update pascaldent.professionals set activo = false where id = '23d00000-0000-4000-8000-000000000002'$q$);
select pg_temp.check('desactivado en la agenda pierde la historia', pg_temp.puede('23000000-0000-4000-8000-000000000005') = 'f,f');
select pg_temp.check('y no puede reactivarse él mismo',
  pg_temp.haz('23000000-0000-4000-8000-000000000005', $q$update pascaldent.professionals set activo = true where id = '23d00000-0000-4000-8000-000000000002'$q$) = '42501:solo_dueno_atiende');

-- ───────── Auxiliar integral ─────────
select pg_temp.check('el auxiliar consulta la historia y no la escribe', pg_temp.puede('23000000-0000-4000-8000-000000000003') = 't,f');
select pg_temp.check('el auxiliar no crea historias',
  pg_temp.haz('23000000-0000-4000-8000-000000000003', $q$insert into pascaldent.clinical_records (clinic_id, patient_id) values ('23a00000-0000-4000-8000-00000000000a', '23c00000-0000-4000-8000-000000000001')$q$) like '42501%');
select pg_temp.check('el auxiliar cobra, ve la cuenta, arma presupuestos, llena RIPS y hace firmar; no ejecuta, ni confirma pagos, ni ve todas las cajas',
  pg_temp.vale('23000000-0000-4000-8000-000000000003', $q$select concat_ws(',', pascaldent.can_collect(), pascaldent.can_view_account(), pascaldent.can_read_budgets(), pascaldent.can_write_budgets(), pascaldent.can_fill_patient_rips(),
    pascaldent.can_reception_sign(), pascaldent.can_execute_budgets(), pascaldent.can_verify_payments(), pascaldent.can_see_all_cash(), pascaldent.is_clinic_admin())$q$) = 't,t,t,t,t,t,f,f,f,f');
select pg_temp.check('al auxiliar solo le faltan reportes y administración',
  pg_temp.vale('23000000-0000-4000-8000-000000000003', $q$select string_agg(code, ',' order by code) from pascaldent.features f
    where pascaldent.feature_enabled('23a00000-0000-4000-8000-00000000000a', auth.uid(), code)
      and code in ('agenda', 'pacientes', 'historia_clinica', 'odontograma', 'evoluciones', 'recetas', 'consentimientos', 'recordatorios', 'caja', 'presupuestos', 'reportes', 'rips', 'cobros_flexibles')$q$)
  = 'agenda,caja,cobros_flexibles,consentimientos,evoluciones,historia_clinica,odontograma,pacientes,presupuestos,recetas,recordatorios');
select pg_temp.check('el panel de inicio le muestra los primeros pasos', pg_temp.vale('23000000-0000-4000-8000-000000000003', $q$select pascaldent.home_summary() ? 'pasos'$q$) = 'true');

-- ───────── Cambiar el perfil desde la plataforma ─────────
select pg_temp.check('ni la dueña ni el administrador cambian roles', pg_temp.perfil('23000000-0000-4000-8000-000000000001', '23000000-0000-4000-8000-000000000002', 'owner', true) = '42501:sin_permiso' and pg_temp.perfil('23000000-0000-4000-8000-000000000002', '23000000-0000-4000-8000-000000000002', 'owner', true) = '42501:sin_permiso');
select pg_temp.check('la plataforma marca que el administrador atiende', pg_temp.perfil('23000000-0000-4000-8000-000000000007', '23000000-0000-4000-8000-000000000002', 'admin', true) = 'ok');
select pg_temp.check('queda en la agenda y con historia', pg_temp.puede('23000000-0000-4000-8000-000000000002') = 't,t');
select pg_temp.check('repetirlo funciona', pg_temp.perfil('23000000-0000-4000-8000-000000000007', '23000000-0000-4000-8000-000000000002', 'admin', true) = 'ok');
select pg_temp.check('y no duplica el profesional', (select count(*) from pascaldent.professionals where profile_id = '23000000-0000-4000-8000-000000000002') = 1);
insert into pascaldent.branches (clinic_id, name) values ('23a00000-0000-4000-8000-00000000000a', 'Sede');
insert into pascaldent.appointments (clinic_id, branch_id, professional_id, patient_id, inicio, fin)
select x.clinic_id, b.id, x.id, '23c00000-0000-4000-8000-000000000001', now() + interval '3 days', now() + interval '3 days 30 minutes'
from pascaldent.professionals x join lateral (select id from pascaldent.branches where clinic_id = x.clinic_id limit 1) b on true where x.profile_id = '23000000-0000-4000-8000-000000000002';
select pg_temp.check('la cita de prueba quedó puesta', (select count(*) from pascaldent.appointments where clinic_id = '23a00000-0000-4000-8000-00000000000a') = 1);
select pg_temp.check('al quitar la marca avisa de las citas que ya tenía',
  pg_temp.vale('23000000-0000-4000-8000-000000000007', format('select pascaldent.set_user_profile(%L, %L, false)->>''citas_futuras''', '23000000-0000-4000-8000-000000000002', (select role_id from pascaldent.profiles where user_id = '23000000-0000-4000-8000-000000000002'))) = '1');
select pg_temp.check('pierde la historia y conserva el registro de la agenda', pg_temp.puede('23000000-0000-4000-8000-000000000002') = 'f,f' and (select not activo from pascaldent.professionals where profile_id = '23000000-0000-4000-8000-000000000002'));
select pg_temp.check('recepción pasa a profesional', pg_temp.perfil('23000000-0000-4000-8000-000000000007', '23000000-0000-4000-8000-000000000004', 'profesional', false) = 'ok');
select pg_temp.check('y usa el registro que ya tenía en la agenda, sin duplicarlo',
  (select profile_id = '23000000-0000-4000-8000-000000000004' and activo from pascaldent.professionals where id = '23d00000-0000-4000-8000-000000000001') and pg_temp.puede('23000000-0000-4000-8000-000000000004') = 't,t');
select pg_temp.check('de profesional a caja', pg_temp.perfil('23000000-0000-4000-8000-000000000007', '23000000-0000-4000-8000-000000000004', 'caja', true) = 'ok');
select pg_temp.check('sale de la agenda y de la historia aunque se pida que atienda', pg_temp.puede('23000000-0000-4000-8000-000000000004') = 'f,f'
  and (select not activo from pascaldent.professionals where id = '23d00000-0000-4000-8000-000000000001'));
select pg_temp.check('la clínica no se queda sin dueño', pg_temp.perfil('23000000-0000-4000-8000-000000000007', '23000000-0000-4000-8000-000000000001', 'admin', false) = '23514:ultimo_dueno');
select pg_temp.check('a un super administrador no se le pone rol', pg_temp.perfil('23000000-0000-4000-8000-000000000007', '23000000-0000-4000-8000-000000000007', 'owner', false) = '23503:no_existe');
select pg_temp.check('los cambios quedan en la auditoría', (select count(*) from pascaldent.audit_log where action = 'usuario.perfil' and clinic_id = '23a00000-0000-4000-8000-00000000000a') = 5);
select pg_temp.haz('23000000-0000-4000-8000-000000000001', $q$update pascaldent.professionals set activo = true where id = '23d00000-0000-4000-8000-000000000002'$q$);
select pg_temp.check('la lista de quienes atienden es solo de la plataforma',
  pg_temp.vale('23000000-0000-4000-8000-000000000007', $q$select count(*) from pascaldent.usuarios_que_atienden() u where u = '23000000-0000-4000-8000-000000000005'$q$) = '1'
  and pg_temp.vale('23000000-0000-4000-8000-000000000001', 'select count(*) from pascaldent.usuarios_que_atienden()') = '0');

-- ───────── Nivel ─────────
select pg_temp.check('la dueña no cambia el nivel; la plataforma sí; solo de 1 a 4',
  pg_temp.haz('23000000-0000-4000-8000-000000000001', $q$update pascaldent.clinics set nivel = 2 where id = '23a00000-0000-4000-8000-00000000000a'$q$) = '42501'
  and pg_temp.haz('23000000-0000-4000-8000-000000000007', $q$update pascaldent.clinics set nivel = 2 where id = '23a00000-0000-4000-8000-00000000000a'$q$) = 'ok'
  and pg_temp.haz('23000000-0000-4000-8000-000000000007', $q$update pascaldent.clinics set nivel = 5 where id = '23a00000-0000-4000-8000-00000000000a'$q$) = '23514');

rollback;
