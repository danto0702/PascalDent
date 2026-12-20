-- Prueba de la cascada plan → clínica → rol → usuario, con dependencias y modos de interfaz (núcleo SQL).
\set ON_ERROR_STOP on
begin;

create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FALLA: %', label; end if;
  raise notice 'OK: %', label;
end $$;
create function pg_temp.fe(clinic uuid, u uuid, code text) returns boolean language sql as
  $$ select pascaldent._feature_enabled_core(clinic, u, code) $$;

insert into auth.users (id) values ('dddddddd-0000-0000-0000-000000000001'), ('dddddddd-0000-0000-0000-000000000002');
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select 'd0000000-0000-0000-0000-00000000000d', 'Clínica D', 'clinica-d', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.profiles (user_id, clinic_id, role_id)
select 'dddddddd-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000d', id from pascaldent.roles where code = 'recepcion' and clinic_id is null;
insert into pascaldent.profiles (user_id, clinic_id, role_id)
select 'dddddddd-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-00000000000d', id from pascaldent.roles where code = 'owner' and clinic_id is null;

\set c 'd0000000-0000-0000-0000-00000000000d'
\set recep 'dddddddd-0000-0000-0000-000000000001'
\set owner 'dddddddd-0000-0000-0000-000000000002'

-- Plan limita: pro no incluye rips ni sucursales, aunque se active en clínica/usuario.
select pg_temp.check('plan pro: rips fuera del plan', not pg_temp.fe(:'c', :'owner', 'rips'));
insert into pascaldent.clinic_features values (:'c', 'rips', true);
insert into pascaldent.user_features values (:'owner', :'c', 'rips', true);
select pg_temp.check('plan limita: clínica y usuario no habilitan rips', not pg_temp.fe(:'c', :'owner', 'rips'));
select pg_temp.check('plan pro: agenda disponible', pg_temp.fe(:'c', :'owner', 'agenda'));

-- Clínica apaga un módulo → se apaga para el dueño.
insert into pascaldent.clinic_features values (:'c', 'reportes', false);
select pg_temp.check('clínica apaga reportes', not pg_temp.fe(:'c', :'owner', 'reportes'));
-- Usuario sobrescribe al rol: recepción no tiene historia_clinica por rol; el usuario la enciende.
select pg_temp.check('rol recepcion: historia_clinica apagada', not pg_temp.fe(:'c', :'recep', 'historia_clinica'));
insert into pascaldent.user_features values (:'recep', :'c', 'historia_clinica', true);
select pg_temp.check('usuario sobrescribe al rol (enciende)', pg_temp.fe(:'c', :'recep', 'historia_clinica'));
-- Y a la inversa: usuario apaga lo que el rol deja pasar.
insert into pascaldent.user_features values (:'recep', :'c', 'agenda', false);
select pg_temp.check('usuario sobrescribe al rol (apaga agenda)', not pg_temp.fe(:'c', :'recep', 'agenda'));
-- Dependencias: sin agenda, recordatorios (depende de agenda) también cae para ese usuario.
select pg_temp.check('depends_on: recordatorios cae si agenda está apagada', not pg_temp.fe(:'c', :'recep', 'recordatorios'));
select pg_temp.check('depends_on: otro usuario conserva recordatorios', pg_temp.fe(:'c', :'owner', 'recordatorios'));
-- Rol más específico que clínica: clínica apaga caja, rol de la clínica la enciende → gana el rol.
insert into pascaldent.clinic_features values (:'c', 'caja', false);
select pg_temp.check('clínica apaga caja (dueño sin override)', not pg_temp.fe(:'c', :'owner', 'caja'));
insert into pascaldent.roles (clinic_id, code, name) values (:'c', 'cajero_extra', 'Cajero extra');
-- Modo simple: sin fila de clínica, manda el modo.
update pascaldent.clinics set ui_mode_code = 'simple' where id = :'c';
select pg_temp.check('modo simple oculta consentimientos', not pg_temp.fe(:'c', :'owner', 'consentimientos'));
select pg_temp.check('modo simple mantiene pacientes', pg_temp.fe(:'c', :'owner', 'pacientes'));
select pg_temp.check('fila explícita de clínica gana al modo (rips sigue fuera por plan)', not pg_temp.fe(:'c', :'owner', 'rips'));
insert into pascaldent.clinic_features values (:'c', 'consentimientos', true);
select pg_temp.check('clínica enciende consentimientos pese al modo simple', pg_temp.fe(:'c', :'owner', 'consentimientos'));
-- Dependencia transitiva: cobros_flexibles → caja (apagada) → falso.
insert into pascaldent.clinic_features values (:'c', 'cobros_flexibles', true);
select pg_temp.check('depends_on: cobros_flexibles cae si caja está apagada', not pg_temp.fe(:'c', :'owner', 'cobros_flexibles'));
-- Todas las dependencias del catálogo existen.
select pg_temp.check('catálogo: toda dependencia existe como feature',
  not exists (select 1 from pascaldent.features f, unnest(f.depends_on) d where d not in (select code from pascaldent.features)));

rollback;
