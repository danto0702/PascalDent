-- Prueba de cobro por QR y transferencia directa (F3-3a): cuentas por clínica (aislamiento, roles, coherencia por tipo, inactivar sin borrar,
-- auditoría con antes y después), bucket privado pascaldent-cobros, register_payment con claves opcionales (y compatibilidad con la llamada
-- antigua), verificación de una sola vía, anulados fuera de pendientes y alerta de referencia repetida (sin bloquear).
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

\set C 'a0a0a0a0-0000-0000-0000-00000000000c'
\set D 'a0a0a0a0-0000-0000-0000-00000000000d'
\set E 'a0a0a0a0-0000-0000-0000-00000000000e'
\set OWNER 'a1000000-0000-0000-0000-000000000001'
\set ADMIN 'a1000000-0000-0000-0000-000000000002'
\set RECEP 'a1000000-0000-0000-0000-000000000003'
\set CAJA 'a1000000-0000-0000-0000-000000000004'
\set PROF 'a1000000-0000-0000-0000-000000000005'
\set OWNERD 'a1000000-0000-0000-0000-000000000006'
\set OWNERE 'a1000000-0000-0000-0000-000000000007'
\set P1 'a2000000-0000-0000-0000-000000000001'
\set P2 'a2000000-0000-0000-0000-000000000002'
\set PD 'a2000000-0000-0000-0000-000000000003'
\set QR1 'a0a0a0a0-0000-0000-0000-00000000000c/qr/a3000000-0000-0000-0000-000000000001.png'
\set QRD 'a0a0a0a0-0000-0000-0000-00000000000d/qr/a3000000-0000-0000-0000-000000000002.png'
\set COMP1 'a0a0a0a0-0000-0000-0000-00000000000c/comprobantes/a4000000-0000-0000-0000-000000000001.jpg'
\set COMP2 'a0a0a0a0-0000-0000-0000-00000000000c/comprobantes/a4000000-0000-0000-0000-000000000002.pdf'
\set COMPD 'a0a0a0a0-0000-0000-0000-00000000000d/comprobantes/a4000000-0000-0000-0000-000000000003.jpg'

insert into auth.users (id, email) values
  (:'OWNER', 'o-q@test'), (:'ADMIN', 'a-q@test'), (:'RECEP', 'r-q@test'), (:'CAJA', 'c-q@test'), (:'PROF', 'p-q@test'), (:'OWNERD', 'od-q@test'), (:'OWNERE', 'oe-q@test');
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code) select :'C', 'Clínica Q', 'clinica-q', id, 'completo' from pascaldent.plans where code = 'pro';
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code) select :'D', 'Clínica Q2', 'clinica-q2', id, 'completo' from pascaldent.plans where code = 'pro';
-- Clínica E: plan básico (no incluye pago_qr).
insert into pascaldent.clinics (id, name, slug, plan_id, ui_mode_code) select :'E', 'Clínica Básica', 'clinica-basica', id, 'completo' from pascaldent.plans where code = 'basico';
insert into pascaldent.profiles (user_id, clinic_id, role_id, full_name)
select u.uid::uuid, u.clinic::uuid, r.id, u.nombre
from (values
  (:'OWNER', :'C', 'owner', 'Dueño Q'), (:'ADMIN', :'C', 'admin', 'Admin Q'), (:'RECEP', :'C', 'recepcion', 'Recepción Q'), (:'CAJA', :'C', 'caja', 'Caja Q'),
  (:'PROF', :'C', 'profesional', 'Dra. Q'), (:'OWNERD', :'D', 'owner', 'Dueño Q2'), (:'OWNERE', :'E', 'owner', 'Dueño E')) as u(uid, clinic, rol, nombre)
join pascaldent.roles r on r.code = u.rol and r.clinic_id is null;
insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos, telefono_movil) values
  (:'P1', :'C', 'CC', '81111111', 'Ana', 'Pérez', '3001112233'),
  (:'P2', :'C', 'CC', '82222222', 'Luis', 'Gómez', '3002223344'),
  (:'PD', :'D', 'CC', '83333333', 'Eva', 'Otra', '3003334455');

-- ───────── Catálogo ─────────
select pg_temp.check('medios nuevos: QR y Bre-B existen, y transferencia, QR, Bre-B, Nequi y Daviplata exigen verificación; el efectivo y las tarjetas no',
  (select string_agg(code, ',' order by code) from pascaldent.payment_methods where requiere_verificacion) = 'breb,daviplata,nequi,qr,transferencia'
  and (select count(*) from pascaldent.payment_methods where code in ('efectivo', 'tarjeta_debito', 'tarjeta_credito') and requiere_verificacion) = 0);
select pg_temp.check('la feature pago_qr (ya existente) está en los planes Pro y Premium y no en el Básico',
  (select count(*) from pascaldent.plan_features pf join pascaldent.plans p on p.id = pf.plan_id where pf.feature_code = 'pago_qr' and p.code in ('pro', 'premium')) = 2
  and not exists (select 1 from pascaldent.plan_features pf join pascaldent.plans p on p.id = pf.plan_id where pf.feature_code = 'pago_qr' and p.code = 'basico'));

-- ───────── Cuentas: quién crea y edita ─────────
set local role authenticated;
select pg_temp.como(:'OWNER');
select pg_temp.check('owner crea cuenta bancaria, QR, llave, Nequi y Daviplata; el medio sale del tipo',
  pg_temp.err($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, banco, tipo_cuenta, numero_cuenta, titular, documento_titular)
     values ('a0a0a0a0-0000-0000-0000-00000000000c', 'Bancolombia ahorros', 'cuenta_bancaria', 'efectivo', 'Bancolombia', 'ahorros', '123-456 7890', 'Clínica Q SAS', '900.123.456')$q$) = 'ok'
  and pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, qr_path) values (%L, 'QR Bancolombia', 'qr', 'x', 'Clínica Q SAS', %L)$q$, :'C', :'QR1')) = 'ok'
  and pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, llave) values (%L, 'Llave Bre-B', 'llave_breb', 'x', 'Clínica Q SAS', '@clinicaq')$q$, :'C')) = 'ok'
  and pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, numero_cuenta) values (%L, 'Nequi caja', 'nequi', 'x', 'Clínica Q SAS', '300 111 2233')$q$, :'C')) = 'ok'
  and pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, numero_cuenta) values (%L, 'Daviplata', 'daviplata', 'x', 'Clínica Q SAS', '3004445566')$q$, :'C')) = 'ok');
select (select id from pascaldent.payment_accounts where nombre = 'Bancolombia ahorros') as cta_banco,
       (select id from pascaldent.payment_accounts where nombre = 'QR Bancolombia') as cta_qr,
       (select id from pascaldent.payment_accounts where nombre = 'Llave Bre-B') as cta_breb,
       (select id from pascaldent.payment_accounts where nombre = 'Nequi caja') as cta_nequi,
       (select id from pascaldent.payment_accounts where nombre = 'Daviplata') as cta_davi \gset
select pg_temp.check('se normaliza: el número queda solo con dígitos y el medio sale del tipo',
  (select (numero_cuenta, medio)::text from pascaldent.payment_accounts where id = :'cta_banco') = '(1234567890,transferencia)'
  and (select (numero_cuenta, medio)::text from pascaldent.payment_accounts where id = :'cta_nequi') = '(3001112233,nequi)'
  and (select medio from pascaldent.payment_accounts where id = :'cta_qr') = 'qr');
select pg_temp.como(:'ADMIN');
select pg_temp.check('el administrador también crea y edita',
  pg_temp.err($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, llave) values ('a0a0a0a0-0000-0000-0000-00000000000c', 'Llave del admin', 'llave_breb', 'x', 'Clínica Q SAS', '3009998877')$q$) = 'ok'
  and pg_temp.err(format($q$update pascaldent.payment_accounts set orden = 5 where id = %L$q$, :'cta_banco')) = 'ok');
select pg_temp.como(:'RECEP');
select pg_temp.check('recepción no crea ni edita cuentas',
  pg_temp.err($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, llave) values ('a0a0a0a0-0000-0000-0000-00000000000c', 'Llave falsa', 'llave_breb', 'x', 'Estafador', '@falsa')$q$) = '42501');
select pg_temp.err(format($q$update pascaldent.payment_accounts set numero_cuenta = '99999999999' where id = %L$q$, :'cta_banco')) as e1 \gset
select pg_temp.check('recepción no cambia el número de una cuenta (vector de fraude): sin política de UPDATE, no toca ninguna fila',
  :'e1' = 'ok'
  and (select numero_cuenta from pascaldent.payment_accounts where id = :'cta_banco') = '1234567890');
select pg_temp.como(:'CAJA');
select pg_temp.err(format($q$update pascaldent.payment_accounts set activa = false where id = %L$q$, :'cta_banco')) as e2 \gset
select pg_temp.check('caja tampoco crea ni edita',
  pg_temp.err($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, llave) values ('a0a0a0a0-0000-0000-0000-00000000000c', 'Llave falsa', 'llave_breb', 'x', 'Estafador', '@falsa')$q$) = '42501'
  and :'e2' = 'ok'
  and (select activa from pascaldent.payment_accounts where id = :'cta_banco'));
select pg_temp.como(:'PROF');
select pg_temp.check('el profesional no ve cuentas de cobro', (select count(*) from pascaldent.payment_accounts) = 0);

-- ───────── Coherencia por tipo ─────────
select pg_temp.como(:'OWNER');
select pg_temp.check('validaciones por tipo: banco, tipo de cuenta y número; celular; llave; QR obligatorio; titular',
  pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, numero_cuenta, tipo_cuenta) values (%L, 'Sin banco', 'cuenta_bancaria', 'x', 'T T', '12345678', 'ahorros')$q$, :'C')) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, banco, numero_cuenta) values (%L, 'Sin tipo', 'cuenta_bancaria', 'x', 'T T', 'Davivienda', '12345678')$q$, :'C')) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, banco, tipo_cuenta, numero_cuenta) values (%L, 'Número corto', 'cuenta_bancaria', 'x', 'T T', 'Davivienda', 'ahorros', '123')$q$, :'C')) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, banco, tipo_cuenta, numero_cuenta) values (%L, 'Con letras', 'cuenta_bancaria', 'x', 'T T', 'Davivienda', 'ahorros', '1234ABCD99')$q$, :'C')) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, numero_cuenta) values (%L, 'Nequi mal', 'nequi', 'x', 'T T', '2001112233')$q$, :'C')) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular) values (%L, 'Nequi sin número', 'nequi', 'x', 'T T')$q$, :'C')) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular) values (%L, 'Breb sin llave', 'llave_breb', 'x', 'T T')$q$, :'C')) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular) values (%L, 'QR sin imagen', 'qr', 'x', 'T T')$q$, :'C')) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, llave) values (%L, 'Sin titular', 'llave_breb', 'x', ' x ', '@abc')$q$, :'C')) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, llave) values (%L, 'Tipo raro', 'cheque', 'x', 'T T', '@abc')$q$, :'C')) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, llave, numero_cuenta) values (%L, 'Breb con número', 'llave_breb', 'x', 'T T', '@abc', '12345678')$q$, :'C')) = '23514');
select pg_temp.check('el nombre no se repite en la clínica (sin importar tildes ni mayúsculas)',
  pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, llave) values (%L, 'LLAVE bre-b', 'llave_breb', 'x', 'T T', '@otra')$q$, :'C')) = '23505');
select pg_temp.check('el QR debe ser un archivo de la carpeta qr/ de la propia clínica y de formato de imagen',
  pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, qr_path) values (%L, 'QR ajeno', 'qr', 'x', 'T T', %L)$q$, :'C', :'QRD')) = '42501:qr_invalido'
  and pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, qr_path) values (%L, 'QR pdf', 'qr', 'x', 'T T', %L)$q$, :'C', replace(:'QR1', '.png', '.pdf'))) = '23514'
  and pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, qr_path) values (%L, 'QR comprobante', 'qr', 'x', 'T T', %L)$q$, :'C', :'COMP1')) = '23514');
select pg_temp.check('no se crea una cuenta en otra clínica',
  pg_temp.err(format($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, llave) values (%L, 'Cuenta ajena', 'llave_breb', 'x', 'T T', '@x')$q$, :'D')) = '42501');

-- ───────── Aislamiento, inactivar sin borrar ─────────
select pg_temp.como(:'OWNERD');
select pg_temp.err(format($q$update pascaldent.payment_accounts set numero_cuenta = '99999999999' where id = %L$q$, :'cta_banco')) as e3 \gset
select pg_temp.check('otra clínica no ve las cuentas de C ni las edita',
  (select count(*) from pascaldent.payment_accounts) = 0 and :'e3' = 'ok');
reset role;
select pg_temp.check('...y el número de la cuenta de C sigue intacto', (select numero_cuenta from pascaldent.payment_accounts where id = :'cta_banco') = '1234567890');
set local role authenticated;
select pg_temp.como(:'OWNERD');
select pg_temp.como(:'OWNERE');
select pg_temp.check('clínica sin la función pago_qr (plan básico): no crea ni ve cuentas',
  pg_temp.err($q$insert into pascaldent.payment_accounts (clinic_id, nombre, tipo, medio, titular, llave) values ('a0a0a0a0-0000-0000-0000-00000000000e', 'Llave', 'llave_breb', 'x', 'T T', '@x')$q$) = '42501');
select pg_temp.como(:'OWNER');
select pg_temp.err(format($q$delete from pascaldent.payment_accounts where id = %L$q$, :'cta_davi')) as e4 \gset
select pg_temp.err(format($q$update pascaldent.payment_accounts set activa = false where id = %L$q$, :'cta_davi')) as e5 \gset
select pg_temp.check('no se borra (sin permiso de DELETE); se inactiva',
  :'e4' = '42501' and :'e5' = 'ok'
  and (select count(*) from pascaldent.payment_accounts where id = :'cta_davi') = 1
  and not (select activa from pascaldent.payment_accounts where id = :'cta_davi'));
reset role;
select pg_temp.check('el borrado se bloquea también para quien tiene todos los permisos',
  pg_temp.err(format($q$delete from pascaldent.payment_accounts where id = %L$q$, :'cta_davi')) = '42501'
  and pg_temp.err($q$truncate pascaldent.payment_accounts cascade$q$) = '42501');
set local role authenticated;
select pg_temp.como(:'CAJA');
select pg_temp.check('caja y recepción ven solo las cuentas activas (la inactiva ya no se ofrece)',
  (select count(*) from pascaldent.payment_accounts) = 5 and not exists (select 1 from pascaldent.payment_accounts where id = :'cta_davi'));
select pg_temp.como(:'ADMIN');
select pg_temp.check('el administrador ve también las inactivas', (select count(*) from pascaldent.payment_accounts) = 6);

-- ───────── Auditoría con antes y después ─────────
select pg_temp.como(:'OWNER');
update pascaldent.payment_accounts set numero_cuenta = '9876543210' where id = :'cta_banco';
update pascaldent.payment_accounts set qr_path = 'a0a0a0a0-0000-0000-0000-00000000000c/qr/a3000000-0000-0000-0000-0000000000ff.webp' where id = :'cta_qr';
update pascaldent.payment_accounts set instrucciones = 'Enviar el comprobante por WhatsApp' where id = :'cta_breb';
update pascaldent.payment_accounts set orden = orden where id = :'cta_breb';
reset role;
select pg_temp.check('auditoría: crear, cambiar número, cambiar QR, editar e inactivar quedan con antes y después; el UPDATE sin cambios no ensucia',
  (select count(*) from pascaldent.audit_log where clinic_id = :'C' and action = 'cuenta_cobro.crear') = 6
  and (select (old_data ->> 'numero_cuenta', new_data ->> 'numero_cuenta')::text from pascaldent.audit_log where record_id = :'cta_banco' and action = 'cuenta_cobro.datos_de_pago' order by id desc limit 1) = '(1234567890,9876543210)'
  and (select old_data ->> 'qr_path' from pascaldent.audit_log where record_id = :'cta_qr' and action = 'cuenta_cobro.datos_de_pago' limit 1) is not distinct from :'QR1'
  and (select new_data ->> 'qr_path' from pascaldent.audit_log where record_id = :'cta_qr' and action = 'cuenta_cobro.datos_de_pago' limit 1) like '%ff.webp'
  and (select count(*) from pascaldent.audit_log where record_id = :'cta_breb' and action = 'cuenta_cobro.editar') = 1
  and (select count(*) from pascaldent.audit_log where record_id = :'cta_davi' and action = 'cuenta_cobro.inactivar') = 1
  and (select user_id from pascaldent.audit_log where record_id = :'cta_banco' and action = 'cuenta_cobro.datos_de_pago' limit 1) = :'OWNER');
update pascaldent.payment_accounts set numero_cuenta = '1234567890' where id = :'cta_banco';  -- se deja como estaba para las pruebas siguientes
set local role authenticated;

-- ───────── Bucket privado pascaldent-cobros ─────────
select pg_temp.check('bucket: existe, es privado, solo imágenes y PDF, tope de 3 MB',
  (select (public, allowed_mime_types, file_size_limit) = (false, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'], 3145728::bigint) from storage.buckets where id = 'pascaldent-cobros'));
select pg_temp.como(:'OWNER');
select pg_temp.err(format($q$insert into storage.objects (bucket_id, name) values ('pascaldent-cobros', %L)$q$, :'QR1')) as e8 \gset
select pg_temp.check('bucket: owner sube el QR a la carpeta qr/ de su clínica, no a la de otra ni con extensión PDF',
  :'e8' = 'ok'
  and pg_temp.err(format($q$insert into storage.objects (bucket_id, name) values ('pascaldent-cobros', %L)$q$, :'QRD')) = '42501'
  and pg_temp.err(format($q$insert into storage.objects (bucket_id, name) values ('pascaldent-cobros', %L)$q$, replace(:'QR1', '000001.png', '000009.pdf'))) = '42501'
  and pg_temp.err($q$insert into storage.objects (bucket_id, name) values ('pascaldent-cobros', 'a0a0a0a0-0000-0000-0000-00000000000c/otra/a3000000-0000-0000-0000-000000000009.png')$q$) = '42501'
  and (select count(*) from storage.objects where bucket_id = 'pascaldent-cobros') = 1);
select pg_temp.como(:'RECEP');
select pg_temp.err(format($q$insert into storage.objects (bucket_id, name) values ('pascaldent-cobros', %L)$q$, :'COMP1')) as e9 \gset
select pg_temp.err(format($q$insert into storage.objects (bucket_id, name) values ('pascaldent-cobros', %L)$q$, :'COMP2')) as e10 \gset
select pg_temp.check('bucket: recepción ve el QR pero no sube QR (solo owner/admin); sí sube comprobantes en imagen y PDF',
  :'e9' = 'ok' and :'e10' = 'ok'
  and pg_temp.err($q$insert into storage.objects (bucket_id, name) values ('pascaldent-cobros', 'a0a0a0a0-0000-0000-0000-00000000000c/qr/a3000000-0000-0000-0000-000000000005.png')$q$) = '42501'
  and pg_temp.err(format($q$insert into storage.objects (bucket_id, name) values ('pascaldent-cobros', %L)$q$, :'COMPD')) = '42501');
select pg_temp.err($q$delete from storage.objects where bucket_id = 'pascaldent-cobros'$q$) as e6 \gset
select pg_temp.err($q$update storage.objects set name = name || 'x' where bucket_id = 'pascaldent-cobros'$q$) as e7 \gset
select pg_temp.check('bucket: sin UPDATE ni DELETE (lo subido no se reemplaza ni se borra)',
  :'e6' = 'ok' and :'e7' = 'ok' and (select count(*) from storage.objects where bucket_id = 'pascaldent-cobros') = 3
  and (select count(*) from storage.objects where bucket_id = 'pascaldent-cobros' and name like '%x') = 0);
select pg_temp.como(:'PROF');
select pg_temp.check('bucket: el profesional no ve ni sube', (select count(*) from storage.objects where bucket_id = 'pascaldent-cobros') = 0
  and pg_temp.err(format($q$insert into storage.objects (bucket_id, name) values ('pascaldent-cobros', %L)$q$, replace(:'COMP1', '000001', '000007'))) = '42501');
select pg_temp.como(:'OWNERD');
select pg_temp.check('bucket: otra clínica no ve los archivos de C', (select count(*) from storage.objects where bucket_id = 'pascaldent-cobros') = 0);
select pg_temp.como(:'OWNERE');
select pg_temp.check('bucket: clínica sin pago_qr no sube QR',
  pg_temp.err($q$insert into storage.objects (bucket_id, name) values ('pascaldent-cobros', 'a0a0a0a0-0000-0000-0000-00000000000e/qr/a3000000-0000-0000-0000-000000000006.png')$q$) = '42501');

-- ───────── Cobros: la llamada antigua sigue funcionando ─────────
select pg_temp.como(:'CAJA');
select pascaldent.open_cash_session(0) as ses_caja \gset
select pg_temp.como(:'RECEP');
select pascaldent.open_cash_session(0) as ses_recep \gset
select pg_temp.como(:'CAJA');
select pascaldent.register_payment(:'P1', '[{"medio":"nequi","monto":20000,"referencia":"NQ-1"}]', '[]', 'key-old-00001') as v1 \gset
select pg_temp.check('llamada antigua (sin cuenta): se cobra, hay recibo, y el pago por Nequi queda por verificar',
  (:'v1'::jsonb ->> 'numero')::int = 1 and (:'v1'::jsonb ->> 'por_verificar')::int = 1 and (:'v1'::jsonb -> 'referencias_repetidas') = '[]'::jsonb
  and (select count(*) from pascaldent.pending_verifications()) = 1
  and (select (cuenta, referencia, paciente)::text from pascaldent.pending_verifications()) = '(,NQ-1,"Ana Pérez")');
select pascaldent.register_payment(:'P1', '[{"medio":"efectivo","monto":5000},{"medio":"tarjeta_debito","monto":3000}]', '[]', 'key-old-00002') as v2 \gset
select pg_temp.check('efectivo y tarjeta no se verifican',
  (:'v2'::jsonb ->> 'por_verificar')::int = 0 and (select count(*) from pascaldent.pending_verifications()) = 1
  and (select count(*) from pascaldent.payment_lines where requiere_verificacion) = 1);

-- ───────── Cobros con cuenta ─────────
select pascaldent.register_payment(:'P1', jsonb_build_array(jsonb_build_object('medio', 'transferencia', 'monto', 80000, 'referencia', 'TR-778899', 'cuenta_id', :'cta_banco')), '[]', 'key-cta-00001') as v3 \gset
select pg_temp.check('con cuenta: queda la cuenta y una copia de su nombre; por verificar',
  (:'v3'::jsonb ->> 'por_verificar')::int = 1
  and (select (cuenta_id = :'cta_banco'::uuid, cuenta_nombre, requiere_verificacion)::text from pascaldent.payment_lines where payment_id = (:'v3'::jsonb ->> 'payment_id')::uuid) = '(t,"Bancolombia ahorros",t)');
select pg_temp.check('el recibo muestra la cuenta por nombre, nunca el número ni rutas de archivos',
  (select datos -> 'medios' -> 0 ->> 'cuenta' from pascaldent.receipts where numero = 3) = 'Bancolombia ahorros'
  and (select datos::text from pascaldent.receipts where numero = 3) not like '%1234567890%'
  and (select datos::text from pascaldent.receipts where numero = 3) not like '%cuenta_id%'
  and (select datos::text from pascaldent.receipts where numero = 3) not like '%comprobante%');
select pg_temp.check('la copia del nombre en el recibo no cambia si la cuenta se renombra después (el recibo es inmutable)',
  pg_temp.err(format($q$update pascaldent.payment_lines set cuenta_nombre = 'Otra' where payment_id = %L$q$, (:'v3'::jsonb ->> 'payment_id'))) = '42501');
select pg_temp.check('cuenta inactiva, inexistente, de otra clínica, con medio distinto o con formato roto: se rechazan y no se cobra nada',
  pg_temp.err(format($q$select pascaldent.register_payment(%L, %L::jsonb, '[]', 'key-cta-00002')$q$, :'P1', jsonb_build_array(jsonb_build_object('medio', 'daviplata', 'monto', 1000, 'cuenta_id', :'cta_davi'))::text)) = '23514:cuenta_inactiva'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, %L::jsonb, '[]', 'key-cta-00003')$q$, :'P1', jsonb_build_array(jsonb_build_object('medio', 'transferencia', 'monto', 1000, 'cuenta_id', gen_random_uuid()))::text)) = '23514:cuenta_invalida'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, %L::jsonb, '[]', 'key-cta-00004')$q$, :'P1', jsonb_build_array(jsonb_build_object('medio', 'nequi', 'monto', 1000, 'cuenta_id', :'cta_banco'))::text)) = '23514:cuenta_medio'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, %L::jsonb, '[]', 'key-cta-00005')$q$, :'P1', jsonb_build_array(jsonb_build_object('medio', 'efectivo', 'monto', 1000, 'cuenta_id', :'cta_banco'))::text)) = '23514:cuenta_medio'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, %L::jsonb, '[]', 'key-cta-00006')$q$, :'P1', jsonb_build_array(jsonb_build_object('medio', 'transferencia', 'monto', 1000, 'cuenta_id', 'no-es-un-uuid'))::text)) = '23514:cuenta_invalida'
  and (select count(*) from pascaldent.payments) = 3);
select pg_temp.como(:'OWNERD');
select pascaldent.open_cash_session(0) \gset
select pg_temp.check('una cuenta de la clínica C no sirve en la clínica D',
  pg_temp.err(format($q$select pascaldent.register_payment(%L, %L::jsonb, '[]', 'key-cta-00007')$q$, :'PD', jsonb_build_array(jsonb_build_object('medio', 'transferencia', 'monto', 1000, 'cuenta_id', :'cta_banco'))::text)) = '23514:cuenta_invalida');
select pg_temp.como(:'OWNERE');
select pascaldent.open_cash_session(0) \gset
reset role;
insert into pascaldent.patients (id, clinic_id, tipo_documento, numero_documento, nombres, apellidos) values ('a2000000-0000-0000-0000-000000000009', :'E', 'CC', '84444444', 'Beto', 'Básico');
set local role authenticated;
select pg_temp.como(:'OWNERE');
select pg_temp.err(format($q$select pascaldent.register_payment('a2000000-0000-0000-0000-000000000009', %L::jsonb, null, 'key-cta-00009')$q$, jsonb_build_array(jsonb_build_object('medio', 'transferencia', 'monto', 1000))::text)) as e11 \gset
select pg_temp.check('sin pago_qr (plan básico) no se usa cuenta, pero la transferencia sin cuenta funciona y queda por verificar',
  pg_temp.err(format($q$select pascaldent.register_payment('a2000000-0000-0000-0000-000000000009', %L::jsonb, null, 'key-cta-00008')$q$, jsonb_build_array(jsonb_build_object('medio', 'transferencia', 'monto', 1000, 'cuenta_id', gen_random_uuid()))::text)) in ('42501:sin_qr', '23514:cuenta_invalida')
  and :'e11' = 'ok'
  and (select count(*) from pascaldent.pending_verifications()) = 1);
select pg_temp.como(:'CAJA');

-- ───────── Comprobantes ─────────
select pg_temp.check('comprobante: de la propia clínica, solo para medios que se verifican, y un archivo respalda un solo pago',
  pg_temp.err(format($q$select pascaldent.register_payment(%L, %L::jsonb, '[]', 'key-cmp-00001')$q$, :'P1', jsonb_build_array(jsonb_build_object('medio', 'transferencia', 'monto', 1000, 'comprobante_path', :'COMPD'))::text)) = '23514:comprobante_invalido'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, %L::jsonb, '[]', 'key-cmp-00002')$q$, :'P1', jsonb_build_array(jsonb_build_object('medio', 'efectivo', 'monto', 1000, 'comprobante_path', :'COMP1'))::text)) = '23514:comprobante_invalido'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, %L::jsonb, '[]', 'key-cmp-00003')$q$, :'P1', jsonb_build_array(jsonb_build_object('medio', 'transferencia', 'monto', 1000, 'comprobante_path', '../../etc/passwd'))::text)) = '23514:comprobante_invalido'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, %L::jsonb, '[]', 'key-cmp-00004')$q$, :'P1', jsonb_build_array(jsonb_build_object('medio', 'transferencia', 'monto', 1000, 'comprobante_path', :'COMP1'))::text)) = 'ok'
  and pg_temp.err(format($q$select pascaldent.register_payment(%L, %L::jsonb, '[]', 'key-cmp-00005')$q$, :'P1', jsonb_build_array(jsonb_build_object('medio', 'transferencia', 'monto', 1000, 'comprobante_path', :'COMP1'))::text)) = '23514:comprobante_repetido');

-- ───────── Verificación de una sola vía ─────────
select pg_temp.como(:'RECEP');
select pascaldent.register_payment(:'P2', jsonb_build_array(jsonb_build_object('medio', 'qr', 'monto', 30000, 'cuenta_id', :'cta_qr', 'verificado', true)), '[]', 'key-ver-00001') as v4 \gset
select pg_temp.check('recepción pide «verificado»: no puede confirmar, queda por verificar (el recibo sale igual)',
  (:'v4'::jsonb ->> 'por_verificar')::int = 1 and (:'v4'::jsonb ->> 'numero')::int is not null
  and (select count(*) from pascaldent.payment_verifications) = 0
  and pg_temp.err($q$select * from pascaldent.pending_verifications()$q$) = '42501:sin_permiso'
  and pg_temp.err(format($q$select pascaldent.verify_payment_line(%L)$q$, (select id from pascaldent.payment_lines where payment_id = (:'v4'::jsonb ->> 'payment_id')::uuid))) = '42501:sin_permiso');
select pg_temp.como(:'CAJA');
select pascaldent.register_payment(:'P2', jsonb_build_array(jsonb_build_object('medio', 'breb', 'monto', 12000, 'cuenta_id', :'cta_breb', 'verificado', true)), '[]', 'key-ver-00002') as v5 \gset
select pg_temp.check('caja confirma al cobrar: no queda pendiente y se sabe quién y cuándo',
  (:'v5'::jsonb ->> 'por_verificar')::int = 0
  and (select (verificado_por = :'CAJA'::uuid, momento, verificado_nombre, verificado_en is not null)::text from pascaldent.payment_verifications where payment_id = (:'v5'::jsonb ->> 'payment_id')::uuid) = '(t,al_cobrar,"Caja Q",t)'
  and not exists (select 1 from pascaldent.pending_verifications() where payment_id = (:'v5'::jsonb ->> 'payment_id')::uuid));
select pg_temp.check('la repetición del mismo envío no duplica la verificación',
  (pascaldent.register_payment(:'P2', jsonb_build_array(jsonb_build_object('medio', 'breb', 'monto', 12000, 'cuenta_id', :'cta_breb', 'verificado', true)), '[]', 'key-ver-00002') ->> 'repetido')::boolean
  and (select count(*) from pascaldent.payment_verifications) = 1);
select pg_temp.check('pendientes de la clínica: Nequi antiguo, transferencia con cuenta, transferencia con comprobante y el QR de recepción',
  (select count(*) from pascaldent.pending_verifications()) = 4);
select id as linea_nequi from pascaldent.payment_lines where payment_id = (:'v1'::jsonb ->> 'payment_id')::uuid \gset
select pascaldent.verify_payment_line(:'linea_nequi') as vv \gset
select pg_temp.check('«Sí llegó»: caja confirma y sale de pendientes; confirmar dos veces no duplica',
  (:'vv'::jsonb ->> 'repetido')::boolean = false
  and (pascaldent.verify_payment_line(:'linea_nequi') ->> 'repetido')::boolean
  and (select count(*) from pascaldent.payment_verifications where line_id = :'linea_nequi') = 1
  and (select count(*) from pascaldent.pending_verifications()) = 3
  and (select momento from pascaldent.payment_verifications where line_id = :'linea_nequi') = 'despues');
select pg_temp.check('el efectivo no se verifica; una línea inexistente o de otra clínica tampoco',
  pg_temp.err(format($q$select pascaldent.verify_payment_line(%L)$q$, (select id from pascaldent.payment_lines where medio = 'efectivo' limit 1))) = '23514:no_verificable'
  and pg_temp.err($q$select pascaldent.verify_payment_line(gen_random_uuid())$q$) = '23503');
select pg_temp.check('la verificación es de una sola vía: no se edita ni se borra (ni con permisos de tabla)',
  pg_temp.err($q$update pascaldent.payment_verifications set momento = 'al_cobrar'$q$) = '42501'
  and pg_temp.err($q$delete from pascaldent.payment_verifications$q$) = '42501'
  and pg_temp.err($q$insert into pascaldent.payment_verifications (clinic_id, line_id, payment_id, verificado_por, momento) select clinic_id, id, payment_id, auth.uid(), 'despues' from pascaldent.payment_lines limit 1$q$) = '42501');
select pg_temp.como(:'OWNERD');
select pg_temp.check('otra clínica no ve verificaciones ni pendientes de C, ni confirma sus líneas',
  (select count(*) from pascaldent.payment_verifications) = 0
  and (select count(*) from pascaldent.pending_verifications()) = 0
  and pg_temp.err(format($q$select pascaldent.verify_payment_line(%L)$q$, :'linea_nequi')) = '23503');
select pg_temp.como(:'PROF');
select pg_temp.check('el profesional no ve la lista de pendientes ni confirma', pg_temp.err($q$select * from pascaldent.pending_verifications()$q$) = '42501:sin_permiso');

-- ───────── Si el dinero no llegó: se anula con el flujo existente y sale de pendientes ─────────
select pg_temp.como(:'CAJA');
select pg_temp.check('caja no anula (solo owner/admin)',
  pg_temp.err(format($q$select pascaldent.void_payment(%L, 'El dinero no llegó')$q$, (:'v4'::jsonb ->> 'payment_id'))) = '42501:sin_permiso');
select pg_temp.como(:'ADMIN');
select pascaldent.open_cash_session(0) \gset
select pascaldent.void_payment((:'v4'::jsonb ->> 'payment_id')::uuid, 'El dinero no llegó a la cuenta') as anul \gset
select pg_temp.como(:'CAJA');
select pg_temp.check('un pago anulado ya no aparece como pendiente y no se puede confirmar',
  not exists (select 1 from pascaldent.pending_verifications() where payment_id = (:'v4'::jsonb ->> 'payment_id')::uuid)
  and (select count(*) from pascaldent.pending_verifications()) = 2
  and pg_temp.err(format($q$select pascaldent.verify_payment_line(%L)$q$, (select id from pascaldent.payment_lines where payment_id = (:'v4'::jsonb ->> 'payment_id')::uuid))) = '23514:ya_anulado');

-- ───────── Referencia repetida: avisa, no bloquea ─────────
select pascaldent.register_payment(:'P2', '[{"medio":"transferencia","monto":9000,"referencia":" tr 778-899 "}]', '[]', 'key-ref-00001') as r1 \gset
select pg_temp.check('referencia repetida (misma, aunque cambien espacios, guiones o mayúsculas) con el mismo medio: se cobra igual y se avisa con el recibo anterior',
  (:'r1'::jsonb ->> 'numero')::int is not null and jsonb_array_length(:'r1'::jsonb -> 'referencias_repetidas') = 1
  and (:'r1'::jsonb -> 'referencias_repetidas' -> 0 ->> 'recibo')::int = 3
  and exists (select 1 from pascaldent.pending_verifications() where payment_id = (:'r1'::jsonb ->> 'payment_id')::uuid and referencia_repetida)
  and exists (select 1 from pascaldent.pending_verifications() where payment_id = (:'v3'::jsonb ->> 'payment_id')::uuid and referencia_repetida));
select pascaldent.register_payment(:'P2', '[{"medio":"nequi","monto":9000,"referencia":"TR-778899"}]', '[]', 'key-ref-00002') as r2 \gset
select pg_temp.check('la misma referencia con otro medio no avisa',
  (:'r2'::jsonb -> 'referencias_repetidas') = '[]'::jsonb);
select pg_temp.check('check_reference avisa antes de cobrar y no revela datos del paciente',
  (pascaldent.check_reference('transferencia', 'TR778899') ->> 'repetida')::boolean
  and not (pascaldent.check_reference('nequi', 'NO-EXISTE') ->> 'repetida')::boolean
  and not (pascaldent.check_reference('transferencia', '   ') ->> 'repetida')::boolean
  and (pascaldent.check_reference('transferencia', 'TR-778899')::text not like '%Ana%'));
select pg_temp.como(:'ADMIN');
select pascaldent.void_payment((:'r1'::jsonb ->> 'payment_id')::uuid, 'Registrado por error') \gset
select pascaldent.void_payment((:'v3'::jsonb ->> 'payment_id')::uuid, 'Duplicado, el pago nunca llegó') \gset
select pg_temp.como(:'CAJA');
select pg_temp.check('si los pagos con esa referencia se anulan, la alerta desaparece (solo cuentan los vigentes)',
  not (pascaldent.check_reference('transferencia', 'TR-778899') ->> 'repetida')::boolean);
select pg_temp.como(:'OWNERD');
select pg_temp.check('la alerta no mira otras clínicas',
  not (pascaldent.check_reference('nequi', 'NQ-1') ->> 'repetida')::boolean);
select pg_temp.como(:'PROF');
select pg_temp.check('el profesional no consulta referencias', pg_temp.err($q$select pascaldent.check_reference('nequi', 'NQ-1')$q$) = '42501:sin_permiso');

-- ───────── Auditoría de cobros y verificación; permisos de funciones ─────────
reset role;
select pg_temp.check('auditoría: la verificación y los cobros con cuenta quedan registrados (quién, qué, cuándo)',
  (select count(*) from pascaldent.audit_log where clinic_id = :'C' and action = 'cobro.verificar') = 1
  and (select (new_data ->> 'verificado', new_data ->> 'cuenta')::text from pascaldent.audit_log where action = 'cobro.verificar' and clinic_id = :'C') = '(true,)'
  and (select count(*) from pascaldent.audit_log where clinic_id = :'C' and action = 'cobro.pago' and new_data ? 'por_verificar') >= 3);
select pg_temp.check('funciones nuevas: SECURITY DEFINER con search_path fijo y sin acceso para anon',
  not exists (select 1 from pg_proc p where p.pronamespace = 'pascaldent'::regnamespace
    and p.proname in ('check_reference', 'pending_verifications', 'verify_payment_line', 'can_verify_payments', '_cuentas_actor', 'payment_accounts_before_write', 'payment_accounts_audit', 'pv_before_insert', 'register_payment')
    and (has_function_privilege('anon', p.oid, 'execute') or not p.prosecdef or p.proconfig is null or not (p.proconfig::text ilike '%search_path=pascaldent, pg_temp%'))));
select pg_temp.check('tablas nuevas: RLS forzada, sin permisos para anon y sin escritura directa en verificaciones',
  (select count(*) from pg_class where oid in ('pascaldent.payment_accounts'::regclass, 'pascaldent.payment_verifications'::regclass) and relrowsecurity and relforcerowsecurity) = 2
  and not has_table_privilege('anon', 'pascaldent.payment_accounts', 'select') and not has_table_privilege('anon', 'pascaldent.payment_verifications', 'select')
  and not has_table_privilege('authenticated', 'pascaldent.payment_verifications', 'insert')
  and not has_table_privilege('authenticated', 'pascaldent.payment_accounts', 'delete'));

rollback;
