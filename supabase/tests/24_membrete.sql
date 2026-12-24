-- Membrete: quién lo cambia, qué queda guardado, el recibo conserva el suyo y los logotipos no se cruzan entre clínicas.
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

select pg_temp.check('recepción no cambia el membrete', pg_temp.haz('23000000-0000-4000-8000-000000000004', $q$select pascaldent.save_letterhead('{"nombre":"Otra"}')$q$) = '42501:solo_admin');
select pg_temp.check('nadie escribe la tabla directamente',
  pg_temp.haz('23000000-0000-4000-8000-000000000001', $q$insert into pascaldent.clinic_letterhead (clinic_id) values ('23a00000-0000-4000-8000-00000000000a')$q$) = '42501');
select pg_temp.check('la dueña guarda nombre, contacto y logotipo', pg_temp.haz('23000000-0000-4000-8000-000000000001', $q$select pascaldent.save_letterhead(
  '{"nombre":" Sonrisa Norte ","razon_social":"Sonrisa Norte SAS","nit":"900123456","direccion":"Calle 1 # 2-3","telefono":"3001112233","ciudad":"Cúcuta","correo":"hola@sonrisa.test","web":"","pie":"Gracias",
    "logo_path":"23a00000-0000-4000-8000-00000000000a/logo/23e00000-0000-4000-8000-000000000001.png"}')$q$) = 'ok');
select pg_temp.check('quedó en la clínica, en su sede principal y en el membrete',
  (select c.name = 'Sonrisa Norte' and b.address = 'Calle 1 # 2-3' and b.phone = '3001112233' and l.nit = '900123456' and l.web is null
   from pascaldent.clinics c join pascaldent.branches b on b.clinic_id = c.id join pascaldent.clinic_letterhead l on l.clinic_id = c.id where c.id = '23a00000-0000-4000-8000-00000000000a'));
select pg_temp.check('lo lee toda la clínica y nadie más', pg_temp.vale('23000000-0000-4000-8000-000000000004', 'select count(*) from pascaldent.clinic_letterhead') = '1'
  and pg_temp.vale('23000000-0000-4000-8000-000000000006', 'select count(*) from pascaldent.clinic_letterhead') = '0');
select pg_temp.check('el logotipo de otra clínica no se acepta', pg_temp.haz('23000000-0000-4000-8000-000000000001', $q$select pascaldent.save_letterhead(
  '{"nombre":"Sonrisa","logo_path":"23b00000-0000-4000-8000-00000000000b/logo/23e00000-0000-4000-8000-000000000001.png"}')$q$) = '23514');
select pg_temp.check('nombre vacío, NIT con letras y correo sin arroba se rechazan',
  pg_temp.haz('23000000-0000-4000-8000-000000000001', $q$select pascaldent.save_letterhead('{"nombre":" "}')$q$) = '23514:nombre_invalido'
  and pg_temp.haz('23000000-0000-4000-8000-000000000001', $q$select pascaldent.save_letterhead('{"nombre":"Norte","nit":"90A"}')$q$) = '23514'
  and pg_temp.haz('23000000-0000-4000-8000-000000000001', $q$select pascaldent.save_letterhead('{"nombre":"Norte","correo":"hola"}')$q$) = '23514');
select pg_temp.check('queda en la auditoría con el antes y el después',
  (select count(*) = 1 and bool_and(old_data ->> 'nombre' = 'Perfiles' and new_data ->> 'nit' = '900123456') from pascaldent.audit_log where action = 'clinica.membrete'));

-- Recibo: copia el membrete del momento y ya no cambia.
insert into pascaldent.cash_sessions (id, clinic_id, user_id, base) values ('23f20000-0000-4000-8000-000000000001', '23a00000-0000-4000-8000-00000000000a', '23000000-0000-4000-8000-000000000001', 0);
insert into pascaldent.payments (id, clinic_id, session_id, patient_id, total, asignado, a_favor, idempotency_key) values
  ('23f00000-0000-4000-8000-000000000001', '23a00000-0000-4000-8000-00000000000a', '23f20000-0000-4000-8000-000000000001', '23c00000-0000-4000-8000-000000000001', 1000, 0, 1000, gen_random_uuid());
insert into pascaldent.receipts (id, clinic_id, payment_id, patient_id, numero, datos)
values ('23f10000-0000-4000-8000-000000000001', '23a00000-0000-4000-8000-00000000000a', '23f00000-0000-4000-8000-000000000001', '23c00000-0000-4000-8000-000000000001', 1, '{"clinica":"Sonrisa Norte"}');
select pg_temp.check('la dueña cambia el NIT después', pg_temp.haz('23000000-0000-4000-8000-000000000001', $q$select pascaldent.save_letterhead('{"nombre":"Sonrisa Norte","nit":"800999888"}')$q$) = 'ok');
select pg_temp.check('el recibo conserva el NIT y el logotipo con que se emitió',
  (select datos -> 'membrete' ->> 'nit' = '900123456' and datos -> 'membrete' ->> 'logo_path' like '%0001.png' from pascaldent.receipts where id = '23f10000-0000-4000-8000-000000000001'));

-- Archivos.
select pg_temp.check('la dueña sube su logotipo; recepción no; ni en carpeta ajena ni otro formato',
  pg_temp.haz('23000000-0000-4000-8000-000000000001', $q$insert into storage.objects (bucket_id, name) values ('pascaldent-marca', '23a00000-0000-4000-8000-00000000000a/logo/23e00000-0000-4000-8000-000000000001.png')$q$) = 'ok'
  and pg_temp.haz('23000000-0000-4000-8000-000000000004', $q$insert into storage.objects (bucket_id, name) values ('pascaldent-marca', '23a00000-0000-4000-8000-00000000000a/logo/23e00000-0000-4000-8000-000000000002.png')$q$) = '42501'
  and pg_temp.haz('23000000-0000-4000-8000-000000000001', $q$insert into storage.objects (bucket_id, name) values ('pascaldent-marca', '23b00000-0000-4000-8000-00000000000b/logo/23e00000-0000-4000-8000-000000000003.png')$q$) = '42501'
  and pg_temp.haz('23000000-0000-4000-8000-000000000001', $q$insert into storage.objects (bucket_id, name) values ('pascaldent-marca', '23a00000-0000-4000-8000-00000000000a/logo/23e00000-0000-4000-8000-000000000004.svg')$q$) = '42501');
select pg_temp.check('lo ve toda la clínica y nadie de otra',
  pg_temp.vale('23000000-0000-4000-8000-000000000004', $q$select count(*) from storage.objects where bucket_id = 'pascaldent-marca'$q$) = '1'
  and pg_temp.vale('23000000-0000-4000-8000-000000000006', $q$select count(*) from storage.objects where bucket_id = 'pascaldent-marca'$q$) = '0');

rollback;
