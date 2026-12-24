begin;

-- Membrete de la clínica: logotipo y datos generales que salen en recibos, fórmulas, presupuestos, historias y consentimientos.
--   * El nombre sigue en clinics.name y la dirección y el teléfono en la sede principal: aquí solo va lo que no existía.
--   * Se escribe únicamente con save_letterhead() (dueño o administrador), que lo hace todo de una vez y lo deja en la auditoría.
--   * Los logotipos no se borran ni se reemplazan: cada cambio sube un archivo nuevo, así un recibo viejo conserva el suyo.
create table pascaldent.clinic_letterhead (
  clinic_id uuid primary key references pascaldent.clinics(id),
  razon_social text check (char_length(btrim(razon_social)) between 1 and 200),
  nit text check (nit ~ '^[0-9]{4,12}$'),                       -- sin dígito de verificación: se calcula al imprimir
  ciudad text check (char_length(btrim(ciudad)) between 1 and 80),
  correo text check (correo ~ '^[^\s@]{1,64}@[^\s@]{1,190}$'),
  web text check (char_length(btrim(web)) between 3 and 120),
  pie text check (char_length(btrim(pie)) between 1 and 240),
  logo_path text check (logo_path ~ '^[0-9a-f-]{36}/logo/[0-9a-f-]{36}\.png$' and starts_with(logo_path, clinic_id::text || '/')),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table pascaldent.clinic_letterhead enable row level security;
alter table pascaldent.clinic_letterhead force row level security;
revoke all on pascaldent.clinic_letterhead from anon, authenticated;
grant select on pascaldent.clinic_letterhead to authenticated;
create policy clinic_letterhead_select on pascaldent.clinic_letterhead for select to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()));
create trigger aa_solo_consulta before insert or update or delete on pascaldent.clinic_letterhead
  for each statement execute function pascaldent.solo_consulta_guard();

create function pascaldent.save_letterhead(p jsonb) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent.current_clinic_id();
  v_sede uuid; v_nombre text := btrim(p ->> 'nombre'); v_antes jsonb; v_despues jsonb;
begin
  if v_clinic is null or not pascaldent.is_clinic_admin() then
    raise exception 'solo el dueño o un administrador cambia los datos de la clínica' using errcode = '42501', hint = 'solo_admin';
  end if;
  if v_nombre is null or char_length(v_nombre) not between 2 and 80 then
    raise exception 'el nombre de la clínica no es válido' using errcode = '23514', hint = 'nombre_invalido';
  end if;
  if char_length(p ->> 'direccion') > 160 or char_length(p ->> 'telefono') > 60 then
    raise exception 'la dirección o el teléfono son muy largos' using errcode = '23514', hint = 'dato_largo';
  end if;
  perform 1 from pascaldent.clinics where id = v_clinic for update;
  select id into v_sede from pascaldent.branches where clinic_id = v_clinic order by created_at limit 1;
  if v_sede is null then insert into pascaldent.branches (clinic_id, name) values (v_clinic, 'Principal') returning id into v_sede; end if;

  select jsonb_build_object('nombre', c.name, 'direccion', b.address, 'telefono', b.phone) || coalesce(to_jsonb(l) - 'clinic_id' - 'updated_at' - 'updated_by', '{}')
    into v_antes from pascaldent.clinics c join pascaldent.branches b on b.id = v_sede left join pascaldent.clinic_letterhead l on l.clinic_id = c.id where c.id = v_clinic;

  update pascaldent.clinics set name = v_nombre where id = v_clinic and name is distinct from v_nombre;
  update pascaldent.branches set address = nullif(btrim(p ->> 'direccion'), ''), phone = nullif(btrim(p ->> 'telefono'), '') where id = v_sede;
  insert into pascaldent.clinic_letterhead as l (clinic_id, razon_social, nit, ciudad, correo, web, pie, logo_path, updated_by)
  values (v_clinic, nullif(btrim(p ->> 'razon_social'), ''), nullif(btrim(p ->> 'nit'), ''), nullif(btrim(p ->> 'ciudad'), ''), nullif(btrim(p ->> 'correo'), ''),
          nullif(btrim(p ->> 'web'), ''), nullif(btrim(p ->> 'pie'), ''), nullif(p ->> 'logo_path', ''), auth.uid())
  on conflict (clinic_id) do update set razon_social = excluded.razon_social, nit = excluded.nit, ciudad = excluded.ciudad, correo = excluded.correo,
    web = excluded.web, pie = excluded.pie, logo_path = excluded.logo_path, updated_at = now(), updated_by = auth.uid();

  select jsonb_build_object('nombre', c.name, 'direccion', b.address, 'telefono', b.phone) || (to_jsonb(l) - 'clinic_id' - 'updated_at' - 'updated_by')
    into v_despues from pascaldent.clinics c join pascaldent.branches b on b.id = v_sede join pascaldent.clinic_letterhead l on l.clinic_id = c.id where c.id = v_clinic;
  if v_antes is distinct from v_despues then
    insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
    values (v_clinic, auth.uid(), 'clinica.membrete', 'clinic_letterhead', v_clinic::text, v_antes, v_despues);
  end if;
end $$;
revoke all on function pascaldent.save_letterhead(jsonb) from public, anon;
grant execute on function pascaldent.save_letterhead(jsonb) to authenticated;

-- El recibo guarda también el membrete con que se emitió: si mañana cambia el NIT o el logotipo, ese recibo no cambia.
create function pascaldent.receipts_membrete() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  new.datos := new.datos || jsonb_build_object('membrete', coalesce(
    (select jsonb_build_object('razon_social', l.razon_social, 'nit', l.nit, 'ciudad', l.ciudad, 'correo', l.correo, 'web', l.web, 'pie', l.pie, 'logo_path', l.logo_path)
     from pascaldent.clinic_letterhead l where l.clinic_id = new.clinic_id), '{}'::jsonb));
  return new;
end $$;
revoke all on function pascaldent.receipts_membrete() from public, anon, authenticated;
create trigger receipts_membrete before insert on pascaldent.receipts for each row execute function pascaldent.receipts_membrete();

-- ───────── Archivos: bucket privado propio. <clinic_id>/logo/<uuid>.png, hasta 1 MB. Lo ve toda la clínica; lo sube su dueño o administrador. ─────────
do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'storage no existe: se omite el bucket de logotipos';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('pascaldent-marca', 'pascaldent-marca', false, 1048576, array['image/png'])
  on conflict (id) do update set public = false, file_size_limit = 1048576, allowed_mime_types = array['image/png'];
  execute $p$create policy pascaldent_marca_select on storage.objects for select to authenticated
    using (bucket_id = 'pascaldent-marca' and (storage.foldername(name))[1] = (select pascaldent.current_clinic_id())::text)$p$;
  execute $p$create policy pascaldent_marca_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'pascaldent-marca' and name ~ '^[0-9a-f-]{36}/logo/[0-9a-f-]{36}\.png$'
           and (storage.foldername(name))[1] = (select pascaldent.current_clinic_id())::text
           and (select pascaldent.is_clinic_admin()) and not (select pascaldent.solo_consulta()))$p$;
end $$;

-- La copia separada de archivos incluye también los logotipos.
create or replace function pascaldent.pending_file_backups(p_limit integer) returns table (object_id uuid, bucket_id text, name text, faltan bigint)
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select o.id, o.bucket_id, o.name, count(*) over ()
  from storage.objects o
  where o.bucket_id in ('pascaldent-firmas', 'pascaldent-presupuestos', 'pascaldent-cobros', 'pascaldent-marca')
    and not exists (select 1 from pascaldent.file_backups f where f.object_id = o.id)
  order by o.created_at, o.id
  limit greatest(0, least(p_limit, 500))
$$;

commit;
