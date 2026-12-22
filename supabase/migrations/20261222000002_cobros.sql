begin;

-- Caja y cobros flexibles (F3-2). Todo vive en el esquema pascaldent.
--
-- DINERO: pesos colombianos ENTEROS (bigint). Nunca float. No hay centavos ni redondeos en los pagos: lo que se cobra es lo que
--   se reparte. El único redondeo es el de las cuotas (ver create_installments): el residuo de dividir el saldo entre N cuotas
--   se suma a la ÚLTIMA cuota, así la suma de las cuotas es exactamente el saldo financiado.
-- QUIÉN CALCULA: la base. Nadie escribe directo en estas tablas (authenticated solo tiene SELECT): todo pasa por funciones
--   transaccionales SECURITY DEFINER con search_path fijo que validan rol, feature y clínica. Las tablas se protegen además con
--   triggers (inmutabilidad, sin DELETE/TRUNCATE) y disparadores de restricción (invariantes de dinero).
-- INVARIANTES (los vigilan triggers y las pruebas):
--   * payments.total = suma de payment_lines = payments.asignado + payments.a_favor
--   * asignado = suma de las asignaciones directas del pago; a_favor = lo generado en el libro de saldo a favor
--   * lo asignado activo a un ítem nunca supera el total del ítem (saldo del ítem >= 0)
--   * el saldo a favor del paciente, y el de cada pago de origen, nunca es negativo
-- CONCURRENCIA: cada operación toma primero un bloqueo de asesoría por paciente (_cobro_lock): dos cajeros sobre el mismo paciente
--   se serializan. El consecutivo del recibo sale de receipt_counters (una fila por clínica, bloqueada hasta el commit): sin saltos
--   ni duplicados, y si la transacción falla el número no se consume. IDEMPOTENCIA: cada envío trae una llave (única por clínica).
-- SALDO A FAVOR: libro de movimientos (credit_ledger) con origen siempre en un pago. Fuentes: el excedente de un abono o un anticipo
--   (generado) y el dinero que vuelve cuando se anula un ítem o un presupuesto con pagos (liberado). Usos: aplicarlo a ítems (aplicado,
--   primero lo más antiguo) o devolverlo al paciente (devuelto, con egreso en caja). Nunca se pierde un peso.
-- ANULAR UN PAGO (solo owner/admin, con motivo): revierte las asignaciones y el saldo a favor del pago y deja el recibo marcado
--   ANULADO con su número. Si el saldo a favor de ese pago ya se usó, se rechaza. El contra-movimiento va a la caja del pago si sigue
--   abierta; si ya cerró, a la caja actual de quien anula, sin tocar el cierre pasado.
-- ROLES: cobran owner, admin, recepción y caja (feature «caja»); el profesional ve el estado de cuenta pero no cobra; anulan y
--   devuelven solo owner y admin. Reportes de recaudo: owner, admin y caja con la feature «reportes». Sin «cobros_flexibles»: un solo
--   medio y reparto automático (el abono parcial y su recibo siempre existen).

-- ───────── Roles y utilidades ─────────
create function pascaldent.can_collect() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(pascaldent.current_role_code() in ('owner', 'admin', 'recepcion', 'caja'), false)
$$;
create function pascaldent.can_view_account() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(pascaldent.current_role_code() in ('owner', 'admin', 'profesional', 'recepcion', 'caja'), false)
$$;
create function pascaldent.can_see_all_cash() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(pascaldent.current_role_code() in ('owner', 'admin', 'caja'), false)
$$;
-- El estado de cuenta lo ve quien tiene caja o presupuestos (el profesional tiene presupuestos, no caja).
create function pascaldent.cobro_feature_ver(p_clinic uuid) returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select pascaldent.feature_enabled(p_clinic, auth.uid(), 'caja') or pascaldent.feature_enabled(p_clinic, auth.uid(), 'presupuestos')
$$;
do $$
declare f text;
begin
  foreach f in array array['can_collect()', 'can_view_account()', 'can_see_all_cash()', 'cobro_feature_ver(uuid)'] loop
    execute format('revoke all on function pascaldent.%s from public, anon', f);
    execute format('grant execute on function pascaldent.%s to authenticated', f);
  end loop;
end $$;

create function pascaldent.cobro_no_borrar() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin
  raise exception 'no se borra nada en caja ni cobros (% bloqueado en %); se anula con motivo', tg_op, tg_table_name using errcode = '42501';
end $$;
-- UPDATE solo sobre las columnas permitidas (los argumentos del trigger); todo lo demás es inmutable.
create function pascaldent.cobro_inmutable() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin
  if (to_jsonb(new) - tg_argv) is distinct from (to_jsonb(old) - tg_argv) then
    raise exception 'los registros de caja y cobros no se editan (solo cambian su estado, con trazabilidad)' using errcode = '42501', hint = 'inmutable';
  end if;
  return new;
end $$;
-- El estado solo sale del estado inicial (argumento): vigente -> anulado, abierta -> cerrada, activa -> revertida o liberada.
create function pascaldent.cobro_estado_una_via() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin
  if new.estado is distinct from old.estado and old.estado is distinct from tg_argv[0] then
    raise exception 'el estado % de este registro ya no cambia', old.estado using errcode = '23514', hint = 'estado_final';
  end if;
  return new;
end $$;
revoke all on function pascaldent.cobro_no_borrar() from public, anon, authenticated;
revoke all on function pascaldent.cobro_inmutable() from public, anon, authenticated;
revoke all on function pascaldent.cobro_estado_una_via() from public, anon, authenticated;

-- ───────── Medios de pago (catálogo global y extensible) ─────────
-- Wompi y QR (F3-3) se agregan con una fila nueva; nada del código depende de la lista cerrada.
create table pascaldent.payment_methods (
  code text primary key check (code ~ '^[a-z][a-z0-9_]{1,30}$'),
  nombre text not null check (char_length(btrim(nombre)) between 2 and 40),
  es_efectivo boolean not null default false,
  requiere_referencia boolean not null default false,
  activo boolean not null default true,
  orden smallint not null default 100
);
insert into pascaldent.payment_methods (code, nombre, es_efectivo, orden) values
  ('efectivo', 'Efectivo', true, 10),
  ('tarjeta_debito', 'Tarjeta débito', false, 20),
  ('tarjeta_credito', 'Tarjeta crédito', false, 30),
  ('transferencia', 'Transferencia', false, 40),
  ('nequi', 'Nequi', false, 50),
  ('daviplata', 'Daviplata', false, 60),
  ('otro', 'Otro', false, 90);

-- ───────── Cajas (sesiones de caja) ─────────
create table pascaldent.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  user_id uuid not null,
  usuario_nombre text,
  base bigint not null check (base between 0 and 100000000000),
  estado text not null default 'abierta' check (estado in ('abierta', 'cerrada')),
  abierta_en timestamptz not null default now(),
  cerrada_en timestamptz,
  cerrada_por uuid,
  conteo_efectivo bigint check (conteo_efectivo between 0 and 100000000000),
  esperado_efectivo bigint,
  diferencia bigint,
  resumen jsonb,
  nota_cierre text check (char_length(nota_cierre) <= 500),
  constraint cash_sessions_llave unique (id, clinic_id),
  constraint cash_sessions_cierre check ((estado = 'abierta') = (cerrada_en is null)
    and (estado = 'abierta' or (conteo_efectivo is not null and esperado_efectivo is not null and diferencia = conteo_efectivo - esperado_efectivo)))
);
-- Una caja abierta por usuario.
create unique index cash_sessions_una_abierta on pascaldent.cash_sessions (clinic_id, user_id) where estado = 'abierta';
create index cash_sessions_clinic_idx on pascaldent.cash_sessions (clinic_id, abierta_en desc);

-- ───────── Pagos (abonos) ─────────
create table pascaldent.payments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  session_id uuid not null,
  total bigint not null check (total between 1 and 100000000000),
  asignado bigint not null check (asignado >= 0),
  a_favor bigint not null check (a_favor >= 0),
  estado text not null default 'vigente' check (estado in ('vigente', 'anulado')),
  nota text check (char_length(nota) <= 500),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 80),
  created_by uuid,
  created_by_nombre text,
  created_at timestamptz not null default now(),
  anulado_por uuid,
  anulado_en timestamptz,
  anulado_motivo text check (char_length(anulado_motivo) <= 1000),
  constraint payments_suma check (total = asignado + a_favor),
  constraint payments_anulado check ((estado = 'vigente') = (anulado_en is null) and (estado = 'vigente' or char_length(btrim(coalesce(anulado_motivo, ''))) >= 5)),
  constraint payments_patient_fk foreign key (patient_id, clinic_id) references pascaldent.patients (id, clinic_id),
  constraint payments_session_fk foreign key (session_id, clinic_id) references pascaldent.cash_sessions (id, clinic_id),
  constraint payments_llave unique (id, clinic_id),
  constraint payments_llave_paciente unique (id, patient_id, clinic_id),
  constraint payments_idempotencia unique (clinic_id, idempotency_key)
);
create index payments_patient_idx on pascaldent.payments (clinic_id, patient_id, created_at desc);
create index payments_session_idx on pascaldent.payments (clinic_id, session_id);

create table pascaldent.payment_lines (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  payment_id uuid not null,
  medio text not null references pascaldent.payment_methods(code),
  monto bigint not null check (monto between 1 and 100000000000),
  referencia text check (char_length(referencia) <= 60),
  constraint payment_lines_payment_fk foreign key (payment_id, clinic_id) references pascaldent.payments (id, clinic_id)
);
create index payment_lines_payment_idx on pascaldent.payment_lines (clinic_id, payment_id);

-- Reparto del dinero a los ítems. payment_id es siempre el pago de ORIGEN del dinero: origen 'pago' = el abono mismo;
-- origen 'saldo_favor' = dinero que quedó a favor de ese pago y se aplicó después.
create table pascaldent.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  payment_id uuid not null,
  item_id uuid not null,
  plan_id uuid not null,
  monto bigint not null check (monto between 1 and 100000000000),
  origen text not null check (origen in ('pago', 'saldo_favor')),
  estado text not null default 'activa' check (estado in ('activa', 'revertida', 'liberada')),
  cambiado_en timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint allocations_payment_fk foreign key (payment_id, patient_id, clinic_id) references pascaldent.payments (id, patient_id, clinic_id),
  constraint allocations_item_fk foreign key (item_id, plan_id, clinic_id) references pascaldent.treatment_plan_items (id, plan_id, clinic_id),
  constraint allocations_estado check ((estado = 'activa') = (cambiado_en is null)),
  constraint allocations_llave unique (id, clinic_id)
);
create index allocations_item_idx on pascaldent.payment_allocations (clinic_id, item_id) where estado = 'activa';
create index allocations_payment_idx on pascaldent.payment_allocations (clinic_id, payment_id);
create index allocations_patient_idx on pascaldent.payment_allocations (clinic_id, patient_id, created_at);

-- Devoluciones de saldo a favor (egreso de caja).
create table pascaldent.credit_refunds (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  session_id uuid not null,
  monto bigint not null check (monto between 1 and 100000000000),
  medio text not null references pascaldent.payment_methods(code),
  referencia text check (char_length(referencia) <= 60),
  motivo text not null check (char_length(btrim(motivo)) between 5 and 1000),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 80),
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint refunds_patient_fk foreign key (patient_id, clinic_id) references pascaldent.patients (id, clinic_id),
  constraint refunds_session_fk foreign key (session_id, clinic_id) references pascaldent.cash_sessions (id, clinic_id),
  constraint refunds_llave unique (id, clinic_id),
  constraint refunds_idempotencia unique (clinic_id, idempotency_key)
);

-- Libro del saldo a favor: positivo entra, negativo sale. El saldo del paciente es la suma; el del pago de origen, la suma de sus filas.
create table pascaldent.credit_ledger (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  payment_id uuid not null,
  tipo text not null check (tipo in ('generado', 'liberado', 'aplicado', 'devuelto', 'anulado')),
  monto bigint not null check (monto <> 0 and abs(monto) <= 100000000000),
  allocation_id uuid,
  refund_id uuid,
  motivo text check (char_length(motivo) <= 1000),
  user_id uuid,
  created_at timestamptz not null default now(),
  constraint ledger_signo check ((tipo in ('generado', 'liberado') and monto > 0) or (tipo in ('aplicado', 'devuelto', 'anulado') and monto < 0)),
  constraint ledger_payment_fk foreign key (payment_id, patient_id, clinic_id) references pascaldent.payments (id, patient_id, clinic_id),
  constraint ledger_allocation_fk foreign key (allocation_id, clinic_id) references pascaldent.payment_allocations (id, clinic_id),
  constraint ledger_refund_fk foreign key (refund_id, clinic_id) references pascaldent.credit_refunds (id, clinic_id)
);
create index ledger_patient_idx on pascaldent.credit_ledger (clinic_id, patient_id, payment_id);

-- Movimientos de caja: ingresos y egresos por medio (pagos, anulaciones, devoluciones y movimientos manuales con motivo).
create table pascaldent.cash_movements (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  session_id uuid not null,
  caja_user uuid not null,
  tipo text not null check (tipo in ('ingreso', 'egreso')),
  origen text not null check (origen in ('manual', 'pago', 'anulacion', 'devolucion')),
  medio text not null references pascaldent.payment_methods(code),
  monto bigint not null check (monto between 1 and 100000000000),
  referencia text check (char_length(referencia) <= 60),
  motivo text check (char_length(motivo) <= 1000),
  payment_id uuid,
  refund_id uuid,
  idempotency_key text check (char_length(idempotency_key) between 8 and 80),
  user_id uuid,
  created_at timestamptz not null default now(),
  constraint movements_session_fk foreign key (session_id, clinic_id) references pascaldent.cash_sessions (id, clinic_id),
  constraint movements_payment_fk foreign key (payment_id, clinic_id) references pascaldent.payments (id, clinic_id),
  constraint movements_refund_fk foreign key (refund_id, clinic_id) references pascaldent.credit_refunds (id, clinic_id),
  constraint movements_motivo check (origen <> 'manual' or char_length(btrim(coalesce(motivo, ''))) >= 5),
  constraint movements_origen check ((origen = 'pago' and tipo = 'ingreso' and payment_id is not null)
    or (origen = 'anulacion' and tipo = 'egreso' and payment_id is not null)
    or (origen = 'devolucion' and tipo = 'egreso' and refund_id is not null)
    or (origen = 'manual' and payment_id is null and refund_id is null))
);
create index movements_session_idx on pascaldent.cash_movements (clinic_id, session_id, created_at);
create index movements_fecha_idx on pascaldent.cash_movements (clinic_id, created_at desc);
create unique index movements_idempotencia on pascaldent.cash_movements (clinic_id, idempotency_key) where idempotency_key is not null;

-- ───────── Recibos (consecutivo por clínica) ─────────
create table pascaldent.receipt_counters (
  clinic_id uuid primary key references pascaldent.clinics(id),
  ultimo bigint not null default 0 check (ultimo >= 0)
);
create table pascaldent.receipts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  payment_id uuid not null,
  patient_id uuid not null,
  numero bigint not null check (numero >= 1),
  estado text not null default 'vigente' check (estado in ('vigente', 'anulado')),
  -- Copia inmutable de lo que dice el recibo (paciente, medios, conceptos, saldo antes y después): no cambia aunque cambie el resto.
  datos jsonb not null,
  created_by uuid,
  created_at timestamptz not null default now(),
  anulado_en timestamptz,
  anulado_motivo text check (char_length(anulado_motivo) <= 1000),
  constraint receipts_payment_fk foreign key (payment_id, patient_id, clinic_id) references pascaldent.payments (id, patient_id, clinic_id),
  constraint receipts_un_recibo unique (payment_id),
  constraint receipts_numero unique (clinic_id, numero),
  constraint receipts_anulado check ((estado = 'vigente') = (anulado_en is null))
);
create index receipts_patient_idx on pascaldent.receipts (clinic_id, patient_id, numero desc);

-- ───────── Cuotas (cronograma opcional sobre un presupuesto) ─────────
create table pascaldent.installment_plans (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  patient_id uuid not null,
  plan_id uuid not null,
  monto_financiado bigint not null check (monto_financiado between 1 and 100000000000),
  cuotas smallint not null check (cuotas between 2 and 60),
  periodicidad text check (periodicidad in ('semanal', 'quincenal', 'mensual', 'personalizada')),
  estado text not null default 'activo' check (estado in ('activo', 'anulado')),
  anulado_motivo text check (char_length(anulado_motivo) <= 1000),
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint inst_plans_plan_fk foreign key (plan_id, patient_id, clinic_id) references pascaldent.treatment_plans (id, patient_id, clinic_id),
  constraint inst_plans_llave unique (id, clinic_id)
);
create unique index inst_plans_uno_activo on pascaldent.installment_plans (plan_id) where estado = 'activo';
create table pascaldent.installments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  installment_plan_id uuid not null,
  numero smallint not null check (numero >= 1),
  fecha_vencimiento date not null,
  valor bigint not null check (valor between 1 and 100000000000),
  constraint installments_plan_fk foreign key (installment_plan_id, clinic_id) references pascaldent.installment_plans (id, clinic_id),
  constraint installments_numero unique (installment_plan_id, numero)
);

-- ───────── Triggers: sin borrado, inmutabilidad y estados de una vía ─────────
do $$
declare t text;
begin
  foreach t in array array['cash_sessions', 'payments', 'payment_lines', 'payment_allocations', 'credit_refunds', 'credit_ledger', 'cash_movements',
                           'receipt_counters', 'receipts', 'installment_plans', 'installments'] loop
    execute format('create trigger %I before delete on pascaldent.%I for each row execute function pascaldent.cobro_no_borrar()', t || '_no_delete', t);
    execute format('create trigger %I before truncate on pascaldent.%I for each statement execute function pascaldent.cobro_no_borrar()', t || '_no_truncate', t);
  end loop;
end $$;
create trigger cash_sessions_inmutable before update on pascaldent.cash_sessions for each row
  execute function pascaldent.cobro_inmutable('estado', 'cerrada_en', 'cerrada_por', 'conteo_efectivo', 'esperado_efectivo', 'diferencia', 'resumen', 'nota_cierre');
create trigger cash_sessions_estado before update on pascaldent.cash_sessions for each row execute function pascaldent.cobro_estado_una_via('abierta');
create trigger payments_inmutable before update on pascaldent.payments for each row
  execute function pascaldent.cobro_inmutable('estado', 'anulado_por', 'anulado_en', 'anulado_motivo');
create trigger payments_estado before update on pascaldent.payments for each row execute function pascaldent.cobro_estado_una_via('vigente');
create trigger payment_lines_inmutable before update on pascaldent.payment_lines for each row execute function pascaldent.cobro_inmutable();
create trigger allocations_inmutable before update on pascaldent.payment_allocations for each row execute function pascaldent.cobro_inmutable('estado', 'cambiado_en');
create trigger allocations_estado before update on pascaldent.payment_allocations for each row execute function pascaldent.cobro_estado_una_via('activa');
create trigger refunds_inmutable before update on pascaldent.credit_refunds for each row execute function pascaldent.cobro_inmutable();
create trigger ledger_inmutable before update on pascaldent.credit_ledger for each row execute function pascaldent.cobro_inmutable();
create trigger movements_inmutable before update on pascaldent.cash_movements for each row execute function pascaldent.cobro_inmutable();
create trigger receipts_inmutable before update on pascaldent.receipts for each row execute function pascaldent.cobro_inmutable('estado', 'anulado_en', 'anulado_motivo');
create trigger receipts_estado before update on pascaldent.receipts for each row execute function pascaldent.cobro_estado_una_via('vigente');
create trigger inst_plans_inmutable before update on pascaldent.installment_plans for each row execute function pascaldent.cobro_inmutable('estado', 'anulado_motivo');
create trigger inst_plans_estado before update on pascaldent.installment_plans for each row execute function pascaldent.cobro_estado_una_via('activo');
create trigger installments_inmutable before update on pascaldent.installments for each row execute function pascaldent.cobro_inmutable();

-- Un movimiento solo entra a una caja abierta.
create function pascaldent.movements_before_insert() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  if not exists (select 1 from pascaldent.cash_sessions s where s.id = new.session_id and s.clinic_id = new.clinic_id and s.estado = 'abierta') then
    raise exception 'la caja ya está cerrada' using errcode = '23514', hint = 'caja_cerrada';
  end if;
  return new;
end $$;
create trigger movements_before_insert before insert on pascaldent.cash_movements for each row execute function pascaldent.movements_before_insert();
revoke all on function pascaldent.movements_before_insert() from public, anon, authenticated;

-- ───────── Cálculo de saldos (única definición de «deuda») ─────────
-- Ítems cobrables de un paciente: no anulados y de presupuestos aceptados (aceptado, en curso o terminado), con lo pagado y el saldo.
create function pascaldent._cobro_items(p_patient uuid) returns table (
  item_id uuid, plan_id uuid, plan_numero bigint, plan_version int, plan_estado text, plan_aceptado_en timestamptz,
  orden int, descripcion text, diente smallint, total bigint, pagado bigint, saldo bigint)
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select i.id, i.plan_id, p.numero, p.version, p.estado, p.aceptado_en, i.orden, i.descripcion, i.diente, i.total,
         coalesce(a.pagado, 0)::bigint, (i.total - coalesce(a.pagado, 0))::bigint
  from pascaldent.treatment_plan_items i
  join pascaldent.treatment_plans p on p.id = i.plan_id
  left join lateral (select sum(x.monto) as pagado from pascaldent.payment_allocations x where x.item_id = i.id and x.estado = 'activa') a on true
  where i.patient_id = p_patient and i.estado <> 'anulado' and p.estado in ('aceptado', 'en_curso', 'terminado')
$$;
create function pascaldent._cobro_deuda(p_patient uuid) returns bigint
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(sum(saldo), 0)::bigint from pascaldent._cobro_items(p_patient)
$$;
create function pascaldent._cobro_favor(p_patient uuid) returns bigint
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(sum(monto), 0)::bigint from pascaldent.credit_ledger where patient_id = p_patient
$$;
-- Pagos de origen con saldo a favor disponible, del más antiguo al más nuevo.
create function pascaldent._cobro_fuentes(p_patient uuid) returns table (payment_id uuid, restante bigint)
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select l.payment_id, sum(l.monto)::bigint from pascaldent.credit_ledger l join pascaldent.payments p on p.id = l.payment_id
  where l.patient_id = p_patient and p.estado = 'vigente'
  group by l.payment_id, p.created_at having sum(l.monto) > 0 order by p.created_at, l.payment_id
$$;
create function pascaldent._cobro_lock(p_patient uuid) returns void
language sql security definer set search_path = pascaldent, pg_temp as $$
  select pg_advisory_xact_lock(hashtextextended('pascaldent.cobro.' || p_patient::text, 0))
$$;
revoke all on function pascaldent._cobro_items(uuid) from public, anon, authenticated;
revoke all on function pascaldent._cobro_deuda(uuid) from public, anon, authenticated;
revoke all on function pascaldent._cobro_favor(uuid) from public, anon, authenticated;
revoke all on function pascaldent._cobro_fuentes(uuid) from public, anon, authenticated;
revoke all on function pascaldent._cobro_lock(uuid) from public, anon, authenticated;

create function pascaldent._cobro_actor(p_nivel text) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v uuid := pascaldent.current_clinic_id(); ok boolean;
begin
  if v is null then raise exception 'sin clínica' using errcode = '42501'; end if;
  ok := case p_nivel
    when 'cobrar' then pascaldent.can_collect() and pascaldent.feature_enabled(v, auth.uid(), 'caja')
    when 'ver' then pascaldent.can_view_account() and pascaldent.cobro_feature_ver(v)
    when 'anular' then pascaldent.is_clinic_admin() and pascaldent.feature_enabled(v, auth.uid(), 'caja')
    when 'reporte' then coalesce(pascaldent.current_role_code() in ('owner', 'admin', 'caja'), false) and pascaldent.feature_enabled(v, auth.uid(), 'reportes')
    else false end;
  if not coalesce(ok, false) then
    raise exception 'no tienes permiso para esto en caja y cobros, o el módulo está apagado' using errcode = '42501', hint = 'sin_permiso';
  end if;
  return v;
end $$;
revoke all on function pascaldent._cobro_actor(text) from public, anon, authenticated;

-- ───────── Disparadores de restricción: invariantes de dinero ─────────
-- Un ítem no recibe más de lo que vale, y solo si sigue siendo cobrable.
create function pascaldent.allocations_check() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare i pascaldent.treatment_plan_items; p_estado text; v_suma bigint;
begin
  if new.estado <> 'activa' then return null; end if;
  select * into i from pascaldent.treatment_plan_items where id = new.item_id for no key update;
  if i.patient_id is distinct from new.patient_id then raise exception 'el ítem no es de este paciente' using errcode = '23514', hint = 'item_invalido'; end if;
  if tg_op = 'INSERT' then
    select estado into p_estado from pascaldent.treatment_plans where id = i.plan_id;
    if i.estado = 'anulado' or p_estado not in ('aceptado', 'en_curso', 'terminado') then
      raise exception 'el ítem no se puede cobrar: está anulado o su presupuesto no está aceptado' using errcode = '23514', hint = 'item_no_cobrable';
    end if;
  end if;
  select coalesce(sum(monto), 0) into v_suma from pascaldent.payment_allocations where item_id = new.item_id and estado = 'activa';
  if v_suma > i.total then
    raise exception 'el pago supera el saldo del ítem «%»', i.descripcion using errcode = '23514', hint = 'excede_saldo';
  end if;
  return null;
end $$;
create trigger allocations_check after insert or update on pascaldent.payment_allocations for each row execute function pascaldent.allocations_check();

-- Un pago cuadra: medios = total; asignado y a favor coinciden con lo registrado (se comprueba al final de la transacción).
create function pascaldent.payments_check() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_lineas bigint; v_dir bigint; v_gen bigint;
begin
  select coalesce(sum(monto), 0) into v_lineas from pascaldent.payment_lines where payment_id = new.id;
  select coalesce(sum(monto), 0) into v_dir from pascaldent.payment_allocations where payment_id = new.id and origen = 'pago';
  select coalesce(sum(monto), 0) into v_gen from pascaldent.credit_ledger where payment_id = new.id and tipo = 'generado';
  if v_lineas <> new.total or v_dir <> new.asignado or v_gen <> new.a_favor then
    raise exception 'el pago no cuadra: medios %, total %, asignado % (%), a favor % (%)', v_lineas, new.total, new.asignado, v_dir, new.a_favor, v_gen
      using errcode = '23514', hint = 'pago_no_cuadra';
  end if;
  return null;
end $$;
create constraint trigger payments_check after insert on pascaldent.payments deferrable initially deferred for each row execute function pascaldent.payments_check();

-- El saldo a favor nunca es negativo: ni el del paciente ni el de cada pago de origen.
create function pascaldent.ledger_check() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  if (select coalesce(sum(monto), 0) from pascaldent.credit_ledger where patient_id = new.patient_id) < 0
     or (select coalesce(sum(monto), 0) from pascaldent.credit_ledger where payment_id = new.payment_id) < 0 then
    raise exception 'el saldo a favor no puede quedar negativo' using errcode = '23514', hint = 'favor_insuficiente';
  end if;
  return null;
end $$;
create constraint trigger ledger_check after insert on pascaldent.credit_ledger deferrable initially deferred for each row execute function pascaldent.ledger_check();
revoke all on function pascaldent.allocations_check() from public, anon, authenticated;
revoke all on function pascaldent.payments_check() from public, anon, authenticated;
revoke all on function pascaldent.ledger_check() from public, anon, authenticated;

-- ───────── RLS: solo lectura directa; todo cambio pasa por las funciones de abajo ─────────
do $$
declare t text;
begin
  foreach t in array array['payment_methods', 'cash_sessions', 'payments', 'payment_lines', 'payment_allocations', 'credit_refunds', 'credit_ledger',
                           'cash_movements', 'receipt_counters', 'receipts', 'installment_plans', 'installments'] loop
    execute format('alter table pascaldent.%I enable row level security', t);
    execute format('alter table pascaldent.%I force row level security', t);
    execute format('revoke all on pascaldent.%I from anon, authenticated', t);
    if t <> 'receipt_counters' then execute format('grant select on pascaldent.%I to authenticated', t); end if;
  end loop;
end $$;
revoke all on all tables in schema pascaldent from anon;

create policy payment_methods_select on pascaldent.payment_methods for select to authenticated using (true);
create policy payment_methods_platform_all on pascaldent.payment_methods for all to authenticated
  using ((select pascaldent.is_platform_admin())) with check ((select pascaldent.is_platform_admin()));
grant insert, update on pascaldent.payment_methods to authenticated;

-- Estado de cuenta: lo ven los cinco roles (el profesional incluido) con caja o presupuestos.
do $$
declare t text;
begin
  foreach t in array array['payments', 'payment_lines', 'payment_allocations', 'credit_refunds', 'credit_ledger', 'receipts', 'installment_plans', 'installments'] loop
    execute format('create policy %I on pascaldent.%I for select to authenticated using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_view_account()) and (select pascaldent.cobro_feature_ver(clinic_id)))', t || '_select', t);
  end loop;
end $$;
-- Cajas y sus movimientos: owner, admin y caja ven todas; recepción solo las suyas. Feature «caja».
create policy cash_sessions_select on pascaldent.cash_sessions for select to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_collect())
         and ((select pascaldent.can_see_all_cash()) or user_id = (select auth.uid()))
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'caja')));
create policy cash_movements_select on pascaldent.cash_movements for select to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_collect())
         and ((select pascaldent.can_see_all_cash()) or caja_user = (select auth.uid()))
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'caja')));

-- ───────── Auditoría (reutiliza presup_audit; el contenido son identificadores y montos, nada clínico) ─────────
-- Cajas ─────────
create function pascaldent.open_cash_session(p_base bigint default 0) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._cobro_actor('cobrar'); v_id uuid := gen_random_uuid(); v_nombre text;
begin
  if p_base is null or p_base < 0 or p_base > 100000000000 then raise exception 'la base debe ser un valor en pesos, sin decimales' using errcode = '23514', hint = 'monto_invalido'; end if;
  if exists (select 1 from pascaldent.cash_sessions where clinic_id = v_clinic and user_id = auth.uid() and estado = 'abierta') then
    raise exception 'ya tienes una caja abierta' using errcode = '23505', hint = 'caja_ya_abierta';
  end if;
  select full_name into v_nombre from pascaldent.profiles where user_id = auth.uid();
  insert into pascaldent.cash_sessions (id, clinic_id, user_id, usuario_nombre, base) values (v_id, v_clinic, auth.uid(), v_nombre, p_base);
  perform pascaldent.presup_audit(v_clinic, 'caja.abrir', 'cash_sessions', v_id::text, null, jsonb_build_object('base', p_base));
  return v_id;
exception when unique_violation then
  raise exception 'ya tienes una caja abierta' using errcode = '23505', hint = 'caja_ya_abierta';
end $$;

-- Totales por medio de una caja (ingresos y egresos).
create function pascaldent._cash_totales(p_session uuid) returns table (medio text, ingresos bigint, egresos bigint)
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select m.medio, coalesce(sum(m.monto) filter (where m.tipo = 'ingreso'), 0)::bigint, coalesce(sum(m.monto) filter (where m.tipo = 'egreso'), 0)::bigint
  from pascaldent.cash_movements m where m.session_id = p_session group by m.medio
$$;
revoke all on function pascaldent._cash_totales(uuid) from public, anon, authenticated;
create function pascaldent._cash_esperado(p_session uuid) returns bigint
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select s.base + coalesce((select sum(case when m.tipo = 'ingreso' then m.monto else -m.monto end) from pascaldent.cash_movements m
                            join pascaldent.payment_methods pm on pm.code = m.medio and pm.es_efectivo where m.session_id = s.id), 0)::bigint
  from pascaldent.cash_sessions s where s.id = p_session
$$;
revoke all on function pascaldent._cash_esperado(uuid) from public, anon, authenticated;

-- Movimiento manual (ingreso o egreso) con motivo, en la caja abierta del usuario.
create function pascaldent.add_cash_movement(p_tipo text, p_monto bigint, p_motivo text, p_medio text default 'efectivo', p_key text default null) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._cobro_actor('cobrar'); s pascaldent.cash_sessions; v_id uuid := gen_random_uuid(); m pascaldent.payment_methods; v_prev uuid;
begin
  if p_tipo not in ('ingreso', 'egreso') then raise exception 'el tipo es ingreso o egreso' using errcode = '23514', hint = 'tipo_invalido'; end if;
  if p_monto is null or p_monto < 1 or p_monto > 100000000000 then raise exception 'el valor debe ser un entero en pesos mayor que cero' using errcode = '23514', hint = 'monto_invalido'; end if;
  if char_length(btrim(coalesce(p_motivo, ''))) < 5 then raise exception 'escribe el motivo (mínimo 5 letras)' using errcode = '23514', hint = 'motivo_requerido'; end if;
  select * into m from pascaldent.payment_methods where code = p_medio and activo;
  if not found then raise exception 'ese medio de pago no existe' using errcode = '23514', hint = 'medio_invalido'; end if;
  select * into s from pascaldent.cash_sessions where clinic_id = v_clinic and user_id = auth.uid() and estado = 'abierta' for update;
  if not found then raise exception 'abre tu caja para registrar movimientos' using errcode = '23514', hint = 'sin_caja_abierta'; end if;
  if p_key is not null then
    select id into v_prev from pascaldent.cash_movements where clinic_id = v_clinic and idempotency_key = p_key;
    if found then return v_prev; end if;
  end if;
  if p_tipo = 'egreso' and m.es_efectivo and pascaldent._cash_esperado(s.id) < p_monto then
    raise exception 'no hay tanto efectivo en la caja para sacar ese valor' using errcode = '23514', hint = 'efectivo_insuficiente';
  end if;
  insert into pascaldent.cash_movements (id, clinic_id, session_id, caja_user, tipo, origen, medio, monto, motivo, idempotency_key, user_id)
  values (v_id, v_clinic, s.id, s.user_id, p_tipo, 'manual', p_medio, p_monto, btrim(p_motivo), p_key, auth.uid());
  perform pascaldent.presup_audit(v_clinic, 'caja.movimiento', 'cash_movements', v_id::text, null,
    jsonb_build_object('tipo', p_tipo, 'monto', p_monto, 'medio', p_medio, 'motivo', btrim(p_motivo)));
  return v_id;
end $$;

-- Cierra la caja con el conteo de efectivo. La base calcula lo esperado y la diferencia; una diferencia exige una nota.
create function pascaldent.close_cash_session(p_session uuid, p_conteo bigint, p_nota text default null) returns jsonb
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._cobro_actor('cobrar'); s pascaldent.cash_sessions; v_esp bigint; v_dif bigint; v_res jsonb;
begin
  if p_conteo is null or p_conteo < 0 or p_conteo > 100000000000 then raise exception 'el conteo debe ser un valor en pesos, sin decimales' using errcode = '23514', hint = 'monto_invalido'; end if;
  select * into s from pascaldent.cash_sessions where id = p_session and clinic_id = v_clinic for update;
  if not found then raise exception 'la caja no existe' using errcode = '23503'; end if;
  if s.user_id <> auth.uid() and not pascaldent.is_clinic_admin() then raise exception 'solo cierra esta caja quien la abrió o el administrador' using errcode = '42501', hint = 'solo_propia'; end if;
  if s.estado <> 'abierta' then raise exception 'esta caja ya está cerrada' using errcode = '23514', hint = 'ya_cerrada'; end if;
  v_esp := pascaldent._cash_esperado(s.id);
  v_dif := p_conteo - v_esp;
  if v_dif <> 0 and char_length(btrim(coalesce(p_nota, ''))) < 5 then
    raise exception 'hay una diferencia de caja: explícala en la nota (mínimo 5 letras)' using errcode = '23514', hint = 'diferencia_sin_nota';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('medio', t.medio, 'nombre', pm.nombre, 'ingresos', t.ingresos, 'egresos', t.egresos) order by pm.orden), '[]'::jsonb)
    into v_res from pascaldent._cash_totales(s.id) t join pascaldent.payment_methods pm on pm.code = t.medio;
  update pascaldent.cash_sessions set estado = 'cerrada', cerrada_en = now(), cerrada_por = auth.uid(), conteo_efectivo = p_conteo,
    esperado_efectivo = v_esp, diferencia = v_dif, resumen = v_res, nota_cierre = nullif(btrim(p_nota), '') where id = s.id;
  perform pascaldent.presup_audit(v_clinic, 'caja.cerrar', 'cash_sessions', s.id::text, jsonb_build_object('base', s.base),
    jsonb_strip_nulls(jsonb_build_object('esperado', v_esp, 'conteo', p_conteo, 'diferencia', v_dif, 'nota', nullif(btrim(p_nota), ''))));
  return jsonb_build_object('esperado', v_esp, 'conteo', p_conteo, 'diferencia', v_dif);
end $$;

-- Resumen de una caja (abierta o cerrada): base, esperado en efectivo y totales por medio.
create function pascaldent.cash_session_summary(p_session uuid) returns jsonb
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._cobro_actor('cobrar'); s pascaldent.cash_sessions;
begin
  select * into s from pascaldent.cash_sessions where id = p_session and clinic_id = v_clinic;
  if not found or (s.user_id <> auth.uid() and not pascaldent.can_see_all_cash()) then raise exception 'la caja no existe' using errcode = '23503'; end if;
  return jsonb_build_object('session_id', s.id, 'estado', s.estado, 'base', s.base,
    'esperado_efectivo', case when s.estado = 'abierta' then pascaldent._cash_esperado(s.id) else s.esperado_efectivo end,
    'por_medio', coalesce((select jsonb_agg(jsonb_build_object('medio', t.medio, 'nombre', pm.nombre, 'ingresos', t.ingresos, 'egresos', t.egresos) order by pm.orden)
                           from pascaldent._cash_totales(s.id) t join pascaldent.payment_methods pm on pm.code = t.medio), '[]'::jsonb));
end $$;

-- ───────── Abonos ─────────
-- p_medios: [{medio, monto, referencia?}] (varios medios exigen cobros_flexibles; la suma es el total del abono).
-- p_reparto: null = automático (primero p_plan si se indica, luego el presupuesto más antiguo con saldo, lo que sobre queda a favor);
--   [{item_id, monto}] = reparto manual y [] = todo a saldo a favor (anticipo): ambos exigen cobros_flexibles.
-- p_key: llave del envío (idempotencia): repetirla devuelve el mismo recibo sin cobrar otra vez.
create function pascaldent.register_payment(p_patient uuid, p_medios jsonb, p_reparto jsonb default null, p_key text default null, p_nota text default null, p_plan uuid default null) returns jsonb
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._cobro_actor('cobrar');
  v_flex boolean := pascaldent.feature_enabled(v_clinic, auth.uid(), 'cobros_flexibles');
  s pascaldent.cash_sessions; prev pascaldent.payments; x jsonb; m pascaldent.payment_methods; r record; pac pascaldent.patients;
  v_id uuid := gen_random_uuid(); v_rec uuid := gen_random_uuid(); v_num bigint;
  v_total bigint := 0; v_asig bigint := 0; v_fav bigint; v_monto bigint; v_ref text; v_take bigint; v_resto bigint;
  v_lineas jsonb := '[]'::jsonb; v_asigs jsonb := '[]'::jsonb; v_conceptos jsonb := '[]'::jsonb; v_vistos uuid[] := '{}'; v_item uuid;
  v_deuda_antes bigint; v_favor_antes bigint; v_cajero text; v_clinica text; v_dir text; v_tel text; a jsonb; v_rec_num bigint;
begin
  if p_key is null or char_length(btrim(p_key)) not between 8 and 80 then raise exception 'falta la llave del envío' using errcode = '23514', hint = 'llave_requerida'; end if;
  select * into pac from pascaldent.patients where id = p_patient and clinic_id = v_clinic;
  if not found then raise exception 'el paciente no existe' using errcode = '23503'; end if;
  perform pascaldent._cobro_lock(p_patient);
  -- Idempotencia: el mismo envío devuelve el mismo recibo.
  select * into prev from pascaldent.payments where clinic_id = v_clinic and idempotency_key = p_key;
  if found then
    if prev.patient_id <> p_patient or prev.created_by is distinct from auth.uid() then raise exception 'esa llave ya se usó en otro cobro' using errcode = '23505', hint = 'llave_repetida'; end if;
    select r2.numero into v_rec_num from pascaldent.receipts r2 where r2.payment_id = prev.id;
    return jsonb_build_object('payment_id', prev.id, 'receipt_id', (select id from pascaldent.receipts where payment_id = prev.id), 'numero', v_rec_num, 'a_favor', prev.a_favor, 'repetido', true);
  end if;
  select * into s from pascaldent.cash_sessions where clinic_id = v_clinic and user_id = auth.uid() and estado = 'abierta' for update;
  if not found then raise exception 'abre tu caja para recibir abonos' using errcode = '23514', hint = 'sin_caja_abierta'; end if;
  if p_plan is not null and not exists (select 1 from pascaldent.treatment_plans where id = p_plan and clinic_id = v_clinic and patient_id = p_patient) then
    raise exception 'el presupuesto no es de este paciente' using errcode = '23514', hint = 'item_invalido';
  end if;
  if char_length(coalesce(p_nota, '')) > 500 then raise exception 'la nota admite hasta 500 caracteres' using errcode = '23514'; end if;

  -- Medios de pago: la suma de medios es el total del abono.
  if jsonb_typeof(p_medios) is distinct from 'array' or jsonb_array_length(p_medios) not between 1 and 8 then
    raise exception 'indica el medio de pago y el valor' using errcode = '23514', hint = 'sin_medios';
  end if;
  if jsonb_array_length(p_medios) > 1 and not v_flex then
    raise exception 'pagar con varios medios exige cobros flexibles, que tu plan o tu usuario no tienen' using errcode = '42501', hint = 'sin_flexibles';
  end if;
  for x in select * from jsonb_array_elements(p_medios) loop
    select * into m from pascaldent.payment_methods where code = x ->> 'medio' and activo;
    if not found then raise exception 'ese medio de pago no existe' using errcode = '23514', hint = 'medio_invalido'; end if;
    v_monto := (x ->> 'monto')::bigint;
    if v_monto is null or v_monto < 1 or v_monto > 100000000000 then raise exception 'el valor de cada medio debe ser un entero en pesos mayor que cero' using errcode = '23514', hint = 'monto_invalido'; end if;
    v_ref := nullif(btrim(x ->> 'referencia'), '');
    if char_length(coalesce(v_ref, '')) > 60 then raise exception 'la referencia admite hasta 60 caracteres' using errcode = '23514', hint = 'referencia_larga'; end if;
    if m.requiere_referencia and v_ref is null then raise exception 'el medio % exige una referencia', m.nombre using errcode = '23514', hint = 'referencia_requerida'; end if;
    v_total := v_total + v_monto;
    v_lineas := v_lineas || jsonb_build_object('medio', m.code, 'nombre', m.nombre, 'monto', v_monto, 'referencia', v_ref);
  end loop;
  if v_total > 100000000000 then raise exception 'el valor es demasiado alto' using errcode = '23514', hint = 'monto_invalido'; end if;

  v_deuda_antes := pascaldent._cobro_deuda(p_patient);
  v_favor_antes := pascaldent._cobro_favor(p_patient);

  -- Reparto a los ítems.
  v_resto := v_total;
  if p_reparto is null then
    for r in select * from pascaldent._cobro_items(p_patient) where saldo > 0
             order by coalesce(plan_id = p_plan, false) desc, plan_aceptado_en, plan_numero, plan_version, orden loop
      exit when v_resto = 0;
      v_take := least(v_resto, r.saldo);
      v_asigs := v_asigs || jsonb_build_object('item_id', r.item_id, 'plan_id', r.plan_id, 'monto', v_take, 'descripcion', r.descripcion, 'plan_numero', r.plan_numero, 'plan_version', r.plan_version, 'saldo_despues', r.saldo - v_take);
      v_resto := v_resto - v_take;
    end loop;
  else
    if not v_flex then raise exception 'repartir a mano o dejar un anticipo exige cobros flexibles, que tu plan o tu usuario no tienen' using errcode = '42501', hint = 'sin_flexibles'; end if;
    if jsonb_typeof(p_reparto) is distinct from 'array' or jsonb_array_length(p_reparto) > 200 then raise exception 'el reparto no es válido' using errcode = '23514', hint = 'reparto_invalido'; end if;
    for x in select * from jsonb_array_elements(p_reparto) loop
      v_item := (x ->> 'item_id')::uuid;
      v_monto := (x ->> 'monto')::bigint;
      if v_item is null or v_monto is null or v_monto < 1 then raise exception 'cada reparto lleva un ítem y un valor entero mayor que cero' using errcode = '23514', hint = 'reparto_invalido'; end if;
      if v_item = any (v_vistos) then raise exception 'un ítem aparece dos veces en el reparto' using errcode = '23514', hint = 'reparto_invalido'; end if;
      v_vistos := v_vistos || v_item;
      select * into r from pascaldent._cobro_items(p_patient) where item_id = v_item;
      if not found then raise exception 'ese ítem no se puede cobrar: está anulado o su presupuesto no está aceptado' using errcode = '23514', hint = 'item_no_cobrable'; end if;
      if v_monto > r.saldo then raise exception 'el valor supera el saldo del ítem «%» (debe %)', r.descripcion, r.saldo using errcode = '23514', hint = 'excede_saldo'; end if;
      v_asigs := v_asigs || jsonb_build_object('item_id', r.item_id, 'plan_id', r.plan_id, 'monto', v_monto, 'descripcion', r.descripcion, 'plan_numero', r.plan_numero, 'plan_version', r.plan_version, 'saldo_despues', r.saldo - v_monto);
      v_resto := v_resto - v_monto;
      if v_resto < 0 then raise exception 'el reparto supera el valor del abono' using errcode = '23514', hint = 'reparto_excede'; end if;
    end loop;
  end if;
  v_fav := v_resto;
  v_asig := v_total - v_fav;

  -- Pago, medios, reparto, saldo a favor y movimientos de caja.
  select full_name into v_cajero from pascaldent.profiles where user_id = auth.uid();
  -- clock_timestamp(): el orden de los pagos (y con él, de qué saldo a favor se consume primero) no depende de la hora de inicio de la transacción.
  insert into pascaldent.payments (id, clinic_id, patient_id, session_id, total, asignado, a_favor, nota, idempotency_key, created_by, created_by_nombre, created_at)
  values (v_id, v_clinic, p_patient, s.id, v_total, v_asig, v_fav, nullif(btrim(p_nota), ''), p_key, auth.uid(), v_cajero, clock_timestamp());
  for x in select * from jsonb_array_elements(v_lineas) loop
    insert into pascaldent.payment_lines (clinic_id, payment_id, medio, monto, referencia) values (v_clinic, v_id, x ->> 'medio', (x ->> 'monto')::bigint, x ->> 'referencia');
    insert into pascaldent.cash_movements (clinic_id, session_id, caja_user, tipo, origen, medio, monto, referencia, payment_id, user_id)
    values (v_clinic, s.id, s.user_id, 'ingreso', 'pago', x ->> 'medio', (x ->> 'monto')::bigint, x ->> 'referencia', v_id, auth.uid());
  end loop;
  for a in select * from jsonb_array_elements(v_asigs) loop
    insert into pascaldent.payment_allocations (clinic_id, patient_id, payment_id, item_id, plan_id, monto, origen, created_by)
    values (v_clinic, p_patient, v_id, (a ->> 'item_id')::uuid, (a ->> 'plan_id')::uuid, (a ->> 'monto')::bigint, 'pago', auth.uid());
    v_conceptos := v_conceptos || jsonb_build_object('descripcion', a ->> 'descripcion', 'plan_numero', (a ->> 'plan_numero')::bigint, 'plan_version', (a ->> 'plan_version')::int,
      'monto', (a ->> 'monto')::bigint, 'saldo_despues', (a ->> 'saldo_despues')::bigint);
  end loop;
  if v_fav > 0 then
    insert into pascaldent.credit_ledger (clinic_id, patient_id, payment_id, tipo, monto, motivo, user_id)
    values (v_clinic, p_patient, v_id, 'generado', v_fav, case when v_asig = 0 then 'Anticipo' else 'Excedente del abono' end, auth.uid());
  end if;

  -- Recibo con consecutivo por clínica (la fila del contador se bloquea hasta el commit: sin saltos ni duplicados).
  insert into pascaldent.receipt_counters (clinic_id, ultimo) values (v_clinic, 1)
  on conflict (clinic_id) do update set ultimo = pascaldent.receipt_counters.ultimo + 1 returning ultimo into v_num;
  select name into v_clinica from pascaldent.clinics where id = v_clinic;
  select address, phone into v_dir, v_tel from pascaldent.branches where clinic_id = v_clinic order by created_at limit 1;
  insert into pascaldent.receipts (id, clinic_id, payment_id, patient_id, numero, datos, created_by)
  values (v_rec, v_clinic, v_id, p_patient, v_num, jsonb_build_object(
    'clinica', v_clinica, 'direccion', v_dir, 'telefono', v_tel,
    'paciente', pac.nombres || ' ' || pac.apellidos, 'documento', pac.tipo_documento || ' ' || pac.numero_documento,
    'cajero', v_cajero, 'fecha', now(), 'medios', v_lineas, 'conceptos', v_conceptos, 'total', v_total, 'asignado', v_asig, 'a_favor', v_fav,
    'deuda_antes', v_deuda_antes, 'deuda_despues', pascaldent._cobro_deuda(p_patient),
    'favor_antes', v_favor_antes, 'favor_despues', pascaldent._cobro_favor(p_patient), 'nota', nullif(btrim(p_nota), '')), auth.uid());
  perform pascaldent.presup_audit(v_clinic, 'cobro.pago', 'payments', v_id::text, null,
    jsonb_build_object('patient_id', p_patient, 'recibo', v_num, 'total', v_total, 'asignado', v_asig, 'a_favor', v_fav, 'medios', (select jsonb_agg(l ->> 'medio') from jsonb_array_elements(v_lineas) l)));
  return jsonb_build_object('payment_id', v_id, 'receipt_id', v_rec, 'numero', v_num, 'a_favor', v_fav, 'repetido', false);
end $$;

-- ───────── Saldo a favor: aplicar a ítems y devolver ─────────
-- Aplica saldo a favor a ítems. p_reparto null = automático (presupuesto más antiguo con saldo); p_monto null = todo lo posible.
create function pascaldent.apply_credit(p_patient uuid, p_reparto jsonb default null, p_monto bigint default null) returns jsonb
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._cobro_actor('cobrar'); x jsonb; r record; f record; v_item uuid; v_monto bigint; v_favor bigint; v_resto bigint; v_take bigint;
  v_obj jsonb := '[]'::jsonb; v_vistos uuid[] := '{}'; v_total bigint := 0; v_alloc uuid; v_fuente_rest bigint; v_pend bigint; a jsonb;
begin
  if not pascaldent.feature_enabled(v_clinic, auth.uid(), 'cobros_flexibles') then
    raise exception 'aplicar saldo a favor exige cobros flexibles, que tu plan o tu usuario no tienen' using errcode = '42501', hint = 'sin_flexibles';
  end if;
  if not exists (select 1 from pascaldent.patients where id = p_patient and clinic_id = v_clinic) then raise exception 'el paciente no existe' using errcode = '23503'; end if;
  perform pascaldent._cobro_lock(p_patient);
  v_favor := pascaldent._cobro_favor(p_patient);
  if v_favor <= 0 then raise exception 'el paciente no tiene saldo a favor' using errcode = '23514', hint = 'sin_saldo_favor'; end if;
  if p_monto is not null and (p_monto < 1 or p_monto > 100000000000) then raise exception 'el valor debe ser un entero en pesos mayor que cero' using errcode = '23514', hint = 'monto_invalido'; end if;
  v_resto := least(coalesce(p_monto, v_favor), v_favor);
  if p_monto is not null and p_monto > v_favor then raise exception 'el saldo a favor es de % y pides aplicar %', v_favor, p_monto using errcode = '23514', hint = 'favor_insuficiente'; end if;

  if p_reparto is null then
    for r in select * from pascaldent._cobro_items(p_patient) where saldo > 0 order by plan_aceptado_en, plan_numero, plan_version, orden loop
      exit when v_resto = 0;
      v_take := least(v_resto, r.saldo);
      v_obj := v_obj || jsonb_build_object('item_id', r.item_id, 'plan_id', r.plan_id, 'monto', v_take);
      v_resto := v_resto - v_take; v_total := v_total + v_take;
    end loop;
  else
    if jsonb_typeof(p_reparto) is distinct from 'array' or jsonb_array_length(p_reparto) not between 1 and 200 then raise exception 'el reparto no es válido' using errcode = '23514', hint = 'reparto_invalido'; end if;
    for x in select * from jsonb_array_elements(p_reparto) loop
      v_item := (x ->> 'item_id')::uuid; v_monto := (x ->> 'monto')::bigint;
      if v_item is null or v_monto is null or v_monto < 1 then raise exception 'cada reparto lleva un ítem y un valor entero mayor que cero' using errcode = '23514', hint = 'reparto_invalido'; end if;
      if v_item = any (v_vistos) then raise exception 'un ítem aparece dos veces en el reparto' using errcode = '23514', hint = 'reparto_invalido'; end if;
      v_vistos := v_vistos || v_item;
      select * into r from pascaldent._cobro_items(p_patient) where item_id = v_item;
      if not found then raise exception 'ese ítem no se puede cobrar: está anulado o su presupuesto no está aceptado' using errcode = '23514', hint = 'item_no_cobrable'; end if;
      if v_monto > r.saldo then raise exception 'el valor supera el saldo del ítem «%» (debe %)', r.descripcion, r.saldo using errcode = '23514', hint = 'excede_saldo'; end if;
      v_total := v_total + v_monto;
      v_obj := v_obj || jsonb_build_object('item_id', r.item_id, 'plan_id', r.plan_id, 'monto', v_monto);
    end loop;
    if v_total > v_resto then raise exception 'el reparto supera el saldo a favor disponible (%)', v_resto using errcode = '23514', hint = 'favor_insuficiente'; end if;
  end if;
  if v_total = 0 then raise exception 'no hay deuda a la que aplicar el saldo a favor' using errcode = '23514', hint = 'sin_deuda'; end if;

  -- Cada reparto consume el saldo a favor del pago más antiguo primero; las asignaciones quedan ligadas a su pago de origen.
  for a in select * from jsonb_array_elements(v_obj) loop
    v_pend := (a ->> 'monto')::bigint;
    while v_pend > 0 loop
      select * into f from pascaldent._cobro_fuentes(p_patient) limit 1;
      if not found then raise exception 'el saldo a favor no alcanza' using errcode = '23514', hint = 'favor_insuficiente'; end if;
      v_take := least(v_pend, f.restante);
      v_alloc := gen_random_uuid();
      insert into pascaldent.payment_allocations (id, clinic_id, patient_id, payment_id, item_id, plan_id, monto, origen, created_by)
      values (v_alloc, v_clinic, p_patient, f.payment_id, (a ->> 'item_id')::uuid, (a ->> 'plan_id')::uuid, v_take, 'saldo_favor', auth.uid());
      insert into pascaldent.credit_ledger (clinic_id, patient_id, payment_id, tipo, monto, allocation_id, user_id)
      values (v_clinic, p_patient, f.payment_id, 'aplicado', -v_take, v_alloc, auth.uid());
      v_pend := v_pend - v_take;
    end loop;
  end loop;
  perform pascaldent.presup_audit(v_clinic, 'cobro.aplicar_saldo', 'credit_ledger', p_patient::text, null, jsonb_build_object('patient_id', p_patient, 'monto', v_total));
  return jsonb_build_object('aplicado', v_total, 'favor_despues', pascaldent._cobro_favor(p_patient), 'deuda_despues', pascaldent._cobro_deuda(p_patient));
end $$;

-- Devuelve saldo a favor al paciente: solo owner/admin; sale de la caja abierta de quien lo hace (egreso con motivo).
create function pascaldent.refund_credit(p_patient uuid, p_monto bigint, p_medio text, p_motivo text, p_key text, p_referencia text default null) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._cobro_actor('anular'); s pascaldent.cash_sessions; m pascaldent.payment_methods; f record; prev pascaldent.credit_refunds;
  v_id uuid := gen_random_uuid(); v_pend bigint; v_take bigint;
begin
  if p_key is null or char_length(btrim(p_key)) not between 8 and 80 then raise exception 'falta la llave del envío' using errcode = '23514', hint = 'llave_requerida'; end if;
  if p_monto is null or p_monto < 1 or p_monto > 100000000000 then raise exception 'el valor debe ser un entero en pesos mayor que cero' using errcode = '23514', hint = 'monto_invalido'; end if;
  if char_length(btrim(coalesce(p_motivo, ''))) < 5 then raise exception 'escribe el motivo (mínimo 5 letras)' using errcode = '23514', hint = 'motivo_requerido'; end if;
  if not exists (select 1 from pascaldent.patients where id = p_patient and clinic_id = v_clinic) then raise exception 'el paciente no existe' using errcode = '23503'; end if;
  perform pascaldent._cobro_lock(p_patient);
  select * into prev from pascaldent.credit_refunds where clinic_id = v_clinic and idempotency_key = p_key;
  if found then
    if prev.patient_id <> p_patient or prev.monto <> p_monto then raise exception 'esa llave ya se usó en otra devolución' using errcode = '23505', hint = 'llave_repetida'; end if;
    return prev.id;
  end if;
  select * into m from pascaldent.payment_methods where code = p_medio and activo;
  if not found then raise exception 'ese medio de pago no existe' using errcode = '23514', hint = 'medio_invalido'; end if;
  select * into s from pascaldent.cash_sessions where clinic_id = v_clinic and user_id = auth.uid() and estado = 'abierta' for update;
  if not found then raise exception 'abre tu caja para devolver dinero' using errcode = '23514', hint = 'sin_caja_abierta'; end if;
  if p_monto > pascaldent._cobro_favor(p_patient) then raise exception 'el saldo a favor del paciente es de % y pides devolver %', pascaldent._cobro_favor(p_patient), p_monto using errcode = '23514', hint = 'favor_insuficiente'; end if;
  if m.es_efectivo and pascaldent._cash_esperado(s.id) < p_monto then raise exception 'no hay tanto efectivo en la caja para devolver ese valor' using errcode = '23514', hint = 'efectivo_insuficiente'; end if;
  insert into pascaldent.credit_refunds (id, clinic_id, patient_id, session_id, monto, medio, referencia, motivo, idempotency_key, created_by)
  values (v_id, v_clinic, p_patient, s.id, p_monto, p_medio, nullif(btrim(p_referencia), ''), btrim(p_motivo), p_key, auth.uid());
  v_pend := p_monto;
  while v_pend > 0 loop
    select * into f from pascaldent._cobro_fuentes(p_patient) limit 1;
    if not found then raise exception 'el saldo a favor no alcanza' using errcode = '23514', hint = 'favor_insuficiente'; end if;
    v_take := least(v_pend, f.restante);
    insert into pascaldent.credit_ledger (clinic_id, patient_id, payment_id, tipo, monto, refund_id, motivo, user_id)
    values (v_clinic, p_patient, f.payment_id, 'devuelto', -v_take, v_id, btrim(p_motivo), auth.uid());
    v_pend := v_pend - v_take;
  end loop;
  insert into pascaldent.cash_movements (clinic_id, session_id, caja_user, tipo, origen, medio, monto, referencia, motivo, refund_id, user_id)
  values (v_clinic, s.id, s.user_id, 'egreso', 'devolucion', p_medio, p_monto, nullif(btrim(p_referencia), ''), btrim(p_motivo), v_id, auth.uid());
  perform pascaldent.presup_audit(v_clinic, 'cobro.devolver_saldo', 'credit_refunds', v_id::text, null,
    jsonb_build_object('patient_id', p_patient, 'monto', p_monto, 'medio', p_medio, 'motivo', btrim(p_motivo)));
  return v_id;
end $$;

-- ───────── Anular un pago (owner/admin, con motivo) ─────────
create function pascaldent.void_payment(p_payment uuid, p_motivo text) returns jsonb
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._cobro_actor('anular'); p pascaldent.payments; orig pascaldent.cash_sessions; s pascaldent.cash_sessions; l record;
  v_resto bigint; v_n int; v_motivo text := btrim(coalesce(p_motivo, '')); v_en_actual boolean;
begin
  if char_length(v_motivo) < 5 then raise exception 'escribe el motivo de la anulación (mínimo 5 letras)' using errcode = '23514', hint = 'motivo_requerido'; end if;
  select * into p from pascaldent.payments where id = p_payment and clinic_id = v_clinic;
  if not found then raise exception 'el pago no existe' using errcode = '23503'; end if;
  perform pascaldent._cobro_lock(p.patient_id);
  select * into p from pascaldent.payments where id = p_payment for update;
  if p.estado = 'anulado' then raise exception 'este pago ya está anulado' using errcode = '23514', hint = 'ya_anulado'; end if;
  -- El saldo a favor de este pago no puede haberse usado (aplicado a otros ítems o devuelto).
  if exists (select 1 from pascaldent.payment_allocations where payment_id = p.id and origen = 'saldo_favor' and estado = 'activa')
     or exists (select 1 from pascaldent.credit_ledger where payment_id = p.id and tipo = 'devuelto') then
    raise exception 'no se puede anular: el saldo a favor de este pago ya se usó (se aplicó a otros ítems o se devolvió al paciente)' using errcode = '23514', hint = 'credito_usado';
  end if;
  -- Caja donde queda el contra-movimiento: la del pago si sigue abierta; si no, la caja actual de quien anula (el cierre pasado no se toca).
  select * into orig from pascaldent.cash_sessions where id = p.session_id for update;
  if orig.estado = 'abierta' then s := orig; v_en_actual := false;
  else
    select * into s from pascaldent.cash_sessions where clinic_id = v_clinic and user_id = auth.uid() and estado = 'abierta' for update;
    if not found then raise exception 'la caja de este pago ya se cerró: abre tu caja para registrar la anulación en la caja actual' using errcode = '23514', hint = 'sin_caja_abierta'; end if;
    v_en_actual := true;
  end if;
  -- Revertir asignaciones (dinero que estaba en ítems) y el saldo a favor que quedaba de este pago.
  update pascaldent.payment_allocations set estado = 'revertida', cambiado_en = now() where payment_id = p.id and estado = 'activa';
  get diagnostics v_n = row_count;
  select coalesce(sum(monto), 0) into v_resto from pascaldent.credit_ledger where payment_id = p.id;
  if v_resto > 0 then
    insert into pascaldent.credit_ledger (clinic_id, patient_id, payment_id, tipo, monto, motivo, user_id)
    values (v_clinic, p.patient_id, p.id, 'anulado', -v_resto, v_motivo, auth.uid());
  end if;
  update pascaldent.payments set estado = 'anulado', anulado_por = auth.uid(), anulado_en = now(), anulado_motivo = v_motivo where id = p.id;
  update pascaldent.receipts set estado = 'anulado', anulado_en = now(), anulado_motivo = v_motivo where payment_id = p.id;
  for l in select medio, monto, referencia from pascaldent.payment_lines where payment_id = p.id loop
    insert into pascaldent.cash_movements (clinic_id, session_id, caja_user, tipo, origen, medio, monto, referencia, motivo, payment_id, user_id)
    values (v_clinic, s.id, s.user_id, 'egreso', 'anulacion', l.medio, l.monto, l.referencia, v_motivo, p.id, auth.uid());
  end loop;
  perform pascaldent.presup_audit(v_clinic, 'cobro.anular', 'payments', p.id::text, jsonb_build_object('estado', 'vigente', 'total', p.total),
    jsonb_build_object('estado', 'anulado', 'motivo', v_motivo, 'asignaciones_revertidas', v_n, 'saldo_favor_revertido', v_resto, 'en_caja_actual', v_en_actual));
  return jsonb_build_object('payment_id', p.id, 'en_caja_actual', v_en_actual);
end $$;

-- ───────── Integración con F3-1: anular un ítem o un presupuesto con pagos devuelve el dinero a saldo a favor ─────────
create function pascaldent._cobro_liberar(p_items uuid[], p_motivo text) returns bigint
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare a record; v_total bigint := 0;
begin
  for a in select * from pascaldent.payment_allocations where item_id = any (p_items) and estado = 'activa' order by created_at, id loop
    update pascaldent.payment_allocations set estado = 'liberada', cambiado_en = now() where id = a.id;
    insert into pascaldent.credit_ledger (clinic_id, patient_id, payment_id, tipo, monto, allocation_id, motivo, user_id)
    values (a.clinic_id, a.patient_id, a.payment_id, 'liberado', a.monto, a.id, p_motivo, auth.uid());
    v_total := v_total + a.monto;
  end loop;
  if v_total > 0 then
    perform pascaldent.presup_audit((select clinic_id from pascaldent.treatment_plan_items where id = p_items[1]), 'cobro.liberar_a_favor', 'payment_allocations',
      p_items[1]::text, null, jsonb_build_object('monto', v_total, 'motivo', p_motivo));
  end if;
  return v_total;
end $$;
revoke all on function pascaldent._cobro_liberar(uuid[], text) from public, anon, authenticated;

create function pascaldent.item_anulado_cobros() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  perform pascaldent._cobro_lock(new.patient_id);
  perform pascaldent._cobro_liberar(array[new.id], 'Ítem anulado: el dinero pasa a saldo a favor');
  return null;
end $$;
create trigger item_anulado_cobros after update of estado on pascaldent.treatment_plan_items for each row
  when (new.estado = 'anulado' and old.estado is distinct from 'anulado') execute function pascaldent.item_anulado_cobros();

create function pascaldent.plan_anulado_cobros() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  perform pascaldent._cobro_lock(new.patient_id);
  perform pascaldent._cobro_liberar(coalesce((select array_agg(id) from pascaldent.treatment_plan_items where plan_id = new.id), '{}'),
    'Presupuesto anulado: el dinero pasa a saldo a favor');
  update pascaldent.installment_plans set estado = 'anulado', anulado_motivo = 'Presupuesto anulado' where plan_id = new.id and estado = 'activo';
  return null;
end $$;
create trigger plan_anulado_cobros after update of estado on pascaldent.treatment_plans for each row
  when (new.estado = 'anulado' and old.estado is distinct from 'anulado') execute function pascaldent.plan_anulado_cobros();
revoke all on function pascaldent.item_anulado_cobros() from public, anon, authenticated;
revoke all on function pascaldent.plan_anulado_cobros() from public, anon, authenticated;

-- Las funciones de presupuestos que pueden anular algo toman primero el bloqueo del paciente (mismo orden que los cobros: sin interbloqueos).
create or replace function pascaldent.void_plan_item(p_item uuid, p_motivo text default null) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._presup_actor('escribir'); i pascaldent.treatment_plan_items;
begin
  select * into i from pascaldent.treatment_plan_items where id = p_item and clinic_id = v_clinic;
  if not found then raise exception 'el ítem no existe' using errcode = '23503'; end if;
  perform pascaldent._cobro_lock(i.patient_id);
  perform 1 from pascaldent.treatment_plans where id = i.plan_id for update;
  update pascaldent.treatment_plan_items set estado = 'anulado', estado_motivo = nullif(btrim(p_motivo), '') where id = p_item;
  perform pascaldent._plan_progress(i.plan_id);
end $$;

create or replace function pascaldent.set_plan_status(p_plan uuid, p_estado text, p_motivo text default null) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid; p pascaldent.treatment_plans; v_pat uuid;
begin
  if p_estado in ('aceptado', 'vencido') then raise exception 'usa la acción de aceptar (o el vencimiento automático)' using errcode = '23514', hint = 'transicion_invalida'; end if;
  v_clinic := pascaldent._presup_actor(case when p_estado in ('en_curso', 'terminado') then 'ejecutar' else 'escribir' end);
  select patient_id into v_pat from pascaldent.treatment_plans where id = p_plan and clinic_id = v_clinic;
  if found then perform pascaldent._cobro_lock(v_pat); end if;
  select * into p from pascaldent.treatment_plans where id = p_plan and clinic_id = v_clinic for update;
  if not found then raise exception 'el presupuesto no existe' using errcode = '23503'; end if;
  -- Anular un presupuesto con trabajo ya realizado solo lo hace el dueño o el administrador.
  if p_estado = 'anulado' and exists (select 1 from pascaldent.treatment_plan_items where plan_id = p_plan and estado = 'realizado') and not pascaldent.is_clinic_admin() then
    raise exception 'solo el dueño o el administrador anula un presupuesto con tratamientos realizados' using errcode = '42501', hint = 'solo_admin';
  end if;
  update pascaldent.treatment_plans set estado = p_estado, estado_motivo = nullif(btrim(p_motivo), '') where id = p_plan;
end $$;

-- Corrige un borde de F3-1: si se crea una versión nueva y luego el presupuesto anterior pasa a «en curso» (o «terminado»),
-- aceptar la versión nueva dejaba ambos activos y la deuda duplicada. Ahora se rechaza con un mensaje claro.
create or replace function pascaldent.accept_treatment_plan(p_plan uuid, p_datos jsonb) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._presup_actor('escribir'); p pascaldent.treatment_plans; prev pascaldent.treatment_plans; v_hash text; v_id uuid := gen_random_uuid(); v_firma boolean; v_pat uuid;
begin
  select patient_id into v_pat from pascaldent.treatment_plans where id = p_plan and clinic_id = v_clinic;
  if found then perform pascaldent._cobro_lock(v_pat); end if;
  select * into p from pascaldent.treatment_plans where id = p_plan and clinic_id = v_clinic for update;
  if not found then raise exception 'el presupuesto no existe' using errcode = '23503'; end if;
  if p.estado not in ('borrador', 'presentado') then raise exception 'un presupuesto % no se puede aceptar', p.estado using errcode = '23514', hint = 'transicion_invalida'; end if;
  if p.reemplaza_a is not null then
    select * into prev from pascaldent.treatment_plans where id = p.reemplaza_a and clinic_id = v_clinic for update;
    if found and (prev.estado in ('en_curso', 'terminado') or exists (select 1 from pascaldent.treatment_plan_items where plan_id = prev.id and estado = 'realizado')) then
      raise exception 'la versión anterior (%) ya está en curso: no se puede reemplazar sin duplicar la deuda. Anula esta versión y agrega ítems adicionales al presupuesto en curso', prev.version
        using errcode = '23514', hint = 'version_anterior_en_curso';
    end if;
  end if;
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
  -- La versión anterior queda reemplazada (anulada con motivo) cuando la nueva se acepta; lo que ya se había pagado pasa a saldo a favor.
  if p.reemplaza_a is not null then
    update pascaldent.treatment_plans set estado = 'anulado', estado_motivo = 'Reemplazado por la versión ' || p.version
    where id = p.reemplaza_a and clinic_id = v_clinic and estado in ('presentado', 'aceptado', 'rechazado', 'vencido');
  end if;
  return v_id;
end $$;

-- ───────── Cuotas ─────────
-- p_datos: {cuotas (2-60), primera (fecha), periodicidad (semanal|quincenal|mensual)} o {personalizado: [{fecha, valor}]}.
-- Se financia EXACTAMENTE el saldo pendiente del presupuesto. Residuo: saldo = cuotas × valor base + residuo; el residuo (menor que el
-- número de cuotas) se suma a la última cuota. En el modo personalizado la suma debe cuadrar al peso.
create function pascaldent.create_installments(p_plan uuid, p_datos jsonb) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._cobro_actor('cobrar'); p pascaldent.treatment_plans; v_saldo bigint; v_id uuid := gen_random_uuid(); v_n int; v_base bigint;
  v_per text; v_primera date; v_fecha date; v_suma bigint := 0; x jsonb; i int := 0; v_valor bigint; v_ant date;
begin
  if not pascaldent.feature_enabled(v_clinic, auth.uid(), 'cobros_flexibles') then
    raise exception 'las cuotas exigen cobros flexibles, que tu plan o tu usuario no tienen' using errcode = '42501', hint = 'sin_flexibles';
  end if;
  select * into p from pascaldent.treatment_plans where id = p_plan and clinic_id = v_clinic;
  if not found then raise exception 'el presupuesto no existe' using errcode = '23503'; end if;
  perform pascaldent._cobro_lock(p.patient_id);
  if p.estado not in ('aceptado', 'en_curso') then raise exception 'las cuotas se arman sobre un presupuesto aceptado o en curso' using errcode = '23514', hint = 'plan_no_aceptado'; end if;
  if exists (select 1 from pascaldent.installment_plans where plan_id = p_plan and estado = 'activo') then
    raise exception 'este presupuesto ya tiene un cronograma de cuotas: anúlalo para crear otro' using errcode = '23505', hint = 'cuotas_existentes';
  end if;
  select coalesce(sum(saldo), 0) into v_saldo from pascaldent._cobro_items(p.patient_id) where plan_id = p_plan;
  if v_saldo <= 0 then raise exception 'este presupuesto no tiene saldo pendiente' using errcode = '23514', hint = 'sin_deuda'; end if;
  if p_datos ? 'personalizado' then
    if jsonb_typeof(p_datos -> 'personalizado') is distinct from 'array' or jsonb_array_length(p_datos -> 'personalizado') not between 2 and 60 then
      raise exception 'indica entre 2 y 60 cuotas' using errcode = '23514', hint = 'cuotas_invalidas';
    end if;
    v_n := jsonb_array_length(p_datos -> 'personalizado'); v_per := 'personalizada';
    insert into pascaldent.installment_plans (id, clinic_id, patient_id, plan_id, monto_financiado, cuotas, periodicidad, created_by)
    values (v_id, v_clinic, p.patient_id, p_plan, v_saldo, v_n, v_per, auth.uid());
    for x in select * from jsonb_array_elements(p_datos -> 'personalizado') loop
      i := i + 1;
      v_fecha := (x ->> 'fecha')::date; v_valor := (x ->> 'valor')::bigint;
      if v_fecha is null or v_valor is null or v_valor < 1 then raise exception 'cada cuota lleva una fecha y un valor entero mayor que cero' using errcode = '23514', hint = 'cuotas_invalidas'; end if;
      if i = 1 and v_fecha < pascaldent.hoy_co() then raise exception 'la primera cuota no puede estar en el pasado' using errcode = '23514', hint = 'fecha_pasada'; end if;
      if v_ant is not null and v_fecha <= v_ant then raise exception 'las fechas de las cuotas deben ir en orden' using errcode = '23514', hint = 'cuotas_invalidas'; end if;
      v_ant := v_fecha; v_suma := v_suma + v_valor;
      insert into pascaldent.installments (clinic_id, installment_plan_id, numero, fecha_vencimiento, valor) values (v_clinic, v_id, i, v_fecha, v_valor);
    end loop;
    if v_suma <> v_saldo then raise exception 'las cuotas suman % y el saldo a financiar es %: deben cuadrar al peso', v_suma, v_saldo using errcode = '23514', hint = 'suma_no_cuadra'; end if;
  else
    v_n := (p_datos ->> 'cuotas')::int;
    v_per := coalesce(p_datos ->> 'periodicidad', 'mensual');
    v_primera := coalesce((p_datos ->> 'primera')::date, pascaldent.hoy_co());
    if v_n is null or v_n not between 2 and 60 then raise exception 'indica entre 2 y 60 cuotas' using errcode = '23514', hint = 'cuotas_invalidas'; end if;
    if v_per not in ('semanal', 'quincenal', 'mensual') then raise exception 'la periodicidad no es válida' using errcode = '23514', hint = 'cuotas_invalidas'; end if;
    if v_primera < pascaldent.hoy_co() then raise exception 'la primera cuota no puede estar en el pasado' using errcode = '23514', hint = 'fecha_pasada'; end if;
    if v_saldo < v_n then raise exception 'el saldo (%) no alcanza para % cuotas de al menos un peso', v_saldo, v_n using errcode = '23514', hint = 'cuotas_invalidas'; end if;
    v_base := v_saldo / v_n;
    insert into pascaldent.installment_plans (id, clinic_id, patient_id, plan_id, monto_financiado, cuotas, periodicidad, created_by)
    values (v_id, v_clinic, p.patient_id, p_plan, v_saldo, v_n, v_per, auth.uid());
    for i in 1 .. v_n loop
      v_fecha := case v_per when 'semanal' then v_primera + (i - 1) * 7 when 'quincenal' then v_primera + (i - 1) * 15
                 else (v_primera + (i - 1) * interval '1 month')::date end;
      insert into pascaldent.installments (clinic_id, installment_plan_id, numero, fecha_vencimiento, valor)
      values (v_clinic, v_id, i, v_fecha, case when i = v_n then v_saldo - v_base * (v_n - 1) else v_base end);
    end loop;
  end if;
  perform pascaldent.presup_audit(v_clinic, 'cobro.cuotas_crear', 'installment_plans', v_id::text, null,
    jsonb_build_object('plan_id', p_plan, 'monto', v_saldo, 'cuotas', v_n, 'periodicidad', v_per));
  return v_id;
end $$;

create function pascaldent.void_installments(p_inst uuid, p_motivo text) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._cobro_actor('cobrar'); ip pascaldent.installment_plans;
begin
  if char_length(btrim(coalesce(p_motivo, ''))) < 5 then raise exception 'escribe el motivo (mínimo 5 letras)' using errcode = '23514', hint = 'motivo_requerido'; end if;
  select * into ip from pascaldent.installment_plans where id = p_inst and clinic_id = v_clinic for update;
  if not found then raise exception 'el cronograma no existe' using errcode = '23503'; end if;
  if ip.estado <> 'activo' then raise exception 'este cronograma ya está anulado' using errcode = '23514', hint = 'ya_anulado'; end if;
  update pascaldent.installment_plans set estado = 'anulado', anulado_motivo = btrim(p_motivo) where id = p_inst;
  perform pascaldent.presup_audit(v_clinic, 'cobro.cuotas_anular', 'installment_plans', p_inst::text, null, jsonb_build_object('motivo', btrim(p_motivo)));
end $$;

-- Estado calculado de las cuotas (nunca se guarda): lo pagado al presupuesto desde que se armó el cronograma (o lo que el saldo bajó) cubre
-- las cuotas en orden. «vencida» = fecha pasada y sin cubrir; «parcial» = cubierta en parte; «pagada»; «pendiente».
create function pascaldent._cobro_cuotas(p_patient uuid default null) returns table (
  installment_plan_id uuid, plan_id uuid, patient_id uuid, numero smallint, fecha_vencimiento date, valor bigint, pagado bigint, estado text)
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  with base as (
    select ip.id as ipid, ip.plan_id, ip.patient_id, ip.monto_financiado,
           greatest(
             coalesce((select sum(a.monto) from pascaldent.payment_allocations a where a.plan_id = ip.plan_id and a.estado = 'activa' and a.created_at >= ip.created_at), 0),
             ip.monto_financiado - least(ip.monto_financiado, coalesce((select sum(c.saldo) from pascaldent._cobro_items(ip.patient_id) c where c.plan_id = ip.plan_id), 0))
           )::bigint as cubierto
    from pascaldent.installment_plans ip
    where ip.estado = 'activo' and ip.clinic_id = pascaldent.current_clinic_id() and (p_patient is null or ip.patient_id = p_patient)
  ), cs as (
    select b.ipid, b.plan_id, b.patient_id, b.cubierto, c.numero, c.fecha_vencimiento, c.valor,
           sum(c.valor) over (partition by b.ipid order by c.numero) - c.valor as antes
    from base b join pascaldent.installments c on c.installment_plan_id = b.ipid
  )
  select ipid, plan_id, patient_id, numero, fecha_vencimiento, valor,
         greatest(0, least(valor, cubierto - antes))::bigint,
         case when cubierto - antes >= valor then 'pagada'
              when fecha_vencimiento < pascaldent.hoy_co() then 'vencida'
              when cubierto - antes > 0 then 'parcial' else 'pendiente' end
  from cs
$$;
revoke all on function pascaldent._cobro_cuotas(uuid) from public, anon, authenticated;

-- ───────── Lecturas con regla de negocio (el cliente solo muestra) ─────────
-- Estado de cuenta de un paciente: total, pagado, debe, saldo a favor, detalle por presupuesto e ítem y cuotas.
create function pascaldent.patient_account(p_patient uuid) returns jsonb
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._cobro_actor('ver');
begin
  if not exists (select 1 from pascaldent.patients where id = p_patient and clinic_id = v_clinic) then raise exception 'el paciente no existe' using errcode = '23503'; end if;
  return jsonb_build_object(
    'total', (select coalesce(sum(total), 0) from pascaldent._cobro_items(p_patient)),
    'pagado', (select coalesce(sum(pagado), 0) from pascaldent._cobro_items(p_patient)),
    'debe', pascaldent._cobro_deuda(p_patient),
    'saldo_favor', pascaldent._cobro_favor(p_patient),
    'planes', coalesce((select jsonb_agg(pl order by pl ->> 'aceptado_en', (pl ->> 'numero')::bigint) from (
        select jsonb_build_object('plan_id', c.plan_id, 'numero', c.plan_numero, 'version', c.plan_version, 'estado', c.plan_estado, 'aceptado_en', c.plan_aceptado_en,
          'total', sum(c.total), 'pagado', sum(c.pagado), 'debe', sum(c.saldo),
          'items', jsonb_agg(jsonb_build_object('item_id', c.item_id, 'descripcion', c.descripcion, 'diente', c.diente, 'total', c.total, 'pagado', c.pagado, 'saldo', c.saldo) order by c.orden)) as pl
        from pascaldent._cobro_items(p_patient) c group by c.plan_id, c.plan_numero, c.plan_version, c.plan_estado, c.plan_aceptado_en) q), '[]'::jsonb),
    'pagos', coalesce((select jsonb_agg(jsonb_build_object('payment_id', p.id, 'receipt_id', r.id, 'numero', r.numero, 'fecha', p.created_at, 'total', p.total,
          'a_favor', p.a_favor, 'estado', p.estado, 'usuario', p.created_by_nombre,
          'medios', (select jsonb_agg(jsonb_build_object('medio', l.medio, 'monto', l.monto)) from pascaldent.payment_lines l where l.payment_id = p.id)) order by p.created_at desc)
        from (select * from pascaldent.payments where patient_id = p_patient and clinic_id = v_clinic order by created_at desc limit 100) p
        join pascaldent.receipts r on r.payment_id = p.id), '[]'::jsonb),
    'cuotas', coalesce((select jsonb_agg(jsonb_build_object('installment_plan_id', q.installment_plan_id, 'plan_id', q.plan_id, 'numero', q.numero,
          'fecha', q.fecha_vencimiento, 'valor', q.valor, 'pagado', q.pagado, 'estado', q.estado) order by q.plan_id, q.numero)
        from pascaldent._cobro_cuotas(p_patient) q), '[]'::jsonb));
end $$;

-- Cuentas por cobrar: pacientes con deuda o cuotas vencidas.
create function pascaldent.accounts_receivable() returns table (
  patient_id uuid, paciente text, documento text, telefono text, deuda bigint, pagado bigint, saldo_favor bigint, cuotas_vencidas int, valor_vencido bigint, proximo_vencimiento date, ultimo_pago timestamptz)
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._cobro_actor('ver');
begin
  return query
  with it as (
    select i.patient_id, sum(i.total - coalesce(a.pagado, 0))::bigint as deuda, sum(coalesce(a.pagado, 0))::bigint as pagado
    from pascaldent.treatment_plan_items i
    join pascaldent.treatment_plans p on p.id = i.plan_id
    left join lateral (select sum(x.monto) as pagado from pascaldent.payment_allocations x where x.item_id = i.id and x.estado = 'activa') a on true
    where i.clinic_id = v_clinic and i.estado <> 'anulado' and p.estado in ('aceptado', 'en_curso', 'terminado') group by i.patient_id
  ), cu as (
    select q.patient_id, count(*) filter (where q.estado = 'vencida')::int as vencidas, coalesce(sum(q.valor - q.pagado) filter (where q.estado = 'vencida'), 0)::bigint as valor_venc,
           min(q.fecha_vencimiento) filter (where q.estado in ('pendiente', 'parcial', 'vencida')) as prox
    from pascaldent._cobro_cuotas(null) q group by q.patient_id
  ), fv as (
    select l.patient_id, sum(l.monto)::bigint as favor from pascaldent.credit_ledger l where l.clinic_id = v_clinic group by l.patient_id
  ), up as (
    select p.patient_id, max(p.created_at) as ult from pascaldent.payments p where p.clinic_id = v_clinic and p.estado = 'vigente' group by p.patient_id
  )
  select pa.id, pa.nombres || ' ' || pa.apellidos, pa.tipo_documento || ' ' || pa.numero_documento, pa.telefono_movil, coalesce(it.deuda, 0), coalesce(it.pagado, 0),
         coalesce(fv.favor, 0), coalesce(cu.vencidas, 0), coalesce(cu.valor_venc, 0), cu.prox, up.ult
  from pascaldent.patients pa
  left join it on it.patient_id = pa.id left join cu on cu.patient_id = pa.id left join fv on fv.patient_id = pa.id left join up on up.patient_id = pa.id
  where pa.clinic_id = v_clinic and (coalesce(it.deuda, 0) > 0 or coalesce(cu.vencidas, 0) > 0)
  order by coalesce(cu.vencidas, 0) desc, coalesce(it.deuda, 0) desc, pa.apellidos, pa.nombres
  limit 2000;
end $$;

-- Reporte de recaudo por fechas (días de Colombia), medio y usuario. Una fila por movimiento de caja; el cliente suma y exporta.
create function pascaldent.collection_report(p_desde date, p_hasta date, p_medio text default null, p_usuario uuid default null) returns table (
  fecha timestamptz, tipo text, origen text, medio text, monto bigint, referencia text, recibo bigint, paciente text, usuario_id uuid, usuario text, motivo text)
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._cobro_actor('reporte');
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde then raise exception 'revisa las fechas del reporte' using errcode = '23514', hint = 'fechas_invalidas'; end if;
  if p_hasta - p_desde > 366 then raise exception 'el reporte admite hasta un año por vez' using errcode = '23514', hint = 'rango_largo'; end if;
  return query
  select m.created_at, m.tipo, m.origen, m.medio, m.monto, m.referencia, r.numero,
         case when r.id is not null then r.datos ->> 'paciente' end, m.user_id, pr.full_name, m.motivo
  from pascaldent.cash_movements m
  left join pascaldent.receipts r on r.payment_id = m.payment_id
  left join pascaldent.profiles pr on pr.user_id = m.user_id
  where m.clinic_id = v_clinic and (m.created_at at time zone 'America/Bogota')::date between p_desde and p_hasta
    and (p_medio is null or m.medio = p_medio) and (p_usuario is null or m.user_id = p_usuario)
  order by m.created_at, m.id
  limit 20000;
end $$;

do $$
declare f text;
begin
  foreach f in array array['open_cash_session(bigint)', 'add_cash_movement(text, bigint, text, text, text)', 'close_cash_session(uuid, bigint, text)', 'cash_session_summary(uuid)',
    'register_payment(uuid, jsonb, jsonb, text, text, uuid)', 'apply_credit(uuid, jsonb, bigint)', 'refund_credit(uuid, bigint, text, text, text, text)',
    'void_payment(uuid, text)', 'create_installments(uuid, jsonb)', 'void_installments(uuid, text)', 'patient_account(uuid)', 'accounts_receivable()',
    'collection_report(date, date, text, uuid)'] loop
    execute format('revoke all on function pascaldent.%s from public, anon', f);
    execute format('grant execute on function pascaldent.%s to authenticated', f);
  end loop;
end $$;

commit;
