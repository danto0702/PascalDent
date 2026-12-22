begin;

-- Servicios y precios, convenios y presupuestos / planes de tratamiento (F3-1). Todo vive en el esquema pascaldent.
-- La caja y los pagos son F3-2: aquí solo queda el modelo listo (cada ítem tiene su total y llaves compuestas estables
-- para que un pago se reparta entre ítems con payment_allocations).
--
-- DINERO: pesos colombianos ENTEROS (bigint). Nunca float. Los porcentajes son numeric (exactos), nunca double.
-- REDONDEO (único, documentado): se redondea a la unidad de peso, «mitad hacia arriba» (round() de numeric, positivos).
--   * precio con convenio por descuento general = round(precio_base * (100 - descuento_pct) / 100)
--   * bruto = precio_unitario * cantidad            (entero, sin redondeo)
--   * descuento por porcentaje = round(bruto * pct / 100); por valor = el valor (entero, nunca mayor que el bruto)
--   * total del ítem = bruto - descuento
--   * totales del presupuesto = suma de los ítems no anulados (sin redondeos adicionales)
--   Ejemplo: 100.003 x 1 con 33,33 % -> 33.331,0 (round(33.331,0999...)) -> 33.331; total 66.672.
-- QUIÉN CALCULA: la base. Los triggers fijan bruto, descuento y total de cada ítem y recalculan los totales del presupuesto;
--   el cliente solo manda servicio, cantidad y descuento. Nadie escribe directo en presupuestos ni ítems (sin INSERT/UPDATE/
--   DELETE para authenticated): todo pasa por funciones transaccionales SECURITY DEFINER que validan rol, feature y clínica.
-- INMUTABILIDAD: un presupuesto aceptado no cambia sus ítems ni sus precios; los cambios son ítems adicionales o una versión
--   nueva. Las transiciones de estado se validan en un trigger. Nada se borra (DELETE y TRUNCATE bloqueados). Todo queda en audit_log.
-- ROLES: editan servicios, precios y convenios owner/admin; crean presupuestos owner, admin, profesional y recepción;
--   caja solo lee; marcan ítems realizados owner, admin y profesional. Recepción y caja NO obtienen contenido clínico:
--   en el presupuesto solo hay diente, superficie y el nombre del servicio (nunca condición, observación ni diagnóstico).

-- ───────── Roles y utilidades ─────────
create function pascaldent.can_read_budgets() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(pascaldent.current_role_code() in ('owner', 'admin', 'profesional', 'recepcion', 'caja'), false)
$$;
create function pascaldent.can_write_budgets() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(pascaldent.current_role_code() in ('owner', 'admin', 'profesional', 'recepcion'), false)
$$;
create function pascaldent.can_execute_budgets() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(pascaldent.current_role_code() in ('owner', 'admin', 'profesional'), false)
$$;
-- Fecha de hoy en Colombia (las vigencias son fechas, no instantes).
create function pascaldent.hoy_co() returns date
language sql stable set search_path = pascaldent, pg_temp as $$ select (now() at time zone 'America/Bogota')::date $$;
revoke all on function pascaldent.can_read_budgets() from public, anon;
revoke all on function pascaldent.can_write_budgets() from public, anon;
revoke all on function pascaldent.can_execute_budgets() from public, anon;
revoke all on function pascaldent.hoy_co() from public, anon;
grant execute on function pascaldent.can_read_budgets() to authenticated;
grant execute on function pascaldent.can_write_budgets() to authenticated;
grant execute on function pascaldent.can_execute_budgets() to authenticated;
grant execute on function pascaldent.hoy_co() to authenticated;

-- Sin borrado físico en nada de este módulo (excepto agreement_prices y patient_agreements, que son configuración auditada).
create function pascaldent.presup_no_borrar() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin
  raise exception 'no se borra nada en servicios, convenios ni presupuestos (% bloqueado en %); inactiva o anula con motivo', tg_op, tg_table_name
    using errcode = '42501';
end $$;
revoke all on function pascaldent.presup_no_borrar() from public, anon, authenticated;

create function pascaldent.presup_audit(p_clinic uuid, p_action text, p_table text, p_id text, p_old jsonb, p_new jsonb) returns void
language sql security definer set search_path = pascaldent, pg_temp as $$
  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, old_data, new_data)
  values (p_clinic, auth.uid(), p_action, p_table, p_id, p_old, p_new)
$$;
revoke all on function pascaldent.presup_audit(uuid, text, text, text, jsonb, jsonb) from public, anon, authenticated;

-- ───────── services (catálogo de servicios y precios por clínica) ─────────
create table pascaldent.services (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  nombre text not null check (char_length(btrim(nombre)) between 2 and 160),
  cups_codigo text references pascaldent.cups_catalog(codigo),
  categoria text check (char_length(btrim(categoria)) between 1 and 60),
  precio_base bigint not null check (precio_base between 0 and 100000000000),
  duracion_min smallint check (duracion_min between 5 and 600),
  activo boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint services_llave unique (id, clinic_id)
);
create unique index services_nombre_uidx on pascaldent.services (clinic_id, pascaldent.f_normalizar(nombre));
create index services_clinic_idx on pascaldent.services (clinic_id, activo, cups_codigo);

create function pascaldent.services_before_write() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  new.nombre := btrim(new.nombre);
  new.categoria := nullif(btrim(new.categoria), '');
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    if new.clinic_id <> old.clinic_id then raise exception 'el servicio no puede cambiar de clínica' using errcode = '42501'; end if;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  -- El código CUPS, si lo hay, debe estar activo en la versión vigente del catálogo.
  if new.cups_codigo is not null and (tg_op = 'INSERT' or new.cups_codigo is distinct from old.cups_codigo) then
    if not exists (select 1 from pascaldent.cups_catalog c
                   where c.codigo = new.cups_codigo and c.activo
                     and exists (select 1 from pascaldent.cups_versions v where v.id = c.version_id and v.estado = 'vigente')) then
      raise exception 'el código CUPS % no está activo en la versión vigente', new.cups_codigo using errcode = '23514', hint = 'cups_inactivo';
    end if;
  end if;
  return new;
end $$;
create trigger services_before_write before insert or update on pascaldent.services
  for each row execute function pascaldent.services_before_write();

create function pascaldent.services_audit() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    perform pascaldent.presup_audit(new.clinic_id, 'servicio.crear', 'services', new.id::text, null, to_jsonb(new));
  else
    perform pascaldent.presup_audit(new.clinic_id,
      case when old.activo and not new.activo then 'servicio.inactivar' when not old.activo and new.activo then 'servicio.reactivar'
           when old.precio_base <> new.precio_base then 'servicio.precio' else 'servicio.editar' end,
      'services', new.id::text, to_jsonb(old), to_jsonb(new));
  end if;
  return null;
end $$;
create trigger services_audit after insert or update on pascaldent.services
  for each row execute function pascaldent.services_audit();
create trigger services_no_delete before delete on pascaldent.services for each row execute function pascaldent.presup_no_borrar();
create trigger services_no_truncate before truncate on pascaldent.services for each statement execute function pascaldent.presup_no_borrar();
revoke all on function pascaldent.services_before_write() from public, anon, authenticated;
revoke all on function pascaldent.services_audit() from public, anon, authenticated;

-- ───────── agreements (convenios) y agreement_prices ─────────
create table pascaldent.agreements (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  nombre text not null check (char_length(btrim(nombre)) between 2 and 120),
  entidad text check (char_length(btrim(entidad)) between 1 and 160),
  nit text check (nit ~ '^[0-9]{6,12}(-[0-9])?$'),
  descuento_pct numeric(5,2) not null default 0 check (descuento_pct between 0 and 100),
  vigencia_desde date,
  vigencia_hasta date,
  activo boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint agreements_vigencia check (vigencia_desde is null or vigencia_hasta is null or vigencia_hasta >= vigencia_desde),
  constraint agreements_llave unique (id, clinic_id)
);
create unique index agreements_nombre_uidx on pascaldent.agreements (clinic_id, pascaldent.f_normalizar(nombre));

-- Precio específico por servicio: PRIMA sobre el descuento general del convenio.
create table pascaldent.agreement_prices (
  clinic_id uuid not null references pascaldent.clinics(id),
  agreement_id uuid not null,
  service_id uuid not null,
  precio bigint not null check (precio between 0 and 100000000000),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (agreement_id, service_id),
  constraint agreement_prices_agreement_fk foreign key (agreement_id, clinic_id) references pascaldent.agreements (id, clinic_id),
  constraint agreement_prices_service_fk foreign key (service_id, clinic_id) references pascaldent.services (id, clinic_id)
);
create index agreement_prices_clinic_idx on pascaldent.agreement_prices (clinic_id, service_id);

-- Convenio del paciente (tabla aparte: no se toca patients).
create table pascaldent.patient_agreements (
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid primary key,
  agreement_id uuid not null,
  numero_afiliado text check (char_length(numero_afiliado) <= 40),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  constraint patient_agreements_patient_fk foreign key (patient_id, clinic_id) references pascaldent.patients (id, clinic_id),
  constraint patient_agreements_agreement_fk foreign key (agreement_id, clinic_id) references pascaldent.agreements (id, clinic_id)
);
create index patient_agreements_agreement_idx on pascaldent.patient_agreements (clinic_id, agreement_id);

create function pascaldent.agreements_before_write() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin
  new.updated_at := now();
  if tg_table_name = 'agreements' then
    new.nombre := btrim(new.nombre);
    new.entidad := nullif(btrim(new.entidad), '');
    if tg_op = 'INSERT' then new.created_by := auth.uid(); new.created_at := now();
    else
      if new.clinic_id <> old.clinic_id then raise exception 'el convenio no puede cambiar de clínica' using errcode = '42501'; end if;
      new.created_by := old.created_by; new.created_at := old.created_at;
    end if;
  else
    new.updated_by := auth.uid();
    if tg_op = 'UPDATE' and to_jsonb(new) - 'precio' - 'updated_by' - 'updated_at' - 'numero_afiliado'
                            is distinct from to_jsonb(old) - 'precio' - 'updated_by' - 'updated_at' - 'numero_afiliado' then
      if tg_table_name = 'agreement_prices' or to_jsonb(new) ->> 'patient_id' is distinct from to_jsonb(old) ->> 'patient_id' or new.clinic_id <> old.clinic_id then
        raise exception 'no se cambia la llave del precio ni del convenio del paciente' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger agreements_before_write before insert or update on pascaldent.agreements for each row execute function pascaldent.agreements_before_write();
create trigger agreement_prices_before_write before insert or update on pascaldent.agreement_prices for each row execute function pascaldent.agreements_before_write();
create trigger patient_agreements_before_write before insert or update on pascaldent.patient_agreements for each row execute function pascaldent.agreements_before_write();

create function pascaldent.agreements_audit() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare r jsonb; v_id text; v_acc text;
begin
  r := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_id := case tg_table_name when 'agreements' then r ->> 'id' when 'agreement_prices' then (r ->> 'agreement_id') || '/' || (r ->> 'service_id') else r ->> 'patient_id' end;
  v_acc := case tg_table_name when 'agreements' then 'convenio' when 'agreement_prices' then 'convenio.precio' else 'convenio.paciente' end
           || '.' || case tg_op when 'INSERT' then 'crear' when 'UPDATE' then 'editar' else 'quitar' end;
  perform pascaldent.presup_audit((r ->> 'clinic_id')::uuid, v_acc, tg_table_name, v_id, case when tg_op = 'INSERT' then null else to_jsonb(old) end, case when tg_op = 'DELETE' then null else to_jsonb(new) end);
  return null;
end $$;
create trigger agreements_audit after insert or update or delete on pascaldent.agreements for each row execute function pascaldent.agreements_audit();
create trigger agreement_prices_audit after insert or update or delete on pascaldent.agreement_prices for each row execute function pascaldent.agreements_audit();
create trigger patient_agreements_audit after insert or update or delete on pascaldent.patient_agreements for each row execute function pascaldent.agreements_audit();
create trigger agreements_no_delete before delete on pascaldent.agreements for each row execute function pascaldent.presup_no_borrar();
create trigger agreements_no_truncate before truncate on pascaldent.agreements for each statement execute function pascaldent.presup_no_borrar();
revoke all on function pascaldent.agreements_before_write() from public, anon, authenticated;
revoke all on function pascaldent.agreements_audit() from public, anon, authenticated;

-- ───────── RLS del catálogo y los convenios ─────────
do $$
declare t text;
begin
  foreach t in array array['services', 'agreements', 'agreement_prices', 'patient_agreements'] loop
    execute format('alter table pascaldent.%I enable row level security', t);
    execute format('alter table pascaldent.%I force row level security', t);
    execute format('revoke all on pascaldent.%I from anon, authenticated', t);
  end loop;
end $$;
grant select, insert, update on pascaldent.services, pascaldent.agreements to authenticated;
grant select, insert, update, delete on pascaldent.agreement_prices, pascaldent.patient_agreements to authenticated;

-- Servicios: leen los roles de presupuestos; escriben owner/admin. Feature «presupuestos».
create policy services_select on pascaldent.services for select to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_read_budgets())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'presupuestos')));
create policy services_insert on pascaldent.services for insert to authenticated
  with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())
              and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'presupuestos')));
create policy services_update on pascaldent.services for update to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'presupuestos')))
  with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()));

-- Convenios y sus precios: leen los roles de presupuestos con la feature «convenios»; escriben owner/admin.
do $$
declare t text;
begin
  foreach t in array array['agreements', 'agreement_prices'] loop
    execute format('create policy %I on pascaldent.%I for select to authenticated using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_read_budgets()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), %L)))', t || '_select', t, 'convenios');
    execute format('create policy %I on pascaldent.%I for insert to authenticated with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), %L)))', t || '_insert', t, 'convenios');
    execute format('create policy %I on pascaldent.%I for update to authenticated using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), %L))) with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()))', t || '_update', t, 'convenios');
  end loop;
end $$;
create policy agreement_prices_delete on pascaldent.agreement_prices for delete to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'convenios')));
-- Convenio del paciente: lo asignan los roles que crean presupuestos (recepción incluida); caja lo lee.
create policy patient_agreements_select on pascaldent.patient_agreements for select to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_read_budgets())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'convenios')));
create policy patient_agreements_write on pascaldent.patient_agreements for all to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_write_budgets())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'convenios')))
  with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_write_budgets())
              and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'convenios')));

-- Importación masiva de servicios (CSV/XLSX): upsert por nombre. INVOKER: la RLS exige owner/admin y la feature.
-- Cada fila se valida aparte; las que fallan se informan y las demás se guardan, todo en una sola transacción.
create function pascaldent.import_services(p_filas jsonb) returns jsonb
language plpgsql security invoker set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent.current_clinic_id();
  x jsonb; i int := 0; v_id uuid; v_creados int := 0; v_actualizados int := 0;
  v_errores jsonb := '[]'::jsonb;
  v_precio bigint; v_activo boolean; v_hint text;
begin
  if v_clinic is null then raise exception 'sin clínica' using errcode = '42501'; end if;
  if jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) > 2000 then
    raise exception 'envía hasta 2000 filas por vez' using errcode = '23514';
  end if;
  for x in select * from jsonb_array_elements(p_filas) loop
    i := i + 1;
    begin
      v_precio := (x ->> 'precio_base')::bigint;
      v_activo := coalesce((x ->> 'activo')::boolean, true);
      select s.id into v_id from pascaldent.services s where s.clinic_id = v_clinic and pascaldent.f_normalizar(s.nombre) = pascaldent.f_normalizar(x ->> 'nombre');
      if v_id is null then
        insert into pascaldent.services (clinic_id, nombre, cups_codigo, categoria, precio_base, duracion_min, activo)
        values (v_clinic, x ->> 'nombre', nullif(upper(btrim(x ->> 'cups_codigo')), ''), nullif(btrim(x ->> 'categoria'), ''), v_precio, nullif(x ->> 'duracion_min', '')::smallint, v_activo);
        v_creados := v_creados + 1;
      else
        update pascaldent.services set cups_codigo = nullif(upper(btrim(x ->> 'cups_codigo')), ''), categoria = nullif(btrim(x ->> 'categoria'), ''),
          precio_base = v_precio, duracion_min = nullif(x ->> 'duracion_min', '')::smallint, activo = v_activo
        where id = v_id and clinic_id = v_clinic;
        if not found then raise exception 'sin permiso' using errcode = '42501'; end if;
        v_actualizados := v_actualizados + 1;
      end if;
    exception
      when sqlstate '42501' then raise;
      when others then
        get stacked diagnostics v_hint = pg_exception_hint;
        v_errores := v_errores || jsonb_build_object('fila', i, 'codigo', sqlstate, 'pista', coalesce(v_hint, ''));
    end;
  end loop;
  return jsonb_build_object('creados', v_creados, 'actualizados', v_actualizados, 'errores', v_errores);
end $$;
revoke all on function pascaldent.import_services(jsonb) from public, anon;
grant execute on function pascaldent.import_services(jsonb) to authenticated;

-- ───────── Presupuestos / planes de tratamiento ─────────
create function pascaldent.plan_transition_ok(de text, a text) returns boolean
language sql immutable set search_path = pascaldent, pg_temp as $$
  select (de, a) in (
    ('borrador', 'presentado'), ('borrador', 'aceptado'), ('borrador', 'anulado'),
    ('presentado', 'borrador'), ('presentado', 'aceptado'), ('presentado', 'rechazado'), ('presentado', 'vencido'), ('presentado', 'anulado'),
    ('rechazado', 'borrador'), ('rechazado', 'presentado'), ('rechazado', 'anulado'),
    ('vencido', 'borrador'), ('vencido', 'anulado'),
    ('aceptado', 'en_curso'), ('aceptado', 'terminado'), ('aceptado', 'anulado'),
    ('en_curso', 'terminado'), ('en_curso', 'anulado'))
$$;
create function pascaldent.item_transition_ok(de text, a text) returns boolean
language sql immutable set search_path = pascaldent, pg_temp as $$
  select (de, a) in (('pendiente', 'realizado'), ('pendiente', 'anulado'), ('realizado', 'anulado'))
$$;
revoke all on function pascaldent.plan_transition_ok(text, text) from public, anon;
revoke all on function pascaldent.item_transition_ok(text, text) from public, anon;
grant execute on function pascaldent.plan_transition_ok(text, text) to authenticated;
grant execute on function pascaldent.item_transition_ok(text, text) to authenticated;

-- Consecutivo por clínica, sin huecos (se revierte con la transacción). Solo lo toca la función de crear.
create table pascaldent.treatment_plan_counters (
  clinic_id uuid primary key references pascaldent.clinics(id),
  ultimo bigint not null default 0 check (ultimo >= 0)
);

create table pascaldent.treatment_plans (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  numero bigint not null check (numero >= 1),
  version int not null default 1 check (version >= 1),
  reemplaza_a uuid,
  professional_id uuid,
  profesional_nombre text check (char_length(profesional_nombre) <= 120),
  agreement_id uuid,
  convenio_nombre text,
  convenio_descuento_pct numeric(5,2) check (convenio_descuento_pct between 0 and 100),
  estado text not null default 'borrador' check (estado in ('borrador', 'presentado', 'aceptado', 'rechazado', 'vencido', 'en_curso', 'terminado', 'anulado')),
  estado_motivo text check (char_length(estado_motivo) <= 1000),
  estado_cambiado_por uuid,
  estado_cambiado_en timestamptz,
  vigencia_hasta date not null,
  notas text check (char_length(notas) <= 2000),
  -- Totales: los fija la base a partir de los ítems no anulados (ver plans_before_write); nadie los escribe a mano.
  subtotal bigint not null default 0,
  descuento_total bigint not null default 0,
  ahorro_convenio bigint not null default 0,
  total bigint not null default 0,
  total_aceptado bigint,
  presentado_en timestamptz,
  aceptado_en timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint plans_patient_fk foreign key (patient_id, clinic_id) references pascaldent.patients (id, clinic_id),
  constraint plans_professional_fk foreign key (professional_id, clinic_id) references pascaldent.professionals (id, clinic_id),
  constraint plans_agreement_fk foreign key (agreement_id, clinic_id) references pascaldent.agreements (id, clinic_id),
  constraint plans_reemplaza_fk foreign key (reemplaza_a, clinic_id) references pascaldent.treatment_plans (id, clinic_id),
  constraint plans_numero_version unique (clinic_id, numero, version),
  constraint plans_llave unique (id, clinic_id),
  constraint plans_llave_paciente unique (id, patient_id, clinic_id),
  constraint plans_anulado_con_motivo check (estado <> 'anulado' or char_length(btrim(coalesce(estado_motivo, ''))) >= 5),
  constraint plans_aceptado_fecha check (estado not in ('aceptado', 'en_curso', 'terminado') or (aceptado_en is not null and total_aceptado is not null)),
  constraint plans_totales check (subtotal >= 0 and descuento_total >= 0 and total >= 0 and total = subtotal - descuento_total)
);
create index plans_paciente_idx on pascaldent.treatment_plans (clinic_id, patient_id, created_at desc);
create index plans_estado_idx on pascaldent.treatment_plans (clinic_id, estado, created_at desc);

create table pascaldent.treatment_plan_items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  plan_id uuid not null,
  patient_id uuid not null,
  orden int not null,
  service_id uuid not null,
  -- Copia al momento: si el servicio cambia de nombre o precio, el presupuesto no se altera.
  descripcion text not null check (char_length(btrim(descripcion)) between 1 and 160),
  cups_codigo text references pascaldent.cups_catalog(codigo),
  diente smallint check (diente between 11 and 18 or diente between 21 and 28 or diente between 31 and 38 or diente between 41 and 48
    or diente between 51 and 55 or diente between 61 and 65 or diente between 71 and 75 or diente between 81 and 85),
  superficie text check (superficie in ('V', 'L', 'M', 'D', 'O')),
  cantidad int not null default 1 check (cantidad between 1 and 999),
  precio_lista bigint not null check (precio_lista between 0 and 100000000000),
  precio_unitario bigint not null check (precio_unitario between 0 and 100000000000),
  desc_tipo text check (desc_tipo in ('porcentaje', 'valor')),
  desc_valor numeric(14,2) check (desc_valor >= 0),
  -- Calculados por la base (trigger): bruto = precio_unitario * cantidad; total = bruto - descuento.
  bruto bigint not null default 0,
  descuento_monto bigint not null default 0,
  total bigint not null default 0,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'realizado', 'anulado')),
  estado_motivo text check (char_length(estado_motivo) <= 1000),
  realizado_en timestamptz,
  realizado_por uuid,
  adicional boolean not null default false,
  -- Entrada «plan» del odontograma de la que salió (solo el identificador; el contenido clínico no se copia).
  origen_odontograma_id uuid,
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint items_plan_fk foreign key (plan_id, patient_id, clinic_id) references pascaldent.treatment_plans (id, patient_id, clinic_id),
  constraint items_service_fk foreign key (service_id, clinic_id) references pascaldent.services (id, clinic_id),
  constraint items_origen_fk foreign key (origen_odontograma_id, clinic_id) references pascaldent.odontogram_entries (id, clinic_id),
  -- Llaves estables para F3-2: payment_allocations (payment_id, item_id, plan_id, clinic_id, monto) referenciará (item, plan, clínica).
  constraint items_llave unique (id, clinic_id),
  constraint items_llave_plan unique (id, plan_id, clinic_id),
  constraint items_desc_coherente check ((desc_tipo is null) = (desc_valor is null)),
  constraint items_desc_pct check (desc_tipo is distinct from 'porcentaje' or desc_valor <= 100),
  constraint items_desc_valor_entero check (desc_tipo is distinct from 'valor' or desc_valor = trunc(desc_valor)),
  constraint items_totales check (bruto >= 0 and descuento_monto between 0 and bruto and total = bruto - descuento_monto)
);
create index items_plan_idx on pascaldent.treatment_plan_items (clinic_id, plan_id, orden);
create unique index items_origen_uidx on pascaldent.treatment_plan_items (plan_id, origen_odontograma_id) where origen_odontograma_id is not null and estado <> 'anulado';

create table pascaldent.treatment_plan_acceptances (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  plan_id uuid not null,
  patient_id uuid not null,
  con_firma boolean not null,
  firmante_tipo text check (firmante_tipo in ('paciente', 'representante')),
  firmante_nombre text check (char_length(btrim(firmante_nombre)) between 3 and 200),
  firmante_documento text check (char_length(btrim(firmante_documento)) between 3 and 40),
  firmante_parentesco text check (char_length(firmante_parentesco) <= 100),
  firma_metodo text check (firma_metodo in ('dibujada', 'escrita')),
  firma_path text,
  firma_sha256 text check (firma_sha256 ~ '^[0-9a-f]{64}$'),
  pdf_path text,
  pdf_sha256 text check (pdf_sha256 ~ '^[0-9a-f]{64}$'),
  pdf_original_sha256 text check (pdf_original_sha256 ~ '^[0-9a-f]{64}$'),
  -- Huella del contenido aceptado (ítems, precios y total). La calcula la base (_plan_hash).
  contenido_hash text not null check (contenido_hash ~ '^[0-9a-f]{64}$'),
  total_aceptado bigint not null,
  aceptado_por uuid,
  aceptado_en timestamptz not null default now(),
  constraint acceptances_plan_fk foreign key (plan_id, patient_id, clinic_id) references pascaldent.treatment_plans (id, patient_id, clinic_id),
  constraint acceptances_una unique (plan_id),
  constraint acceptances_firma_coherente check (
    (con_firma and firma_path is not null and firma_sha256 is not null and pdf_path is not null and pdf_sha256 is not null
       and firmante_tipo is not null and firmante_nombre is not null and firmante_documento is not null)
    or (not con_firma and firma_path is null and firma_sha256 is null and pdf_path is null and pdf_sha256 is null)),
  constraint acceptances_rutas check (
    (firma_path is null or firma_path like clinic_id::text || '/%') and (pdf_path is null or pdf_path like clinic_id::text || '/%')),
  constraint acceptances_representante check (firmante_tipo is distinct from 'representante' or char_length(btrim(coalesce(firmante_parentesco, ''))) > 0)
);

create table pascaldent.treatment_plan_events (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references pascaldent.clinics(id),
  plan_id uuid not null,
  de text,
  a text not null,
  motivo text,
  user_id uuid,
  created_at timestamptz not null default now(),
  constraint events_plan_fk foreign key (plan_id, clinic_id) references pascaldent.treatment_plans (id, clinic_id)
);
create index events_plan_idx on pascaldent.treatment_plan_events (clinic_id, plan_id, id);

-- ───────── Triggers de los ítems: cálculo del dinero e inmutabilidad ─────────
create function pascaldent.plan_items_before_write() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare p pascaldent.treatment_plans;
begin
  select * into p from pascaldent.treatment_plans where id = new.plan_id and clinic_id = new.clinic_id;
  if not found then raise exception 'el presupuesto no existe' using errcode = '23503'; end if;
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
    new.estado := 'pendiente'; new.estado_motivo := null; new.realizado_en := null; new.realizado_por := null;
    if p.estado = 'borrador' then new.adicional := false;
    elsif p.estado in ('aceptado', 'en_curso') then new.adicional := true;
    else raise exception 'no se agregan ítems a un presupuesto en estado %', p.estado using errcode = '23514', hint = 'plan_cerrado';
    end if;
    select coalesce(max(i.orden), 0) + 1 into new.orden from pascaldent.treatment_plan_items i where i.plan_id = new.plan_id;
  else
    if (new.clinic_id, new.plan_id, new.patient_id, new.service_id, new.descripcion, new.cups_codigo, new.precio_lista, new.precio_unitario, new.adicional, new.origen_odontograma_id, new.orden, new.created_by, new.created_at)
       is distinct from (old.clinic_id, old.plan_id, old.patient_id, old.service_id, old.descripcion, old.cups_codigo, old.precio_lista, old.precio_unitario, old.adicional, old.origen_odontograma_id, old.orden, old.created_by, old.created_at) then
      raise exception 'el servicio, el precio y el origen de un ítem no se cambian' using errcode = '42501', hint = 'item_inmutable';
    end if;
    if (new.cantidad, new.desc_tipo, new.desc_valor, new.diente, new.superficie) is distinct from (old.cantidad, old.desc_tipo, old.desc_valor, old.diente, old.superficie)
       and (p.estado <> 'borrador' or old.estado <> 'pendiente') then
      raise exception 'un presupuesto que ya salió de borrador no cambia sus ítems: agrega ítems adicionales o crea una versión nueva' using errcode = '42501', hint = 'plan_inmutable';
    end if;
    if new.estado is distinct from old.estado then
      if not pascaldent.item_transition_ok(old.estado, new.estado) then
        raise exception 'el ítem no puede pasar de % a %', old.estado, new.estado using errcode = '23514', hint = 'transicion_invalida';
      end if;
      if new.estado = 'realizado' then
        if p.estado not in ('aceptado', 'en_curso') then raise exception 'solo se marca realizado un ítem de un presupuesto aceptado' using errcode = '23514', hint = 'no_aceptado'; end if;
        new.estado_motivo := null; new.realizado_en := now(); new.realizado_por := auth.uid();
      elsif new.estado = 'anulado' then
        if p.estado not in ('borrador', 'aceptado', 'en_curso') then raise exception 'no se anulan ítems de un presupuesto en estado %', p.estado using errcode = '23514', hint = 'plan_cerrado'; end if;
        if p.estado <> 'borrador' and char_length(btrim(coalesce(new.estado_motivo, ''))) < 5 then
          raise exception 'anular un ítem exige un motivo' using errcode = '23514', hint = 'motivo_requerido';
        end if;
      end if;
    else
      new.estado_motivo := old.estado_motivo; new.realizado_en := old.realizado_en; new.realizado_por := old.realizado_por;
    end if;
  end if;
  -- Dinero: único lugar donde se calcula (ver el encabezado de la migración).
  new.bruto := new.precio_unitario * new.cantidad;
  new.descuento_monto := case new.desc_tipo
    when 'porcentaje' then round(new.bruto::numeric * new.desc_valor / 100)::bigint
    when 'valor' then new.desc_valor::bigint
    else 0 end;
  if new.descuento_monto > new.bruto then
    raise exception 'el descuento no puede ser mayor que el valor del ítem' using errcode = '23514', hint = 'descuento_excede';
  end if;
  new.total := new.bruto - new.descuento_monto;
  return new;
end $$;
create trigger plan_items_before_write before insert or update on pascaldent.treatment_plan_items
  for each row execute function pascaldent.plan_items_before_write();

-- Cada cambio en un ítem refresca el presupuesto: sus totales se recalculan en plans_before_write.
create function pascaldent.plan_items_after_write() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  update pascaldent.treatment_plans set updated_at = now() where id = new.plan_id;
  return null;
end $$;
create trigger plan_items_after_write after insert or update on pascaldent.treatment_plan_items
  for each row execute function pascaldent.plan_items_after_write();

-- ───────── Triggers del presupuesto: totales, estados e inmutabilidad ─────────
create function pascaldent.plans_before_write() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_act int; v_sub bigint; v_desc bigint; v_ah bigint; v_tot bigint; v_hoy date := pascaldent.hoy_co();
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_by := auth.uid(); new.created_at := now();
    new.estado := 'borrador'; new.estado_motivo := null; new.estado_cambiado_por := null; new.estado_cambiado_en := null;
    new.subtotal := 0; new.descuento_total := 0; new.ahorro_convenio := 0; new.total := 0; new.total_aceptado := null;
    new.presentado_en := null; new.aceptado_en := null;
    return new;
  end if;
  if (new.clinic_id, new.patient_id, new.numero, new.version, new.reemplaza_a, new.agreement_id, new.convenio_nombre, new.convenio_descuento_pct, new.created_by, new.created_at)
     is distinct from (old.clinic_id, old.patient_id, old.numero, old.version, old.reemplaza_a, old.agreement_id, old.convenio_nombre, old.convenio_descuento_pct, old.created_by, old.created_at) then
    raise exception 'el paciente, el consecutivo, la versión y el convenio de un presupuesto no se cambian' using errcode = '42501', hint = 'plan_inmutable';
  end if;
  if old.estado <> 'borrador'
     and (new.professional_id, new.profesional_nombre, new.notas, new.vigencia_hasta) is distinct from (old.professional_id, old.profesional_nombre, old.notas, old.vigencia_hasta) then
    raise exception 'un presupuesto que ya salió de borrador no se edita: vuelve a borrador o crea una versión nueva' using errcode = '42501', hint = 'plan_inmutable';
  end if;
  -- Los totales salen siempre de los ítems no anulados.
  select count(*) filter (where i.estado <> 'anulado'),
         coalesce(sum(i.bruto) filter (where i.estado <> 'anulado'), 0),
         coalesce(sum(i.descuento_monto) filter (where i.estado <> 'anulado'), 0),
         coalesce(sum((i.precio_lista - i.precio_unitario) * i.cantidad) filter (where i.estado <> 'anulado'), 0),
         coalesce(sum(i.total) filter (where i.estado <> 'anulado'), 0)
    into v_act, v_sub, v_desc, v_ah, v_tot from pascaldent.treatment_plan_items i where i.plan_id = new.id;
  new.subtotal := v_sub; new.descuento_total := v_desc; new.ahorro_convenio := v_ah; new.total := v_tot;
  new.total_aceptado := old.total_aceptado; new.aceptado_en := old.aceptado_en; new.presentado_en := old.presentado_en;

  if new.estado is distinct from old.estado then
    if not pascaldent.plan_transition_ok(old.estado, new.estado) then
      raise exception 'un presupuesto % no puede pasar a %', old.estado, new.estado using errcode = '23514', hint = 'transicion_invalida';
    end if;
    new.estado_cambiado_por := auth.uid();
    new.estado_cambiado_en := now();
    if new.estado in ('presentado', 'aceptado') then
      if v_act = 0 then raise exception 'el presupuesto no tiene ítems' using errcode = '23514', hint = 'sin_items'; end if;
      if new.vigencia_hasta < v_hoy then raise exception 'la vigencia del presupuesto ya pasó' using errcode = '23514', hint = 'vigencia_vencida'; end if;
    end if;
    if new.estado = 'presentado' then new.presentado_en := now(); end if;
    if new.estado = 'aceptado' then
      if not exists (select 1 from pascaldent.treatment_plan_acceptances a where a.plan_id = new.id) then
        raise exception 'falta el registro de aceptación' using errcode = '23514', hint = 'sin_aceptacion';
      end if;
      new.aceptado_en := now(); new.total_aceptado := new.total;
    end if;
    if new.estado = 'vencido' and new.vigencia_hasta >= v_hoy then
      raise exception 'el presupuesto sigue vigente' using errcode = '23514', hint = 'aun_vigente';
    end if;
    if new.estado = 'anulado' and char_length(btrim(coalesce(new.estado_motivo, ''))) < 5 then
      raise exception 'anular un presupuesto exige un motivo' using errcode = '23514', hint = 'motivo_requerido';
    end if;
    if new.estado not in ('anulado', 'rechazado') then new.estado_motivo := null; end if;
  else
    new.estado_motivo := old.estado_motivo; new.estado_cambiado_por := old.estado_cambiado_por; new.estado_cambiado_en := old.estado_cambiado_en;
  end if;
  return new;
end $$;
create trigger plans_before_write before insert or update on pascaldent.treatment_plans
  for each row execute function pascaldent.plans_before_write();

create function pascaldent.plans_after_write() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    insert into pascaldent.treatment_plan_events (clinic_id, plan_id, de, a, user_id) values (new.clinic_id, new.id, null, new.estado, auth.uid());
    perform pascaldent.presup_audit(new.clinic_id, 'presupuesto.crear', 'treatment_plans', new.id::text, null,
      jsonb_build_object('patient_id', new.patient_id, 'numero', new.numero, 'version', new.version, 'convenio', new.convenio_nombre));
  elsif new.estado is distinct from old.estado then
    insert into pascaldent.treatment_plan_events (clinic_id, plan_id, de, a, motivo, user_id) values (new.clinic_id, new.id, old.estado, new.estado, new.estado_motivo, auth.uid());
    perform pascaldent.presup_audit(new.clinic_id, 'presupuesto.' || new.estado, 'treatment_plans', new.id::text,
      jsonb_build_object('estado', old.estado), jsonb_strip_nulls(jsonb_build_object('estado', new.estado, 'numero', new.numero, 'version', new.version, 'total', new.total, 'motivo', new.estado_motivo)));
  end if;
  return null;
end $$;
create trigger plans_after_write after insert or update on pascaldent.treatment_plans
  for each row execute function pascaldent.plans_after_write();

create function pascaldent.plan_items_audit() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    perform pascaldent.presup_audit(new.clinic_id, 'presupuesto.item_agregar', 'treatment_plan_items', new.id::text, null,
      jsonb_strip_nulls(jsonb_build_object('plan_id', new.plan_id, 'servicio', new.service_id, 'cantidad', new.cantidad, 'precio', new.precio_unitario, 'total', new.total, 'adicional', new.adicional)));
  elsif new.estado is distinct from old.estado then
    perform pascaldent.presup_audit(new.clinic_id, 'presupuesto.item_' || new.estado, 'treatment_plan_items', new.id::text, jsonb_build_object('estado', old.estado),
      jsonb_strip_nulls(jsonb_build_object('plan_id', new.plan_id, 'estado', new.estado, 'motivo', new.estado_motivo)));
  elsif (new.cantidad, new.desc_tipo, new.desc_valor, new.diente, new.superficie) is distinct from (old.cantidad, old.desc_tipo, old.desc_valor, old.diente, old.superficie) then
    perform pascaldent.presup_audit(new.clinic_id, 'presupuesto.item_editar', 'treatment_plan_items', new.id::text, jsonb_build_object('total', old.total), jsonb_build_object('plan_id', new.plan_id, 'total', new.total));
  end if;
  return null;
end $$;
create trigger plan_items_audit after insert or update on pascaldent.treatment_plan_items
  for each row execute function pascaldent.plan_items_audit();

create function pascaldent.plan_acceptances_audit() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  perform pascaldent.presup_audit(new.clinic_id, 'presupuesto.aceptacion', 'treatment_plan_acceptances', new.id::text, null,
    jsonb_build_object('plan_id', new.plan_id, 'con_firma', new.con_firma, 'total', new.total_aceptado, 'hash', new.contenido_hash));
  return null;
end $$;
create function pascaldent.plan_acceptances_before_insert() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin new.aceptado_por := auth.uid(); new.aceptado_en := now(); return new; end $$;
create trigger plan_acceptances_before_insert before insert on pascaldent.treatment_plan_acceptances for each row execute function pascaldent.plan_acceptances_before_insert();
create trigger plan_acceptances_audit after insert on pascaldent.treatment_plan_acceptances for each row execute function pascaldent.plan_acceptances_audit();

-- Sin borrado ni edición donde no corresponde.
create trigger plans_no_delete before delete on pascaldent.treatment_plans for each row execute function pascaldent.presup_no_borrar();
create trigger plans_no_truncate before truncate on pascaldent.treatment_plans for each statement execute function pascaldent.presup_no_borrar();
create trigger items_no_delete before delete on pascaldent.treatment_plan_items for each row execute function pascaldent.presup_no_borrar();
create trigger items_no_truncate before truncate on pascaldent.treatment_plan_items for each statement execute function pascaldent.presup_no_borrar();
create trigger counters_no_delete before delete on pascaldent.treatment_plan_counters for each row execute function pascaldent.presup_no_borrar();
create function pascaldent.presup_solo_insertar() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin raise exception 'la aceptación y el historial del presupuesto son de solo inserción (% bloqueado en %)', tg_op, tg_table_name using errcode = '42501'; end $$;
create trigger acceptances_inmutable before update or delete on pascaldent.treatment_plan_acceptances for each row execute function pascaldent.presup_solo_insertar();
create trigger acceptances_no_truncate before truncate on pascaldent.treatment_plan_acceptances for each statement execute function pascaldent.presup_solo_insertar();
create trigger events_inmutable before update or delete on pascaldent.treatment_plan_events for each row execute function pascaldent.presup_solo_insertar();
create trigger events_no_truncate before truncate on pascaldent.treatment_plan_events for each statement execute function pascaldent.presup_solo_insertar();
revoke all on function pascaldent.plan_items_before_write() from public, anon, authenticated;
revoke all on function pascaldent.plan_items_after_write() from public, anon, authenticated;
revoke all on function pascaldent.plans_before_write() from public, anon, authenticated;
revoke all on function pascaldent.plans_after_write() from public, anon, authenticated;
revoke all on function pascaldent.plan_items_audit() from public, anon, authenticated;
revoke all on function pascaldent.plan_acceptances_audit() from public, anon, authenticated;
revoke all on function pascaldent.plan_acceptances_before_insert() from public, anon, authenticated;
revoke all on function pascaldent.presup_solo_insertar() from public, anon, authenticated;

-- ───────── RLS: solo lectura directa; todo cambio pasa por las funciones de abajo ─────────
do $$
declare t text;
begin
  foreach t in array array['treatment_plan_counters', 'treatment_plans', 'treatment_plan_items', 'treatment_plan_acceptances', 'treatment_plan_events'] loop
    execute format('alter table pascaldent.%I enable row level security', t);
    execute format('alter table pascaldent.%I force row level security', t);
    execute format('revoke all on pascaldent.%I from anon, authenticated', t);
    if t <> 'treatment_plan_counters' then
      execute format('grant select on pascaldent.%I to authenticated', t);
      execute format('create policy %I on pascaldent.%I for select to authenticated using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_read_budgets()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), %L)))', t || '_select', t, 'presupuestos');
    end if;
  end loop;
end $$;

-- ───────── Funciones transaccionales (SECURITY DEFINER: validan rol, feature y clínica ellas mismas) ─────────
create function pascaldent._presup_actor(p_nivel text) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v uuid := pascaldent.current_clinic_id(); ok boolean;
begin
  if v is null then raise exception 'sin clínica' using errcode = '42501'; end if;
  ok := case p_nivel when 'leer' then pascaldent.can_read_budgets() when 'escribir' then pascaldent.can_write_budgets()
                     when 'ejecutar' then pascaldent.can_execute_budgets() else false end;
  if not ok or not pascaldent.feature_enabled(v, auth.uid(), 'presupuestos') then
    raise exception 'no tienes permiso para esto en presupuestos, o el módulo está apagado' using errcode = '42501';
  end if;
  return v;
end $$;
revoke all on function pascaldent._presup_actor(text) from public, anon, authenticated;

-- Huella del contenido (ítems no anulados, precios y total). Misma entrada = misma huella.
create function pascaldent._plan_hash(p_plan uuid) returns text
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select encode(sha256(convert_to(
    p.clinic_id::text || '|' || p.numero || '|' || p.version || '|' || p.patient_id::text || '|' || coalesce(p.convenio_nombre, '') || '|'
    || coalesce((select string_agg(concat_ws(';', i.orden, i.service_id, i.descripcion, coalesce(i.cups_codigo, ''), coalesce(i.diente::text, ''), coalesce(i.superficie, ''),
                  i.cantidad, i.precio_unitario, i.descuento_monto, i.total), '|' order by i.orden)
                from pascaldent.treatment_plan_items i where i.plan_id = p.id and i.estado <> 'anulado'), '')
    || '|' || p.total, 'UTF8')), 'hex')
  from pascaldent.treatment_plans p where p.id = p_plan
$$;
revoke all on function pascaldent._plan_hash(uuid) from public, anon, authenticated;
create function pascaldent.plan_content_hash(p_plan uuid) returns text
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._presup_actor('leer');
begin
  if not exists (select 1 from pascaldent.treatment_plans where id = p_plan and clinic_id = v_clinic) then raise exception 'el presupuesto no existe' using errcode = '23503'; end if;
  return pascaldent._plan_hash(p_plan);
end $$;

-- Agrega ítems (borrador: ítems normales; aceptado o en curso: ítems adicionales). El precio lo fija la base:
-- precio del servicio, o el específico del convenio, o el descuento general del convenio redondeado.
create function pascaldent._plan_add_items(p_plan uuid, p_items jsonb) returns int
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare p pascaldent.treatment_plans; x jsonb; s pascaldent.services; v_lista bigint; v_precio bigint; v_origen uuid; v_n int := 0;
begin
  select * into p from pascaldent.treatment_plans where id = p_plan;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then raise exception 'agrega al menos un servicio' using errcode = '23514', hint = 'sin_items'; end if;
  if jsonb_array_length(p_items) > 200 then raise exception 'máximo 200 ítems por vez' using errcode = '23514'; end if;
  for x in select * from jsonb_array_elements(p_items) loop
    select * into s from pascaldent.services where id = (x ->> 'service_id')::uuid and clinic_id = p.clinic_id;
    if not found then raise exception 'el servicio no existe' using errcode = '23503', hint = 'servicio_no_existe'; end if;
    if not s.activo then raise exception 'el servicio % está inactivo', s.nombre using errcode = '23514', hint = 'servicio_inactivo'; end if;
    v_lista := s.precio_base;
    v_precio := v_lista;
    if p.agreement_id is not null then
      select ap.precio into v_precio from pascaldent.agreement_prices ap where ap.agreement_id = p.agreement_id and ap.service_id = s.id;
      if not found then v_precio := round(v_lista::numeric * (100 - p.convenio_descuento_pct) / 100)::bigint; end if;
    end if;
    v_origen := nullif(x ->> 'origen_odontograma_id', '')::uuid;
    if v_origen is not null then
      if not (pascaldent.can_read_history() and pascaldent.feature_enabled(p.clinic_id, auth.uid(), 'odontograma')) then
        raise exception 'traer tratamientos del odontograma exige poder leer la historia clínica' using errcode = '42501', hint = 'sin_historia';
      end if;
      if not exists (select 1 from pascaldent.odontogram_entries e where e.id = v_origen and e.clinic_id = p.clinic_id and e.patient_id = p.patient_id and e.tipo = 'plan' and e.estado = 'activo') then
        raise exception 'la entrada del odontograma no existe' using errcode = '23503', hint = 'origen_no_existe';
      end if;
    end if;
    insert into pascaldent.treatment_plan_items (clinic_id, plan_id, patient_id, service_id, descripcion, cups_codigo, diente, superficie, cantidad, precio_lista, precio_unitario, desc_tipo, desc_valor, origen_odontograma_id)
    values (p.clinic_id, p.id, p.patient_id, s.id, s.nombre, s.cups_codigo, nullif(x ->> 'diente', '')::smallint, nullif(x ->> 'superficie', ''),
            coalesce(nullif(x ->> 'cantidad', '')::int, 1), v_lista, v_precio, nullif(x ->> 'desc_tipo', ''), nullif(x ->> 'desc_valor', '')::numeric, v_origen);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function pascaldent._plan_add_items(uuid, jsonb) from public, anon, authenticated;

-- Crea el presupuesto con sus ítems en una sola transacción.
-- p_datos: {professional_id?, agreement_id?, vigencia_hasta? (por defecto hoy + 30 días), notas?, items: [{service_id, cantidad, diente, superficie, desc_tipo, desc_valor, origen_odontograma_id}]}
create function pascaldent.create_treatment_plan(p_patient uuid, p_datos jsonb) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._presup_actor('escribir');
  v_num bigint; v_id uuid := gen_random_uuid(); v_prof uuid; v_prof_nombre text; ag pascaldent.agreements; v_ag uuid;
  v_vig date;
begin
  if not exists (select 1 from pascaldent.patients where id = p_patient and clinic_id = v_clinic) then raise exception 'el paciente no existe' using errcode = '23503'; end if;
  v_prof := nullif(p_datos ->> 'professional_id', '')::uuid;
  if v_prof is null then select id into v_prof from pascaldent.professionals where clinic_id = v_clinic and profile_id = auth.uid() and activo; end if;
  if v_prof is not null then
    select nombre into v_prof_nombre from pascaldent.professionals where id = v_prof and clinic_id = v_clinic and activo;
    if not found then raise exception 'el profesional no existe o está inactivo' using errcode = '23503'; end if;
  end if;
  v_ag := nullif(p_datos ->> 'agreement_id', '')::uuid;
  if v_ag is not null then
    if not pascaldent.feature_enabled(v_clinic, auth.uid(), 'convenios') then raise exception 'los convenios no están disponibles para tu usuario' using errcode = '42501', hint = 'sin_convenios'; end if;
    select * into ag from pascaldent.agreements where id = v_ag and clinic_id = v_clinic;
    if not found then raise exception 'el convenio no existe' using errcode = '23503'; end if;
    if not ag.activo or (ag.vigencia_desde is not null and ag.vigencia_desde > pascaldent.hoy_co()) or (ag.vigencia_hasta is not null and ag.vigencia_hasta < pascaldent.hoy_co()) then
      raise exception 'el convenio no está vigente' using errcode = '23514', hint = 'convenio_no_vigente';
    end if;
  end if;
  v_vig := coalesce(nullif(p_datos ->> 'vigencia_hasta', '')::date, pascaldent.hoy_co() + 30);
  if v_vig < pascaldent.hoy_co() then raise exception 'la vigencia no puede estar en el pasado' using errcode = '23514', hint = 'vigencia_vencida'; end if;
  insert into pascaldent.treatment_plan_counters (clinic_id, ultimo) values (v_clinic, 1)
  on conflict (clinic_id) do update set ultimo = pascaldent.treatment_plan_counters.ultimo + 1 returning ultimo into v_num;
  insert into pascaldent.treatment_plans (id, clinic_id, patient_id, numero, professional_id, profesional_nombre, agreement_id, convenio_nombre, convenio_descuento_pct, vigencia_hasta, notas)
  values (v_id, v_clinic, p_patient, v_num, v_prof, v_prof_nombre, v_ag, ag.nombre, ag.descuento_pct, v_vig, nullif(btrim(p_datos ->> 'notas'), ''));
  perform pascaldent._plan_add_items(v_id, p_datos -> 'items');
  return v_id;
end $$;

create function pascaldent.add_plan_items(p_plan uuid, p_items jsonb) returns int
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._presup_actor('escribir');
begin
  perform 1 from pascaldent.treatment_plans where id = p_plan and clinic_id = v_clinic for update;
  if not found then raise exception 'el presupuesto no existe' using errcode = '23503'; end if;
  return pascaldent._plan_add_items(p_plan, p_items);
end $$;

-- Cambia cantidad, descuento, diente o superficie de un ítem (solo en borrador; el trigger lo exige).
create function pascaldent.update_plan_item(p_item uuid, p_datos jsonb) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._presup_actor('escribir'); i pascaldent.treatment_plan_items;
begin
  select * into i from pascaldent.treatment_plan_items where id = p_item and clinic_id = v_clinic;
  if not found then raise exception 'el ítem no existe' using errcode = '23503'; end if;
  perform 1 from pascaldent.treatment_plans where id = i.plan_id for update;
  update pascaldent.treatment_plan_items set
    cantidad = case when p_datos ? 'cantidad' then (p_datos ->> 'cantidad')::int else cantidad end,
    desc_tipo = case when p_datos ? 'desc_tipo' then nullif(p_datos ->> 'desc_tipo', '') else desc_tipo end,
    desc_valor = case when p_datos ? 'desc_valor' then nullif(p_datos ->> 'desc_valor', '')::numeric else desc_valor end,
    diente = case when p_datos ? 'diente' then nullif(p_datos ->> 'diente', '')::smallint else diente end,
    superficie = case when p_datos ? 'superficie' then nullif(p_datos ->> 'superficie', '') else superficie end
  where id = p_item;
end $$;

create function pascaldent.update_treatment_plan(p_plan uuid, p_datos jsonb) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._presup_actor('escribir'); v_prof uuid; v_nombre text;
begin
  perform 1 from pascaldent.treatment_plans where id = p_plan and clinic_id = v_clinic for update;
  if not found then raise exception 'el presupuesto no existe' using errcode = '23503'; end if;
  if p_datos ? 'professional_id' then
    v_prof := nullif(p_datos ->> 'professional_id', '')::uuid;
    if v_prof is not null then
      select nombre into v_nombre from pascaldent.professionals where id = v_prof and clinic_id = v_clinic and activo;
      if not found then raise exception 'el profesional no existe o está inactivo' using errcode = '23503'; end if;
    end if;
  end if;
  update pascaldent.treatment_plans set
    professional_id = case when p_datos ? 'professional_id' then v_prof else professional_id end,
    profesional_nombre = case when p_datos ? 'professional_id' then v_nombre else profesional_nombre end,
    notas = case when p_datos ? 'notas' then nullif(btrim(p_datos ->> 'notas'), '') else notas end,
    vigencia_hasta = case when p_datos ? 'vigencia_hasta' then (p_datos ->> 'vigencia_hasta')::date else vigencia_hasta end
  where id = p_plan;
end $$;

-- Cierra el avance del plan: todos los ítems activos realizados -> terminado; el primero realizado -> en curso.
create function pascaldent._plan_progress(p_plan uuid) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare p pascaldent.treatment_plans; v_pend int; v_real int;
begin
  select * into p from pascaldent.treatment_plans where id = p_plan;
  if p.estado not in ('aceptado', 'en_curso') then return; end if;
  select count(*) filter (where estado = 'pendiente'), count(*) filter (where estado = 'realizado') into v_pend, v_real from pascaldent.treatment_plan_items where plan_id = p_plan;
  if v_pend = 0 and v_real > 0 then update pascaldent.treatment_plans set estado = 'terminado' where id = p_plan;
  elsif v_real > 0 and p.estado = 'aceptado' then update pascaldent.treatment_plans set estado = 'en_curso' where id = p_plan;
  end if;
end $$;
revoke all on function pascaldent._plan_progress(uuid) from public, anon, authenticated;

-- Marca un ítem como realizado (profesional, administrador o dueño). Mueve el plan a «en curso» y luego a «terminado».
create function pascaldent.mark_plan_item_done(p_item uuid) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._presup_actor('ejecutar'); i pascaldent.treatment_plan_items;
begin
  select * into i from pascaldent.treatment_plan_items where id = p_item and clinic_id = v_clinic;
  if not found then raise exception 'el ítem no existe' using errcode = '23503'; end if;
  perform 1 from pascaldent.treatment_plans where id = i.plan_id for update;
  if i.estado <> 'pendiente' then raise exception 'el ítem ya está %', i.estado using errcode = '23514', hint = 'transicion_invalida'; end if;
  update pascaldent.treatment_plan_items set estado = 'realizado' where id = p_item;
  perform pascaldent._plan_progress(i.plan_id);
end $$;

create function pascaldent.void_plan_item(p_item uuid, p_motivo text default null) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._presup_actor('escribir'); i pascaldent.treatment_plan_items;
begin
  select * into i from pascaldent.treatment_plan_items where id = p_item and clinic_id = v_clinic;
  if not found then raise exception 'el ítem no existe' using errcode = '23503'; end if;
  perform 1 from pascaldent.treatment_plans where id = i.plan_id for update;
  update pascaldent.treatment_plan_items set estado = 'anulado', estado_motivo = nullif(btrim(p_motivo), '') where id = p_item;
  perform pascaldent._plan_progress(i.plan_id);
end $$;

-- Cambio de estado: presentado, rechazado, borrador, en curso, terminado, anulado (con motivo). «aceptado» y «vencido» tienen su función.
create function pascaldent.set_plan_status(p_plan uuid, p_estado text, p_motivo text default null) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid; p pascaldent.treatment_plans;
begin
  if p_estado in ('aceptado', 'vencido') then raise exception 'usa la acción de aceptar (o el vencimiento automático)' using errcode = '23514', hint = 'transicion_invalida'; end if;
  v_clinic := pascaldent._presup_actor(case when p_estado in ('en_curso', 'terminado') then 'ejecutar' else 'escribir' end);
  select * into p from pascaldent.treatment_plans where id = p_plan and clinic_id = v_clinic for update;
  if not found then raise exception 'el presupuesto no existe' using errcode = '23503'; end if;
  -- Anular un presupuesto con trabajo ya realizado solo lo hace el dueño o el administrador.
  if p_estado = 'anulado' and exists (select 1 from pascaldent.treatment_plan_items where plan_id = p_plan and estado = 'realizado') and not pascaldent.is_clinic_admin() then
    raise exception 'solo el dueño o el administrador anula un presupuesto con tratamientos realizados' using errcode = '42501', hint = 'solo_admin';
  end if;
  update pascaldent.treatment_plans set estado = p_estado, estado_motivo = nullif(btrim(p_motivo), '') where id = p_plan;
end $$;

-- Marca como vencidos los presentados cuya vigencia ya pasó (la app lo llama al abrir las listas).
create function pascaldent.expire_treatment_plans() returns int
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._presup_actor('leer'); v_n int;
begin
  update pascaldent.treatment_plans set estado = 'vencido' where clinic_id = v_clinic and estado = 'presentado' and vigencia_hasta < pascaldent.hoy_co();
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Acepta el presupuesto (la firma es opcional). p_datos: {hash_esperado, con_firma, firmante_tipo, firmante_nombre, firmante_documento,
-- firmante_parentesco, firma_metodo, firma_path, firma_sha256, pdf_path, pdf_sha256, pdf_original_sha256}.
-- hash_esperado = plan_content_hash que vio el paciente: si el presupuesto cambió mientras tanto, no se acepta.
create function pascaldent.accept_treatment_plan(p_plan uuid, p_datos jsonb) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._presup_actor('escribir'); p pascaldent.treatment_plans; v_hash text; v_id uuid := gen_random_uuid(); v_firma boolean;
begin
  select * into p from pascaldent.treatment_plans where id = p_plan and clinic_id = v_clinic for update;
  if not found then raise exception 'el presupuesto no existe' using errcode = '23503'; end if;
  if p.estado not in ('borrador', 'presentado') then raise exception 'un presupuesto % no se puede aceptar', p.estado using errcode = '23514', hint = 'transicion_invalida'; end if;
  v_hash := pascaldent._plan_hash(p.id);
  if p_datos ->> 'hash_esperado' is distinct from v_hash then raise exception 'el presupuesto cambió: revísalo de nuevo antes de aceptarlo' using errcode = '23514', hint = 'cambio_concurrente'; end if;
  v_firma := coalesce((p_datos ->> 'con_firma')::boolean, false);
  insert into pascaldent.treatment_plan_acceptances (id, clinic_id, plan_id, patient_id, con_firma, firmante_tipo, firmante_nombre, firmante_documento, firmante_parentesco,
      firma_metodo, firma_path, firma_sha256, pdf_path, pdf_sha256, pdf_original_sha256, contenido_hash, total_aceptado)
  values (v_id, v_clinic, p.id, p.patient_id, v_firma,
      case when v_firma then coalesce(nullif(p_datos ->> 'firmante_tipo', ''), 'paciente') else nullif(p_datos ->> 'firmante_tipo', '') end,
      nullif(btrim(p_datos ->> 'firmante_nombre'), ''), nullif(btrim(p_datos ->> 'firmante_documento'), ''), nullif(btrim(p_datos ->> 'firmante_parentesco'), ''),
      case when v_firma then p_datos ->> 'firma_metodo' end, case when v_firma then p_datos ->> 'firma_path' end, case when v_firma then p_datos ->> 'firma_sha256' end,
      case when v_firma then p_datos ->> 'pdf_path' end, case when v_firma then p_datos ->> 'pdf_sha256' end, case when v_firma then p_datos ->> 'pdf_original_sha256' end,
      v_hash, p.total);
  update pascaldent.treatment_plans set estado = 'aceptado' where id = p.id;
  -- La versión anterior queda reemplazada (anulada con motivo) cuando la nueva se acepta.
  if p.reemplaza_a is not null then
    update pascaldent.treatment_plans set estado = 'anulado', estado_motivo = 'Reemplazado por la versión ' || p.version
    where id = p.reemplaza_a and clinic_id = v_clinic and estado in ('presentado', 'aceptado', 'rechazado', 'vencido');
  end if;
  return v_id;
end $$;

-- Versión nueva: copia los ítems pendientes (con los precios que ya tenían) a un borrador con el mismo número y versión + 1.
create function pascaldent.new_plan_version(p_plan uuid) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._presup_actor('escribir'); p pascaldent.treatment_plans; v_id uuid := gen_random_uuid(); v_ver int;
begin
  select * into p from pascaldent.treatment_plans where id = p_plan and clinic_id = v_clinic for update;
  if not found then raise exception 'el presupuesto no existe' using errcode = '23503'; end if;
  if p.estado not in ('presentado', 'rechazado', 'vencido', 'aceptado') then raise exception 'no se crea una versión de un presupuesto %', p.estado using errcode = '23514', hint = 'transicion_invalida'; end if;
  if exists (select 1 from pascaldent.treatment_plan_items where plan_id = p.id and estado = 'realizado') then
    raise exception 'ya hay tratamientos realizados: agrega ítems adicionales en vez de una versión nueva' using errcode = '23514', hint = 'hay_realizados';
  end if;
  select max(version) + 1 into v_ver from pascaldent.treatment_plans where clinic_id = v_clinic and numero = p.numero;
  insert into pascaldent.treatment_plans (id, clinic_id, patient_id, numero, version, reemplaza_a, professional_id, profesional_nombre, agreement_id, convenio_nombre, convenio_descuento_pct, vigencia_hasta, notas)
  values (v_id, v_clinic, p.patient_id, p.numero, v_ver, p.id, p.professional_id, p.profesional_nombre, p.agreement_id, p.convenio_nombre, p.convenio_descuento_pct,
          greatest(p.vigencia_hasta, pascaldent.hoy_co() + 30), p.notas);
  insert into pascaldent.treatment_plan_items (clinic_id, plan_id, patient_id, service_id, descripcion, cups_codigo, diente, superficie, cantidad, precio_lista, precio_unitario, desc_tipo, desc_valor, origen_odontograma_id)
  select clinic_id, v_id, patient_id, service_id, descripcion, cups_codigo, diente, superficie, cantidad, precio_lista, precio_unitario, desc_tipo, desc_valor, origen_odontograma_id
  from pascaldent.treatment_plan_items where plan_id = p.id and estado = 'pendiente' order by orden;
  return v_id;
end $$;

do $$
declare f text;
begin
  foreach f in array array['plan_content_hash(uuid)', 'create_treatment_plan(uuid, jsonb)', 'add_plan_items(uuid, jsonb)', 'update_plan_item(uuid, jsonb)',
    'update_treatment_plan(uuid, jsonb)', 'mark_plan_item_done(uuid)', 'void_plan_item(uuid, text)', 'set_plan_status(uuid, text, text)',
    'expire_treatment_plans()', 'accept_treatment_plan(uuid, jsonb)', 'new_plan_version(uuid)'] loop
    execute format('revoke all on function pascaldent.%s from public, anon', f);
    execute format('grant execute on function pascaldent.%s to authenticated', f);
  end loop;
end $$;

-- ───────── Bucket privado de las firmas de aceptación (propio: no depende de consentimientos ni de la historia) ─────────
-- clinic_id/patient_id/<presupuesto>-firma.png y -presupuesto.pdf. Primera carpeta = clínica del usuario; lee quien lee presupuestos,
-- sube quien los crea (recepción incluida) y con la feature «presupuestos». Sin UPDATE ni DELETE: la firma es inmutable.
do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'storage no existe: se omite el bucket de presupuestos';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('pascaldent-presupuestos', 'pascaldent-presupuestos', false, 3145728, array['image/png', 'application/pdf'])
  on conflict (id) do update set public = false, file_size_limit = 3145728, allowed_mime_types = array['image/png', 'application/pdf'];

  execute $p$create policy pascaldent_presupuestos_select on storage.objects for select to authenticated
    using (bucket_id = 'pascaldent-presupuestos'
           and (storage.foldername(name))[1] = (select pascaldent.current_clinic_id())::text
           and (select pascaldent.can_read_budgets())
           and (select pascaldent.feature_enabled(pascaldent.current_clinic_id(), (select auth.uid()), 'presupuestos')))$p$;
  execute $p$create policy pascaldent_presupuestos_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'pascaldent-presupuestos'
           and (storage.foldername(name))[1] = (select pascaldent.current_clinic_id())::text
           and (select pascaldent.can_write_budgets())
           and (select pascaldent.feature_enabled(pascaldent.current_clinic_id(), (select auth.uid()), 'presupuestos')))$p$;
end $$;

commit;
