-- Ayuda: cada quien ve solo su avance; las dudas solo las lee la plataforma y no guardan datos de pacientes.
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

insert into auth.users (id, email) values ('25000000-0000-4000-8000-0000000000aa', 'plataforma25@x.test');
insert into pascaldent.profiles (user_id, is_platform_admin) values ('25000000-0000-4000-8000-0000000000aa', true)
  on conflict (user_id) do update set is_platform_admin = true;
select pg_temp.check('guarda su avance y no el de otro',
  pg_temp.haz('23000000-0000-4000-8000-000000000004', $q$insert into pascaldent.help_progress (user_id, guia) values ('23000000-0000-4000-8000-000000000004', 'agendar')$q$) = 'ok'
  and pg_temp.haz('23000000-0000-4000-8000-000000000004', $q$insert into pascaldent.help_progress (user_id, guia) values ('23000000-0000-4000-8000-000000000001', 'agendar')$q$) = '42501');
select pg_temp.check('cada quien ve solo el suyo', pg_temp.vale('23000000-0000-4000-8000-000000000004', 'select count(*) from pascaldent.help_progress') = '1'
  and pg_temp.vale('23000000-0000-4000-8000-000000000001', 'select count(*) from pascaldent.help_progress') = '0');
select pg_temp.check('recepción deja una duda', pg_temp.haz('23000000-0000-4000-8000-000000000004',
  $q$select pascaldent.log_help_question('cita de ana@x.co cc 1.090.123.456', '/pacientes/23c00000-0000-4000-8000-000000000001', 'sin_respuesta')$q$) = 'ok');
select pg_temp.check('sin correo, documento ni paciente', (select texto = 'cita de [correo] cc [número]' and pantalla = '/pacientes/…' and rol = 'recepcion' from pascaldent.help_questions));
select pg_temp.check('no se escribe directo ni la lee la clínica',
  pg_temp.haz('23000000-0000-4000-8000-000000000004', $q$insert into pascaldent.help_questions (pantalla, texto, motivo) values ('/', 'xx', 'no_sirvio')$q$) = '42501'
  and pg_temp.vale('23000000-0000-4000-8000-000000000001', 'select count(*) from pascaldent.help_questions') = '0'
  and pg_temp.haz('23000000-0000-4000-8000-000000000001', $q$select pascaldent.review_help_questions('{}')$q$) = '42501');
select pg_temp.check('la plataforma la lee', pg_temp.vale('25000000-0000-4000-8000-0000000000aa', 'select count(*) from pascaldent.help_questions') = '1');
select pg_temp.check('la plataforma la revisa', pg_temp.haz('25000000-0000-4000-8000-0000000000aa', $q$select pascaldent.review_help_questions(array(select id from pascaldent.help_questions))$q$) = 'ok');
select pg_temp.check('queda revisada', (select bool_and(revisada_en is not null) from pascaldent.help_questions));
select pg_temp.check('sobre el tope no guarda más, sin dar error', pg_temp.haz('23000000-0000-4000-8000-000000000004',
  $q$select pascaldent.log_help_question('duda ' || g, '/agenda', 'sin_respuesta') from generate_series(1, 60) g$q$) = 'ok');
select pg_temp.check('tope de 40 al día', (select count(*) = 40 from pascaldent.help_questions));
rollback;
