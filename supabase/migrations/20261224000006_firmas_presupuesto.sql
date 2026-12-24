begin;

-- Firma guardada para los presupuestos: la de cada profesional y la de la clínica.
--   * La del profesional la registra él mismo desde su usuario. Solo si no tiene usuario, la registra el dueño o un administrador.
--   * Nunca se borra ni se reemplaza: cambiarla retira la anterior y agrega otra. Así un presupuesto aceptado conserva la que tenía ese día.
--   * Solo se usa en presupuestos. Los consentimientos y la historia clínica se siguen firmando en el momento.
create table pascaldent.budget_signatures (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  professional_id uuid,                                           -- nulo = firma de la clínica
  nombre text not null check (char_length(btrim(nombre)) between 2 and 120),
  cargo text check (char_length(btrim(cargo)) between 1 and 120),
  path text not null unique check (path ~ '^[0-9a-f-]{36}/firmas/[0-9a-f-]{36}\.png$' and starts_with(path, clinic_id::text || '/')),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid,
  retirada_en timestamptz,
  foreign key (professional_id, clinic_id) references pascaldent.professionals(id, clinic_id)
);
create unique index budget_signatures_vigente_uidx on pascaldent.budget_signatures (clinic_id, coalesce(professional_id, '00000000-0000-0000-0000-000000000000')) where retirada_en is null;
create index budget_signatures_prof_idx on pascaldent.budget_signatures (professional_id);

create table pascaldent.budget_signature_settings (
  clinic_id uuid primary key references pascaldent.clinics(id),
  modo text not null check (modo in ('profesional', 'clinica', 'ninguna')),
  updated_at timestamptz not null default now(),
  updated_by uuid
);

do $$
declare t text;
begin
  foreach t in array array['budget_signatures', 'budget_signature_settings'] loop
    execute format('alter table pascaldent.%I enable row level security', t);
    execute format('alter table pascaldent.%I force row level security', t);
    execute format('revoke all on pascaldent.%I from anon, authenticated', t);
    execute format('grant select on pascaldent.%I to authenticated', t);
    execute format($p$create policy %I on pascaldent.%I for select to authenticated using (clinic_id = (select pascaldent.current_clinic_id())
      and (select pascaldent.can_read_budgets()) and (select pascaldent.feature_enabled(pascaldent.current_clinic_id(), (select auth.uid()), 'presupuestos')))$p$, t || '_select', t);
    execute format('create trigger aa_solo_consulta before insert or update or delete on pascaldent.%I for each statement execute function pascaldent.solo_consulta_guard()', t);
  end loop;
end $$;

-- ¿Puede el usuario actual registrar o retirar esta firma? (nulo = la de la clínica)
create function pascaldent.can_set_budget_signature(p_professional uuid) returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(pascaldent.feature_enabled(pascaldent.current_clinic_id(), auth.uid(), 'presupuestos'), false) and case
    when p_professional is null then pascaldent.is_clinic_admin()
    else coalesce((select p.activo and (p.profile_id = auth.uid() or (p.profile_id is null and pascaldent.is_clinic_admin()))
                   from pascaldent.professionals p where p.id = p_professional and p.clinic_id = pascaldent.current_clinic_id()), false)
  end
$$;
revoke all on function pascaldent.can_set_budget_signature(uuid) from public, anon;
grant execute on function pascaldent.can_set_budget_signature(uuid) to authenticated;

-- p = {professional_id, nombre, cargo, path, sha256}. Sin path, solo retira la vigente.
create function pascaldent.save_budget_signature(p jsonb) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent.current_clinic_id();
  v_prof uuid := nullif(p ->> 'professional_id', '')::uuid;
  v_antes uuid; v_id uuid;
begin
  if v_clinic is null or not pascaldent.can_set_budget_signature(v_prof) then
    raise exception 'no puedes registrar esta firma' using errcode = '42501', hint = 'firma_ajena';
  end if;
  perform 1 from pascaldent.clinics where id = v_clinic for update;
  update pascaldent.budget_signatures set retirada_en = clock_timestamp()
    where clinic_id = v_clinic and professional_id is not distinct from v_prof and retirada_en is null returning id into v_antes;
  if nullif(p ->> 'path', '') is not null then
    insert into pascaldent.budget_signatures (clinic_id, professional_id, nombre, cargo, path, sha256, created_by)
    values (v_clinic, v_prof, btrim(p ->> 'nombre'), nullif(btrim(p ->> 'cargo'), ''), p ->> 'path', p ->> 'sha256', auth.uid()) returning id into v_id;
  end if;
  if v_antes is not null or v_id is not null then
    insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
    values (v_clinic, auth.uid(), case when v_id is null then 'presupuesto.firma_retirada' else 'presupuesto.firma_guardada' end, 'budget_signatures', coalesce(v_id, v_antes)::text,
      case when v_antes is not null then jsonb_build_object('id', v_antes) end, jsonb_build_object('id', v_id, 'professional_id', v_prof, 'nombre', btrim(p ->> 'nombre'), 'sha256', p ->> 'sha256'));
  end if;
  return v_id;
end $$;
revoke all on function pascaldent.save_budget_signature(jsonb) from public, anon;
grant execute on function pascaldent.save_budget_signature(jsonb) to authenticated;

create function pascaldent.set_budget_signature_mode(p_modo text) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent.current_clinic_id(); v_antes text;
begin
  if v_clinic is null or not pascaldent.can_set_budget_signature(null) then
    raise exception 'solo el dueño o un administrador elige la firma de los presupuestos' using errcode = '42501', hint = 'solo_admin';
  end if;
  select modo into v_antes from pascaldent.budget_signature_settings where clinic_id = v_clinic;
  insert into pascaldent.budget_signature_settings (clinic_id, modo, updated_by) values (v_clinic, p_modo, auth.uid())
  on conflict (clinic_id) do update set modo = excluded.modo, updated_at = now(), updated_by = auth.uid();
  if v_antes is distinct from p_modo then
    insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
    values (v_clinic, auth.uid(), 'presupuesto.firma_modo', 'budget_signature_settings', v_clinic::text, jsonb_build_object('modo', v_antes), jsonb_build_object('modo', p_modo));
  end if;
end $$;
revoke all on function pascaldent.set_budget_signature_mode(text) from public, anon;
grant execute on function pascaldent.set_budget_signature_mode(text) to authenticated;

commit;
