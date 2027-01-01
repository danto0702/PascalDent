-- Descargar los datos: solo el dueño, solo lo suyo, completo, con constancia y también en solo consulta o con módulos apagados.
\set ON_ERROR_STOP on
begin;
create function pg_temp.check(n text, ok boolean) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FALLA: %', n; end if; raise notice 'OK: %', n; end $$;
create function pg_temp.negado(q text) returns boolean language plpgsql as $$
begin execute q; return false; exception when insufficient_privilege then return true; end $$;
create function pg_temp.soy(u int) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', '31000000-0000-4000-8000-00000000000' || u)::text, true) $$;
create function pg_temp.todo(p_tabla text) returns jsonb language plpgsql as $$
declare v jsonb; r jsonb := '[]'; d text := '';
begin loop v := pascaldent.data_download_page(p_tabla, d); r := r || (v -> 'filas'); exit when not (v ->> 'mas')::boolean; d := v ->> 'ultimo'; end loop; return r; end $$;

-- Una tabla nueva con datos de la clínica obliga a decidir: se entrega o se anota aquí por qué no.
select pg_temp.check('cada tabla de clínica se entrega o está exceptuada', not exists (
  select 1 from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'clinic_id' and not a.attisdropped
  where c.relnamespace = 'pascaldent'::regnamespace and c.relkind = 'r' and c.relname not in (select tabla from pascaldent._descarga_tablas())
    and c.relname not in (
      'audit_log',                                                                                -- registro interno de seguridad
      'consent_signature_requests',                                                               -- lleva llaves de firma; lo firmado está en patient_consents
      'budget_signature_settings', 'budget_signatures',                                           -- firmas guardadas para reutilizar: no se sacan
      'envios_unicos',                                                                            -- control interno para no repetir un guardado
      'evolution_snippets',                                                                       -- textos personales de cada usuario
      'clinic_features', 'role_features', 'user_features', 'patient_field_config',                -- ajustes de la aplicación
      'clinic_subscriptions', 'subscription_payments',                                            -- relación con PascalDent
      'receipt_counters', 'treatment_plan_counters', 'rips_document_counters')));                 -- contadores

insert into auth.users (id, email) select ('31000000-0000-4000-8000-00000000000' || n)::uuid, 'u' || n || '@descarga' from generate_series(1, 9) n;
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code) select v.i::uuid, v.s, v.s, p.id, 'completo' from pascaldent.plans p,
  (values ('31a00000-0000-4000-8000-00000000000a', 'des-a'), ('31b00000-0000-4000-8000-00000000000b', 'des-b')) v(i, s) where p.code = 'premium';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select ('31000000-0000-4000-8000-00000000000' || v.u)::uuid, v.c::uuid, r.id, 'Persona ' || v.u from (values (1, '31a00000-0000-4000-8000-00000000000a', 'owner'), (2, '31a00000-0000-4000-8000-00000000000a', 'admin'),
  (3, '31a00000-0000-4000-8000-00000000000a', 'profesional'), (4, '31a00000-0000-4000-8000-00000000000a', 'recepcion'), (5, '31a00000-0000-4000-8000-00000000000a', 'auxiliar'), (6, '31b00000-0000-4000-8000-00000000000b', 'owner'))
  v(u, c, r) join pascaldent.roles r on r.code = v.r and r.clinic_id is null;
insert into pascaldent.profiles (user_id, is_platform_admin, full_name) values ('31000000-0000-4000-8000-000000000008', true, 'Plataforma');
insert into pascaldent.patients (clinic_id, nombres, apellidos, tipo_documento, numero_documento) select '31a00000-0000-4000-8000-00000000000a', 'Paciente ' || n, 'Prueba', 'CC', '31' || lpad(n::text, 6, '0') from generate_series(1, 2345) n;
insert into pascaldent.patients (clinic_id, nombres, apellidos, tipo_documento, numero_documento) select '31b00000-0000-4000-8000-00000000000b', 'Ajeno ' || n, 'Prueba', 'CC', '3200' || n from generate_series(1, 3) n;

set local role authenticated;
do $$ begin
  for u in 2..5 loop perform pg_temp.soy(u); perform pg_temp.check('persona ' || u || ' no descarga', pg_temp.negado('select pascaldent.start_data_download()') and pg_temp.negado($q$select pascaldent.data_download_page('patients')$q$)); end loop;
  perform pg_temp.soy(8); perform pg_temp.check('la plataforma tampoco', pg_temp.negado('select pascaldent.start_data_download()'));
  perform pg_temp.soy(1); perform pg_temp.check('sin abrir la descarga no hay páginas', pg_temp.negado($q$select pascaldent.data_download_page('patients')$q$));
end $$;
select pg_temp.check('el dueño la abre con los conteos', (pascaldent.start_data_download() -> 'filas' ->> 'patients')::int = 2345);
select pg_temp.check('queda en la auditoría con el autor', (select count(*) = 1 from pascaldent.audit_log where action = 'datos.descarga' and user_id = auth.uid() and (new_data ->> 'pacientes')::int = 2345));
create temp table bajado as select f from jsonb_array_elements(pg_temp.todo('patients')) f;
select pg_temp.check('llegan todos, sin repetir, solo los suyos y sin columnas internas', (select count(*) = 2345 and count(distinct f ->> 'id') = 2345
  and bool_and(f ->> 'clinic_id' = '31a00000-0000-4000-8000-00000000000a') and not bool_or(f ? 'busqueda') from bajado));
do $$ begin
  begin perform pascaldent.data_download_page('audit_log'); raise exception 'FALLA: entregó audit_log'; exception when invalid_parameter_value then raise notice 'OK: audit_log no se entrega'; end;
  begin perform pascaldent.data_download_page('patients; drop table x'); raise exception 'FALLA: aceptó texto raro'; exception when invalid_parameter_value then raise notice 'OK: nombre raro rechazado'; end;
end $$;
select pg_temp.negado('select * from pascaldent._descarga_tablas()') as ok \gset
select pg_temp.check('las piezas internas no se llaman desde afuera', :'ok'::boolean);
select pg_temp.soy(6);
select pg_temp.check('la descarga de una clínica no le abre la puerta a otra', pg_temp.negado($q$select pascaldent.data_download_page('patients')$q$));
select pascaldent.start_data_download();
select pg_temp.check('la otra dueña baja solo los 3 suyos', jsonb_array_length(pg_temp.todo('patients')) = 3);

-- Con el módulo apagado y en solo consulta sigue entregando todo.
reset role;
insert into pascaldent.clinic_features (clinic_id, feature_code, enabled) select '31b00000-0000-4000-8000-00000000000b', code, false from pascaldent.features;
set local role authenticated;
select pg_temp.soy(8); select pascaldent.set_subscription('31b00000-0000-4000-8000-00000000000b', pascaldent.hoy_co() - 40, 5, 'vencida');
select pg_temp.soy(6);
select pg_temp.check('solo consulta y sin módulos', pascaldent.solo_consulta() and (select count(*) = 0 from pascaldent.patients));
select pascaldent.start_data_download();
select pg_temp.check('aun así baja lo suyo', jsonb_array_length(pg_temp.todo('patients')) = 3);
-- Todas las tablas se pueden recorrer.
reset role; create temp table lista as select tabla from pascaldent._descarga_tablas(); grant select on lista to authenticated; set local role authenticated;
do $$ declare t text; begin for t in select tabla from lista loop perform pascaldent.data_download_page(t); end loop; end $$;
reset role; select pg_temp.soy(8); update pascaldent.clinics set status = 'suspendida' where id = '31b00000-0000-4000-8000-00000000000b'; set local role authenticated;
select pg_temp.soy(6);
select pg_temp.check('clínica suspendida: no', pg_temp.negado('select pascaldent.start_data_download()'));
rollback;
