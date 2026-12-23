begin;

-- Al terminar los días de gracia la clínica queda sola en «solo consulta»: ve, busca e imprime todo, pero no crea ni cambia nada.
-- Se calcula con la fecha en cada escritura: al registrar un pago vigente todo vuelve en el acto, sin tareas programadas.
-- El disparador vale también dentro de las funciones, así que no hay camino que lo salte.
-- La auditoría queda por fuera (abrir una historia deja registro) y la suscripción también.
-- TABLA NUEVA con clinic_id: ponerle el disparador aa_solo_consulta (la prueba 20 lo exige).

create function pascaldent.solo_consulta() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select exists (
    select 1 from pascaldent.profiles p join pascaldent.clinic_subscriptions s on s.clinic_id = p.clinic_id
    where p.user_id = auth.uid() and not p.is_platform_admin and s.vence + s.gracia_dias < pascaldent.hoy_co())
$$;
revoke all on function pascaldent.solo_consulta() from public, anon;
grant execute on function pascaldent.solo_consulta() to authenticated;

create function pascaldent.solo_consulta_guard() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  if pascaldent.solo_consulta() then
    raise exception 'la clínica está en solo consulta por falta de pago' using errcode = '42501', hint = 'solo_consulta';
  end if;
  return null;
end $$;
revoke all on function pascaldent.solo_consulta_guard() from public, anon, authenticated;

do $$
declare t text; r record;
begin
  for t in select c.relname from pg_class c
    where c.relnamespace = 'pascaldent'::regnamespace and c.relkind = 'r'
      and (c.relname = 'clinics' or exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'clinic_id' and not a.attisdropped))
      and c.relname not in ('audit_log', 'clinic_subscriptions', 'subscription_payments') order by 1 loop
    execute format('create trigger aa_solo_consulta before insert or update or delete on pascaldent.%I for each statement execute function pascaldent.solo_consulta_guard()', t);
  end loop;
  -- Archivos: las mismas reglas de subida, más esta.
  for r in select policyname, with_check from pg_policies where schemaname = 'storage' and tablename = 'objects'
    and policyname in ('pascaldent_firmas_insert', 'pascaldent_presupuestos_insert', 'pascaldent_cobros_insert_qr', 'pascaldent_cobros_insert_comprobante') loop
    execute format('alter policy %I on storage.objects with check (%s and not (select pascaldent.solo_consulta()))', r.policyname, r.with_check);
  end loop;
end $$;

-- Se llama al abrir los presupuestos: en solo consulta no debe fallar.
create or replace function pascaldent.expire_treatment_plans() returns integer
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._presup_actor('leer'); v_n int;
begin
  if pascaldent.solo_consulta() then return 0; end if;
  update pascaldent.treatment_plans set estado = 'vencido' where clinic_id = v_clinic and estado = 'presentado' and vigencia_hasta < pascaldent.hoy_co();
  get diagnostics v_n = row_count;
  return v_n;
end $$;

commit;
