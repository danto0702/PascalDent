-- Copia de archivos: solo service_role, qué falta por copiar, conservación al borrar el original y freno entre ejecuciones.
\set ON_ERROR_STOP 1
begin;
create function pg_temp.check(n text, ok boolean) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FALLÓ: %', n; end if; raise notice 'ok: %', n; end $$;
create function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlstate; end $$;

delete from storage.objects where bucket_id like 'pascaldent-%';
insert into storage.buckets (id, name) values ('otro-producto', 'otro-producto') on conflict do nothing;
insert into storage.objects (id, bucket_id, name, created_at) values
  ('ba000000-0000-0000-0000-000000000001', 'pascaldent-firmas', 'c/p/1.pdf', now() - interval '3 days'),
  ('ba000000-0000-0000-0000-000000000002', 'pascaldent-cobros', 'c/p/2.png', now() - interval '2 days'),
  ('ba000000-0000-0000-0000-000000000003', 'otro-producto', 'x.pdf', now());

set local role service_role;
select pg_temp.check('faltan los de PascalDent, en orden, y no los de otros productos',
  (select array_agg(name) from pascaldent.pending_file_backups(10)) = array['c/p/1.pdf', 'c/p/2.png'] and (select max(faltan) from pascaldent.pending_file_backups(1)) = 2);
insert into pascaldent.file_backups (object_id, bucket_id, name, copia_key, bytes, sha256, clave_huella)
values ('ba000000-0000-0000-0000-000000000001', 'pascaldent-firmas', 'c/p/1.pdf', 'k1', 10, repeat('a', 64), 'h');
select pg_temp.check('lo copiado ya no falta', (select array_agg(name) from pascaldent.pending_file_backups(10)) = array['c/p/2.png']);
select pg_temp.check('service_role no borra el registro de copias', pg_temp.err('delete from pascaldent.file_backups') = '42501');
select pascaldent.start_backup_run() is not null as a, pascaldent.start_backup_run() is null as b \gset
select pg_temp.check('abre una copia y frena la segunda', :'a'::boolean and :'b'::boolean);
reset role;
delete from storage.objects where id = 'ba000000-0000-0000-0000-000000000001';
select pg_temp.check('si se borra el original, el registro de la copia queda', (select count(*) from pascaldent.file_backups) = 1);

set local role authenticated;
select pg_temp.check('ningún usuario de la aplicación lo ve ni lo ejecuta',
  pg_temp.err('select * from pascaldent.file_backups') = '42501' and pg_temp.err('select * from pascaldent.backup_runs') = '42501'
  and pg_temp.err('select * from pascaldent.pending_file_backups(1)') = '42501' and pg_temp.err('select pascaldent.start_backup_run()') = '42501');
reset role;
rollback;
