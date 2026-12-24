-- Firma guardada para presupuestos: cada quien la suya, la de la clínica solo la administración, y nada se borra.
\set ON_ERROR_STOP on
begin;
create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FALLA: %', label; end if;
  raise notice 'OK: %', label;
end $$;
create function pg_temp.haz(n int, sql text) returns text language plpgsql as $$
declare v text := 'ok';
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '27000000-0000-4000-8000-00000000000' || n)::text, true);
  set local role authenticated;
  begin execute sql; exception when others then v := sqlstate; end;
  reset role;
  return v;
end $$;
create function pg_temp.vale(n int, sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '27000000-0000-4000-8000-00000000000' || n)::text, true);
  set local role authenticated;
  execute sql into v;
  reset role;
  return v;
end $$;
create function pg_temp.firma(prof text, n int, clinica text default 'a') returns text language sql as $$
  select format($q$select pascaldent.save_budget_signature('{"professional_id":%s,"nombre":"Firma %s","cargo":"Reg. 1","path":"27%s00000-0000-4000-8000-00000000000%s/firmas/27e00000-0000-4000-8000-00000000000%s.png","sha256":"%s"}')$q$,
    coalesce('"27d00000-0000-4000-8000-00000000000' || prof || '"', 'null'), n, clinica, clinica, n, repeat('a', 64))
$$;

insert into auth.users (id, email) select ('27000000-0000-4000-8000-00000000000' || n)::uuid, 'u' || n || '@firmas' from generate_series(1, 6) n;
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code)
select x.id::uuid, x.n, x.s, p.id, 'simple' from pascaldent.plans p,
  (values ('27a00000-0000-4000-8000-00000000000a', 'Firmas', 'firmas'), ('27b00000-0000-4000-8000-00000000000b', 'Otra', 'otra-firmas')) x(id, n, s) where p.code = 'basico';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select ('27000000-0000-4000-8000-00000000000' || u.n)::uuid, u.c::uuid, r.id, u.rol
from (values (1, 'owner', '27a00000-0000-4000-8000-00000000000a'), (2, 'profesional', '27a00000-0000-4000-8000-00000000000a'), (3, 'profesional', '27a00000-0000-4000-8000-00000000000a'),
  (4, 'recepcion', '27a00000-0000-4000-8000-00000000000a'), (5, 'owner', '27b00000-0000-4000-8000-00000000000b')) u(n, rol, c)
join pascaldent.roles r on r.code = u.rol and r.clinic_id is null;
insert into pascaldent.professionals (id, clinic_id, nombre, profile_id) values
  ('27d00000-0000-4000-8000-000000000002', '27a00000-0000-4000-8000-00000000000a', 'Con usuario', '27000000-0000-4000-8000-000000000002'),
  ('27d00000-0000-4000-8000-000000000003', '27a00000-0000-4000-8000-00000000000a', 'Sin usuario', null);

select pg_temp.check('el profesional guarda la suya', pg_temp.haz(2, pg_temp.firma('2', 1)) = 'ok');
select pg_temp.check('ni la dueña ni otro profesional guardan la de quien tiene usuario', pg_temp.haz(1, pg_temp.firma('2', 2)) = '42501' and pg_temp.haz(3, pg_temp.firma('2', 2)) = '42501');
select pg_temp.check('la dueña guarda la de quien no tiene usuario y la de la clínica', pg_temp.haz(1, pg_temp.firma('3', 3)) = 'ok' and pg_temp.haz(1, pg_temp.firma(null, 4)) = 'ok');
select pg_temp.check('recepción y profesionales no guardan la de la clínica', pg_temp.haz(4, pg_temp.firma(null, 5)) = '42501' and pg_temp.haz(2, pg_temp.firma(null, 5)) = '42501');
select pg_temp.check('otra clínica no toca ni ve estas firmas', pg_temp.haz(5, pg_temp.firma('3', 5, 'b')) = '42501' and pg_temp.vale(5, 'select count(*) from pascaldent.budget_signatures') = '0');
select pg_temp.check('no se acepta un archivo de la carpeta de otra clínica', pg_temp.haz(1, pg_temp.firma(null, 5, 'b')) = '23514');
select pg_temp.check('el rechazo no retiró la vigente', (select count(*) from pascaldent.budget_signatures where clinic_id = '27a00000-0000-4000-8000-00000000000a' and professional_id is null and retirada_en is null) = 1);
select pg_temp.check('recepción las ve, para poder imprimir', pg_temp.vale(4, 'select count(*) from pascaldent.budget_signatures') = '3');
select pg_temp.check('nadie escribe la tabla directamente', pg_temp.haz(1, 'update pascaldent.budget_signatures set nombre = ''X Y''') = '42501' and pg_temp.haz(1, 'delete from pascaldent.budget_signatures') = '42501');
select pg_temp.check('cambiarla conserva la anterior como retirada', pg_temp.haz(2, pg_temp.firma('2', 6)) = 'ok');
select pg_temp.check('la anterior quedó retirada y la nueva vigente', (select count(*) filter (where retirada_en is null) = 1 and count(*) = 2 from pascaldent.budget_signatures where professional_id = '27d00000-0000-4000-8000-000000000002'));
select pg_temp.check('se puede quitar sin borrarla', pg_temp.haz(2, $q$select pascaldent.save_budget_signature('{"professional_id":"27d00000-0000-4000-8000-000000000002"}')$q$) = 'ok');
select pg_temp.check('siguen las dos, retiradas', (select count(*) = 2 and bool_and(retirada_en is not null) from pascaldent.budget_signatures where professional_id = '27d00000-0000-4000-8000-000000000002'));
select pg_temp.check('la dueña elige cuál sale; recepción no', pg_temp.haz(1, $q$select pascaldent.set_budget_signature_mode('clinica')$q$) = 'ok'
  and pg_temp.haz(4, $q$select pascaldent.set_budget_signature_mode('ninguna')$q$) = '42501' and pg_temp.haz(1, $q$select pascaldent.set_budget_signature_mode('x')$q$) = '23514');
select pg_temp.check('recepción lee la elección', pg_temp.vale(4, 'select modo from pascaldent.budget_signature_settings') = 'clinica');
select pg_temp.check('todo quedó en la auditoría', (select count(*) from pascaldent.audit_log where clinic_id = '27a00000-0000-4000-8000-00000000000a' and action like 'presupuesto.firma%') = 6);
update pascaldent.clinics set status = 'suspendida' where id = '27a00000-0000-4000-8000-00000000000a';
select pg_temp.check('una clínica en solo consulta no cambia firmas', pg_temp.haz(1, pg_temp.firma(null, 7)) <> 'ok');
rollback;
