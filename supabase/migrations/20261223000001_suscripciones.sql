begin;

-- Suscripciones de las clínicas a PascalDent, con pagos que registra el super administrador.
-- Vencer NO corta el acceso por sí solo: avisa, da días de gracia y el super administrador decide si suspende.
-- Valor del mes = precio base del plan + (profesionales activos - incluidos) x precio por profesional adicional.

create table pascaldent.clinic_subscriptions (
  clinic_id uuid primary key references pascaldent.clinics(id),
  vence date not null,
  gracia_dias int not null default 5 check (gracia_dias between 0 and 60),
  updated_at timestamptz not null default now()
);

create table pascaldent.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  meses int not null check (meses between 1 and 24),
  desde date not null,
  hasta date not null,
  vence_anterior date,
  -- Foto de la cuenta al momento del pago: cambiar precios después no altera lo cobrado.
  plan_nombre text not null,
  precio_base bigint not null check (precio_base >= 0),
  profesionales int not null check (profesionales >= 0),
  adicionales int not null check (adicionales >= 0),
  precio_adicional bigint not null check (precio_adicional >= 0),
  valor_calculado bigint not null check (valor_calculado >= 0),
  valor bigint not null check (valor between 0 and 100000000000),
  medio text not null check (medio in ('transferencia', 'efectivo', 'nequi', 'daviplata', 'bre_b', 'otro')),
  referencia text check (char_length(referencia) <= 80),
  pagado_el date not null,
  llave text not null unique check (char_length(llave) between 8 and 80),
  registrado_por uuid not null,
  created_at timestamptz not null default now(),
  anulado_at timestamptz,
  anulado_por uuid,
  motivo_anulacion text,
  check (hasta > desde),
  check ((anulado_at is null) = (motivo_anulacion is null))
);
create index subscription_payments_clinic_idx on pascaldent.subscription_payments (clinic_id, created_at desc);

create table pascaldent.platform_settings (
  id boolean primary key default true check (id),
  instrucciones_pago text not null default '' check (char_length(instrucciones_pago) <= 600)
);
insert into pascaldent.platform_settings default values;

alter table pascaldent.clinic_subscriptions enable row level security;
alter table pascaldent.clinic_subscriptions force row level security;
alter table pascaldent.subscription_payments enable row level security;
alter table pascaldent.subscription_payments force row level security;
alter table pascaldent.platform_settings enable row level security;
alter table pascaldent.platform_settings force row level security;
revoke all on pascaldent.clinic_subscriptions, pascaldent.subscription_payments, pascaldent.platform_settings from public, anon, authenticated;
-- Solo lectura; se escribe únicamente con las funciones de abajo.
grant select on pascaldent.clinic_subscriptions, pascaldent.subscription_payments, pascaldent.platform_settings to authenticated;
create policy clinic_subscriptions_select on pascaldent.clinic_subscriptions for select to authenticated
  using ((select pascaldent.is_platform_admin()) or (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())));
create policy subscription_payments_select on pascaldent.subscription_payments for select to authenticated
  using ((select pascaldent.is_platform_admin()) or (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())));
create policy platform_settings_select on pascaldent.platform_settings for select to authenticated
  using ((select pascaldent.is_platform_admin()));

create function pascaldent._plataforma_actor() returns uuid
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
begin
  if not pascaldent.is_platform_admin() then raise exception 'solo el super administrador' using errcode = '42501'; end if;
  return auth.uid();
end $$;

-- Estado y valor de la suscripción de todas las clínicas o de una.
create function pascaldent._suscripciones(p_clinic uuid) returns table (
  clinic_id uuid, clinica text, estado_clinica text, plan text, precio_base bigint, incluidos int, precio_adicional bigint,
  profesionales int, adicionales int, valor_mes bigint, vence date, gracia_dias int, dias int, estado text)
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select c.id, c.name, c.status, p.name, round(p.base_price_cop)::bigint, p.included_professionals, round(p.extra_professional_price_cop)::bigint,
    n.n, x.x, round(p.base_price_cop + case when x.x = 0 then 0 else x.x * p.extra_professional_price_cop end)::bigint,
    s.vence, coalesce(s.gracia_dias, 5), s.vence - pascaldent.hoy_co(),
    case when s.vence is null then 'sin_iniciar'
         when s.vence - pascaldent.hoy_co() > 7 then 'al_dia'
         when s.vence >= pascaldent.hoy_co() then 'por_vencer'
         when s.vence + s.gracia_dias >= pascaldent.hoy_co() then 'en_gracia'
         else 'vencida' end
  from pascaldent.clinics c
  join pascaldent.plans p on p.id = c.plan_id
  left join pascaldent.clinic_subscriptions s on s.clinic_id = c.id
  cross join lateral (select count(*)::int n from pascaldent.professionals pr where pr.clinic_id = c.id and pr.activo) n
  cross join lateral (select greatest(n.n - p.included_professionals, 0) x) x
  where p_clinic is null or c.id = p_clinic
$$;

create function pascaldent.subscriptions_overview(p_clinic uuid default null) returns table (
  clinic_id uuid, clinica text, estado_clinica text, plan text, precio_base bigint, incluidos int, precio_adicional bigint,
  profesionales int, adicionales int, valor_mes bigint, vence date, gracia_dias int, dias int, estado text)
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
#variable_conflict use_column
begin
  perform pascaldent._plataforma_actor();
  return query select * from pascaldent._suscripciones(p_clinic) s order by s.vence nulls last, s.clinica;
end $$;

-- Lo que ve el dueño o administrador de la clínica. Nulo para los demás.
create function pascaldent.my_subscription() returns jsonb
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select to_jsonb(s) || jsonb_build_object('instrucciones_pago', (select instrucciones_pago from pascaldent.platform_settings))
  from pascaldent._suscripciones(pascaldent.current_clinic_id()) s
  where pascaldent.is_clinic_admin() and s.clinic_id = pascaldent.current_clinic_id()
$$;

create function pascaldent.register_subscription_payment(
  p_clinic uuid, p_meses int, p_desde date, p_valor bigint, p_medio text, p_referencia text, p_pagado_el date, p_reactivar boolean, p_key text) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_user uuid := pascaldent._plataforma_actor(); v_id uuid; v_clinic uuid; s record; v_vence date; v_hasta date; v_estado text;
begin
  if p_key is null or char_length(p_key) not between 8 and 80 then raise exception 'falta la llave del envío' using errcode = '23514', hint = 'llave_requerida'; end if;
  -- Un movimiento a la vez por clínica: dos envíos simultáneos no suman el periodo dos veces.
  select status into v_estado from pascaldent.clinics where id = p_clinic for update;
  if not found then raise exception 'la clínica no existe' using errcode = '23503'; end if;
  select id, clinic_id into v_id, v_clinic from pascaldent.subscription_payments where llave = p_key;
  if found then
    if v_clinic <> p_clinic then raise exception 'la llave ya se usó' using errcode = '23505'; end if;
    return v_id;
  end if;
  if p_meses is null or p_meses not between 1 and 24 then raise exception 'los meses van de 1 a 24' using errcode = '23514', hint = 'meses_invalidos'; end if;
  if p_valor is null or p_valor < 0 then raise exception 'el valor no es válido' using errcode = '23514', hint = 'valor_invalido'; end if;
  if p_pagado_el is null or p_pagado_el > pascaldent.hoy_co() then raise exception 'la fecha del pago no puede ser futura' using errcode = '23514', hint = 'fecha_pago'; end if;
  select * into s from pascaldent._suscripciones(p_clinic);
  if s.valor_mes is null then raise exception 'el plan no tiene precio definido' using errcode = '23514', hint = 'sin_precio'; end if;
  v_vence := s.vence;
  if p_desde is null or (v_vence is not null and p_desde <= v_vence) then
    raise exception 'el periodo debe empezar después del vencimiento actual' using errcode = '23514', hint = 'periodo_cruzado';
  end if;
  if p_desde > greatest(coalesce(v_vence, pascaldent.hoy_co()), pascaldent.hoy_co()) + 366 then raise exception 'la fecha de inicio está muy lejos' using errcode = '23514', hint = 'periodo_cruzado'; end if;
  v_hasta := (p_desde + make_interval(months => p_meses))::date - 1;
  insert into pascaldent.subscription_payments (clinic_id, meses, desde, hasta, vence_anterior, plan_nombre, precio_base, profesionales, adicionales, precio_adicional,
    valor_calculado, valor, medio, referencia, pagado_el, llave, registrado_por)
  values (p_clinic, p_meses, p_desde, v_hasta, v_vence, s.plan, s.precio_base, s.profesionales, s.adicionales, coalesce(s.precio_adicional, 0),
    s.valor_mes * p_meses, p_valor, p_medio, nullif(btrim(p_referencia), ''), p_pagado_el, p_key, v_user) returning id into v_id;
  insert into pascaldent.clinic_subscriptions (clinic_id, vence) values (p_clinic, v_hasta)
    on conflict (clinic_id) do update set vence = excluded.vence, updated_at = now();
  if p_reactivar and v_estado = 'suspendida' then update pascaldent.clinics set status = 'activa' where id = p_clinic; end if;
  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, new_data)
  values (p_clinic, v_user, 'suscripcion.pago', 'subscription_payments', v_id::text,
    jsonb_build_object('meses', p_meses, 'desde', p_desde, 'hasta', v_hasta, 'valor', p_valor, 'medio', p_medio, 'reactivada', coalesce(p_reactivar, false) and v_estado = 'suspendida'));
  return v_id;
end $$;

create function pascaldent.void_subscription_payment(p_payment uuid, p_motivo text) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_user uuid := pascaldent._plataforma_actor(); p pascaldent.subscription_payments; v_vence date;
begin
  if char_length(btrim(coalesce(p_motivo, ''))) not between 5 and 300 then raise exception 'escribe el motivo (mínimo 5 letras)' using errcode = '23514', hint = 'motivo_requerido'; end if;
  select * into p from pascaldent.subscription_payments where id = p_payment;
  if not found then raise exception 'el pago no existe' using errcode = '23503'; end if;
  perform 1 from pascaldent.clinics where id = p.clinic_id for update;
  select * into p from pascaldent.subscription_payments where id = p_payment;
  if p.anulado_at is not null then raise exception 'el pago ya está anulado' using errcode = '23514', hint = 'ya_anulado'; end if;
  select vence into v_vence from pascaldent.clinic_subscriptions where clinic_id = p.clinic_id;
  if v_vence is distinct from p.hasta then raise exception 'solo se anula el pago que fijó el vencimiento actual' using errcode = '23514', hint = 'no_es_el_ultimo'; end if;
  update pascaldent.subscription_payments set anulado_at = now(), anulado_por = v_user, motivo_anulacion = btrim(p_motivo) where id = p_payment;
  if p.vence_anterior is null then delete from pascaldent.clinic_subscriptions where clinic_id = p.clinic_id;
  else update pascaldent.clinic_subscriptions set vence = p.vence_anterior, updated_at = now() where clinic_id = p.clinic_id; end if;
  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
  values (p.clinic_id, v_user, 'suscripcion.anular_pago', 'subscription_payments', p_payment::text, jsonb_build_object('vence', p.hasta), jsonb_build_object('vence', p.vence_anterior, 'motivo', btrim(p_motivo)));
end $$;

-- Prueba gratis, prórroga o corrección: cambia el vencimiento sin registrar dinero.
create function pascaldent.set_subscription(p_clinic uuid, p_vence date, p_gracia int, p_motivo text) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_user uuid := pascaldent._plataforma_actor(); v_old jsonb;
begin
  if char_length(btrim(coalesce(p_motivo, ''))) not between 5 and 300 then raise exception 'escribe el motivo (mínimo 5 letras)' using errcode = '23514', hint = 'motivo_requerido'; end if;
  if p_vence is null or p_vence not between pascaldent.hoy_co() - 366 and pascaldent.hoy_co() + 1096 then raise exception 'la fecha no es válida' using errcode = '23514', hint = 'fecha_vence'; end if;
  if p_gracia is null or p_gracia not between 0 and 60 then raise exception 'los días de gracia van de 0 a 60' using errcode = '23514', hint = 'gracia_invalida'; end if;
  perform 1 from pascaldent.clinics where id = p_clinic for update;
  if not found then raise exception 'la clínica no existe' using errcode = '23503'; end if;
  select jsonb_build_object('vence', vence, 'gracia_dias', gracia_dias) into v_old from pascaldent.clinic_subscriptions where clinic_id = p_clinic;
  insert into pascaldent.clinic_subscriptions (clinic_id, vence, gracia_dias) values (p_clinic, p_vence, p_gracia)
    on conflict (clinic_id) do update set vence = excluded.vence, gracia_dias = excluded.gracia_dias, updated_at = now();
  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
  values (p_clinic, v_user, 'suscripcion.ajustar', 'clinic_subscriptions', p_clinic::text, v_old, jsonb_build_object('vence', p_vence, 'gracia_dias', p_gracia, 'motivo', btrim(p_motivo)));
end $$;

create function pascaldent.set_payment_instructions(p_texto text) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_user uuid := pascaldent._plataforma_actor(); v_old text;
begin
  if char_length(btrim(coalesce(p_texto, ''))) > 600 then raise exception 'máximo 600 caracteres' using errcode = '23514', hint = 'texto_largo'; end if;
  select instrucciones_pago into v_old from pascaldent.platform_settings where id;
  update pascaldent.platform_settings set instrucciones_pago = btrim(coalesce(p_texto, '')) where id;
  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
  values (null, v_user, 'suscripcion.instrucciones', 'platform_settings', '1', jsonb_build_object('texto', v_old), jsonb_build_object('texto', btrim(coalesce(p_texto, ''))));
end $$;

revoke all on function pascaldent._plataforma_actor(), pascaldent._suscripciones(uuid) from public, anon, authenticated;
revoke all on function pascaldent.subscriptions_overview(uuid), pascaldent.my_subscription(),
  pascaldent.register_subscription_payment(uuid, int, date, bigint, text, text, date, boolean, text),
  pascaldent.void_subscription_payment(uuid, text), pascaldent.set_subscription(uuid, date, int, text), pascaldent.set_payment_instructions(text) from public, anon;
grant execute on function pascaldent.subscriptions_overview(uuid), pascaldent.my_subscription(),
  pascaldent.register_subscription_payment(uuid, int, date, bigint, text, text, date, boolean, text),
  pascaldent.void_subscription_payment(uuid, text), pascaldent.set_subscription(uuid, date, int, text), pascaldent.set_payment_instructions(text) to authenticated;

commit;
