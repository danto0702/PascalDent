begin;

-- Copia diaria y cifrada de los archivos (firmas, documentos firmados y comprobantes) fuera de Supabase.
-- La hace la Edge Function pascaldent-copia-archivos. Aquí solo se lleva la cuenta de qué está copiado; nadie más que
-- service_role puede leer o escribir estas tablas. No tienen clinic_id: son del funcionamiento de la plataforma.
create table pascaldent.file_backups (
  object_id uuid primary key,              -- storage.objects.id; sin llave foránea: si el original se borra, la copia queda
  bucket_id text not null,
  name text not null,
  copia_key text not null unique,
  bytes bigint not null check (bytes >= 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  clave_huella text not null,
  copiado_en timestamptz not null default now(),
  verificado_en timestamptz
);
create index file_backups_verificar_idx on pascaldent.file_backups (verificado_en nulls first);

create table pascaldent.backup_runs (
  id uuid primary key default gen_random_uuid(),
  inicio timestamptz not null default now(),
  fin timestamptz,
  estado text not null default 'en_curso' check (estado in ('en_curso', 'completa', 'pendiente', 'falla')),
  copiados integer not null default 0,
  faltan integer,
  detalle text
);
create index backup_runs_inicio_idx on pascaldent.backup_runs (inicio desc);

alter table pascaldent.file_backups enable row level security;
alter table pascaldent.file_backups force row level security;
alter table pascaldent.backup_runs enable row level security;
alter table pascaldent.backup_runs force row level security;
revoke all on pascaldent.file_backups, pascaldent.backup_runs from public, anon, authenticated;
grant select, insert, update on pascaldent.file_backups, pascaldent.backup_runs to service_role;

-- Archivos de PascalDent que aún no tienen copia, del más antiguo al más nuevo.
create function pascaldent.pending_file_backups(p_limit integer) returns table (object_id uuid, bucket_id text, name text, faltan bigint)
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select o.id, o.bucket_id, o.name, count(*) over ()
  from storage.objects o
  where o.bucket_id in ('pascaldent-firmas', 'pascaldent-presupuestos', 'pascaldent-cobros')
    and not exists (select 1 from pascaldent.file_backups f where f.object_id = o.id)
  order by o.created_at, o.id
  limit greatest(0, least(p_limit, 500))
$$;
revoke all on function pascaldent.pending_file_backups(integer) from public, anon, authenticated;
grant execute on function pascaldent.pending_file_backups(integer) to service_role;

-- Abre una copia. Devuelve null si otra empezó hace menos de 10 minutos: así llamarla de más no hace nada.
create function pascaldent.start_backup_run() returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('pascaldent.start_backup_run'));
  if exists (select 1 from pascaldent.backup_runs where inicio > now() - interval '10 minutes') then return null; end if;
  delete from pascaldent.backup_runs where inicio < now() - interval '1 year';
  insert into pascaldent.backup_runs default values returning id into v_id;
  return v_id;
end $$;
revoke all on function pascaldent.start_backup_run() from public, anon, authenticated;
grant execute on function pascaldent.start_backup_run() to service_role;

commit;
