begin;

-- Cobro por QR y transferencia directa a la cuenta de la clínica (F3-3a).
--
-- El dinero llega directo a la cuenta de la clínica: PascalDent no lo toca ni lo procesa. Aquí solo se guardan los DATOS que la clínica
-- decide mostrar (QR, cuenta, llave), la copia del nombre de la cuenta en cada recibo y la confirmación de que el dinero llegó.
--
-- * payment_accounts: cuentas y QR por clínica. Las crean y editan solo owner y admin (feature «pago_qr»); quienes cobran leen las activas.
--   No se borra: se inactiva. TODO cambio queda en audit_log con el antes y el después (cambiar un número o un QR es un vector de fraude).
-- * Bucket privado pascaldent-cobros: carpeta por clínica, <clinica>/qr/ (solo owner/admin suben) y <clinica>/comprobantes/ (quienes cobran).
--   Sin UPDATE ni DELETE: lo subido no se reemplaza ni se borra.
-- * register_payment: MISMA FIRMA y mismas reglas. El jsonb de cada medio acepta claves opcionales nuevas (cuenta_id, comprobante_path,
--   verificado). El código anterior no las envía y sigue funcionando; sus pagos por transferencia, Nequi o Daviplata también quedan «por verificar».
-- * Verificación: los medios con requiere_verificacion (transferencia, QR, Bre-B, Nequi, Daviplata) quedan «por verificar» hasta que owner,
--   admin o caja confirmen que el dinero está en la cuenta. La confirmación es una fila de solo inserción (payment_verifications): quién y
--   cuándo, sin edición ni borrado. El recibo se emite igual. Si el dinero no llegó, se anula con void_payment (owner/admin); un pago anulado
--   sale de los pendientes.
-- * Referencia repetida: se AVISA (no se bloquea) si la misma referencia ya está en otro pago vigente de la clínica con el mismo medio.
-- Nada de esto cambia filas existentes de dinero: los pagos anteriores no se marcan por verificar (requiere_verificacion nace en falso).

-- ───────── Medios nuevos y marca de verificación ─────────
alter table pascaldent.payment_methods add column requiere_verificacion boolean not null default false;
insert into pascaldent.payment_methods (code, nombre, es_efectivo, requiere_referencia, orden) values
  ('qr', 'QR', false, false, 42),
  ('breb', 'Llave Bre-B', false, false, 44);
update pascaldent.payment_methods set requiere_verificacion = true where code in ('transferencia', 'qr', 'breb', 'nequi', 'daviplata');

-- ───────── Utilidades ─────────
-- Referencia normalizada para comparar: sin espacios, puntos ni guiones, en mayúsculas. Vacía = null.
create function pascaldent._ref_norm(t text) returns text
language sql immutable parallel safe set search_path = pg_catalog, pg_temp as $$
  select nullif(upper(regexp_replace(btrim(coalesce(t, '')), '[\s.\-]+', '', 'g')), '')
$$;
revoke all on function pascaldent._ref_norm(text) from public, anon, authenticated;

-- Confirman que el dinero llegó: owner, admin y caja (la recepción cobra pero no confirma).
create function pascaldent.can_verify_payments() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(pascaldent.current_role_code() in ('owner', 'admin', 'caja'), false)
$$;
revoke all on function pascaldent.can_verify_payments() from public, anon;
grant execute on function pascaldent.can_verify_payments() to authenticated;

-- Rol + features de las funciones de cuentas y verificación. Devuelve la clínica del usuario.
create function pascaldent._cuentas_actor(p_nivel text) returns uuid
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v uuid := pascaldent.current_clinic_id(); ok boolean;
begin
  if v is null then raise exception 'sin clínica' using errcode = '42501'; end if;
  ok := case p_nivel
    when 'cobrar' then pascaldent.can_collect() and pascaldent.feature_enabled(v, auth.uid(), 'caja')
    when 'verificar' then pascaldent.can_verify_payments() and pascaldent.feature_enabled(v, auth.uid(), 'caja')
    else false end;
  if not coalesce(ok, false) then
    raise exception 'no tienes permiso para esto en caja y cobros, o el módulo está apagado' using errcode = '42501', hint = 'sin_permiso';
  end if;
  return v;
end $$;
revoke all on function pascaldent._cuentas_actor(text) from public, anon, authenticated;

-- ───────── payment_accounts: cuentas y QR de cada clínica ─────────
create table pascaldent.payment_accounts (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  nombre text not null check (char_length(btrim(nombre)) between 2 and 60),
  tipo text not null check (tipo in ('qr', 'cuenta_bancaria', 'llave_breb', 'nequi', 'daviplata')),
  medio text not null references pascaldent.payment_methods(code),
  banco text check (char_length(banco) between 2 and 60),
  tipo_cuenta text check (tipo_cuenta in ('ahorros', 'corriente')),
  numero_cuenta text,
  titular text not null check (char_length(titular) between 2 and 100),
  documento_titular text check (documento_titular ~ '^[0-9A-Za-z.\-]{5,20}$'),
  llave text check (char_length(llave) between 3 and 100),
  qr_path text,
  instrucciones text check (char_length(instrucciones) <= 300),
  activa boolean not null default true,
  orden smallint not null default 100 check (orden between 0 and 999),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  constraint payment_accounts_llave unique (id, clinic_id),
  -- Coherencia por tipo: cada tipo exige lo suyo y su medio de pago; lo que no le corresponde va vacío.
  constraint payment_accounts_coherente check (
    (tipo = 'qr' and medio = 'qr' and qr_path is not null and numero_cuenta is null and llave is null and tipo_cuenta is null)
    or (tipo = 'cuenta_bancaria' and medio = 'transferencia' and banco is not null and tipo_cuenta is not null and coalesce(numero_cuenta ~ '^[0-9]{5,25}$', false) and llave is null)
    or (tipo = 'llave_breb' and medio = 'breb' and llave is not null and numero_cuenta is null and tipo_cuenta is null)
    or (tipo in ('nequi', 'daviplata') and medio = tipo and coalesce(numero_cuenta ~ '^3[0-9]{9}$', false) and llave is null and tipo_cuenta is null)
  ),
  constraint payment_accounts_qr_ruta check (qr_path is null or qr_path ~ '^[0-9a-f-]{36}/qr/[0-9a-f-]{36}\.(png|jpg|jpeg|webp)$')
);
create unique index payment_accounts_nombre_uidx on pascaldent.payment_accounts (clinic_id, pascaldent.f_normalizar(nombre));
create index payment_accounts_clinic_idx on pascaldent.payment_accounts (clinic_id, activa, orden);

create function pascaldent.payment_accounts_before_write() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  new.nombre := btrim(new.nombre);
  new.banco := nullif(btrim(new.banco), '');
  new.titular := nullif(btrim(new.titular), '');
  new.documento_titular := nullif(btrim(new.documento_titular), '');
  new.llave := nullif(btrim(new.llave), '');
  new.instrucciones := nullif(btrim(new.instrucciones), '');
  new.numero_cuenta := nullif(regexp_replace(coalesce(new.numero_cuenta, ''), '[\s.\-]', '', 'g'), '');
  -- El medio de pago sale del tipo: no puede quedar incoherente.
  new.medio := case new.tipo when 'qr' then 'qr' when 'cuenta_bancaria' then 'transferencia' when 'llave_breb' then 'breb'
                             when 'nequi' then 'nequi' when 'daviplata' then 'daviplata' else new.medio end;
  new.updated_at := now();
  new.updated_by := auth.uid();
  if new.qr_path is not null and split_part(new.qr_path, '/', 1) <> new.clinic_id::text then
    raise exception 'la imagen del QR no es de esta clínica' using errcode = '42501', hint = 'qr_invalido';
  end if;
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
  else
    if new.clinic_id <> old.clinic_id then raise exception 'la cuenta no puede cambiar de clínica' using errcode = '42501'; end if;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end $$;
create trigger payment_accounts_before_write before insert or update on pascaldent.payment_accounts
  for each row execute function pascaldent.payment_accounts_before_write();

-- Auditoría de TODO cambio, con el antes y el después completos (los datos de cobro son lo que un fraude cambiaría).
create function pascaldent.payment_accounts_audit() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare quitar text[] := array['updated_at', 'updated_by'];
begin
  if tg_op = 'INSERT' then
    perform pascaldent.presup_audit(new.clinic_id, 'cuenta_cobro.crear', 'payment_accounts', new.id::text, null, to_jsonb(new));
  elsif (to_jsonb(new) - quitar) is distinct from (to_jsonb(old) - quitar) then
    perform pascaldent.presup_audit(new.clinic_id,
      case when old.activa and not new.activa then 'cuenta_cobro.inactivar'
           when not old.activa and new.activa then 'cuenta_cobro.reactivar'
           when old.numero_cuenta is distinct from new.numero_cuenta or old.llave is distinct from new.llave
             or old.qr_path is distinct from new.qr_path or old.titular is distinct from new.titular
             or old.banco is distinct from new.banco or old.tipo is distinct from new.tipo then 'cuenta_cobro.datos_de_pago'
           else 'cuenta_cobro.editar' end,
      'payment_accounts', new.id::text, to_jsonb(old), to_jsonb(new));
  end if;
  return null;
end $$;
create trigger payment_accounts_audit after insert or update on pascaldent.payment_accounts
  for each row execute function pascaldent.payment_accounts_audit();
create function pascaldent.payment_accounts_no_borrar() returns trigger
language plpgsql set search_path = pascaldent, pg_temp as $$
begin
  raise exception 'las cuentas de cobro no se borran (% bloqueado); se inactivan', tg_op using errcode = '42501';
end $$;
create trigger payment_accounts_no_delete before delete on pascaldent.payment_accounts for each row execute function pascaldent.payment_accounts_no_borrar();
create trigger payment_accounts_no_truncate before truncate on pascaldent.payment_accounts for each statement execute function pascaldent.payment_accounts_no_borrar();
revoke all on function pascaldent.payment_accounts_before_write() from public, anon, authenticated;
revoke all on function pascaldent.payment_accounts_audit() from public, anon, authenticated;
revoke all on function pascaldent.payment_accounts_no_borrar() from public, anon, authenticated;

alter table pascaldent.payment_accounts enable row level security;
alter table pascaldent.payment_accounts force row level security;
revoke all on pascaldent.payment_accounts from anon, authenticated;
grant select, insert, update on pascaldent.payment_accounts to authenticated;
-- Owner/admin ven todas (también las inactivas, para reactivarlas); quienes cobran solo las activas.
create policy payment_accounts_select on pascaldent.payment_accounts for select to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'pago_qr'))
         and ((select pascaldent.is_clinic_admin())
              or (activa and (select pascaldent.can_collect()) and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'caja')))));
create policy payment_accounts_insert on pascaldent.payment_accounts for insert to authenticated
  with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())
              and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'pago_qr')));
create policy payment_accounts_update on pascaldent.payment_accounts for update to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin())
         and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'pago_qr')))
  with check (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.is_clinic_admin()));

-- ───────── Líneas de pago: cuenta usada, comprobante y marca de verificación (se escriben solo al insertar) ─────────
alter table pascaldent.payment_lines
  add column cuenta_id uuid,
  add column cuenta_nombre text check (char_length(cuenta_nombre) <= 60),
  add column comprobante_path text,
  add column requiere_verificacion boolean not null default false,
  add constraint payment_lines_llave unique (id, clinic_id),
  add constraint payment_lines_cuenta_fk foreign key (cuenta_id, clinic_id) references pascaldent.payment_accounts (id, clinic_id),
  add constraint payment_lines_comprobante_ruta check (comprobante_path is null or comprobante_path ~ '^[0-9a-f-]{36}/comprobantes/[0-9a-f-]{36}\.(png|jpg|jpeg|webp|pdf)$');
-- Un comprobante respalda un solo pago.
create unique index payment_lines_comprobante_uidx on pascaldent.payment_lines (clinic_id, comprobante_path) where comprobante_path is not null;
create index payment_lines_ref_idx on pascaldent.payment_lines (clinic_id, medio, pascaldent._ref_norm(referencia)) where referencia is not null;
create index payment_lines_pendientes_idx on pascaldent.payment_lines (clinic_id, payment_id) where requiere_verificacion;

-- ───────── payment_verifications: confirmación de que el dinero llegó (solo inserción) ─────────
create table pascaldent.payment_verifications (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references pascaldent.clinics(id),
  line_id uuid not null,
  payment_id uuid not null,
  verificado_por uuid not null,
  verificado_nombre text,
  verificado_en timestamptz not null default now(),
  momento text not null check (momento in ('al_cobrar', 'despues')),
  constraint pv_line_fk foreign key (line_id, clinic_id) references pascaldent.payment_lines (id, clinic_id),
  constraint pv_payment_fk foreign key (payment_id, clinic_id) references pascaldent.payments (id, clinic_id),
  constraint pv_una_por_linea unique (line_id)
);
create index pv_clinic_idx on pascaldent.payment_verifications (clinic_id, verificado_en desc);
create trigger payment_verifications_no_delete before delete on pascaldent.payment_verifications for each row execute function pascaldent.cobro_no_borrar();
create trigger payment_verifications_no_truncate before truncate on pascaldent.payment_verifications for each statement execute function pascaldent.cobro_no_borrar();
create trigger payment_verifications_inmutable before update on pascaldent.payment_verifications for each row execute function pascaldent.cobro_inmutable();
-- Solo se verifica una línea de un medio que lo requiere y de un pago vigente.
create function pascaldent.pv_before_insert() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  if not exists (select 1 from pascaldent.payment_lines l join pascaldent.payments p on p.id = l.payment_id
                 where l.id = new.line_id and l.payment_id = new.payment_id and l.requiere_verificacion and p.estado = 'vigente') then
    raise exception 'esa línea no se puede verificar: no lo requiere o el pago está anulado' using errcode = '23514', hint = 'no_verificable';
  end if;
  return new;
end $$;
create trigger pv_before_insert before insert on pascaldent.payment_verifications for each row execute function pascaldent.pv_before_insert();
revoke all on function pascaldent.pv_before_insert() from public, anon, authenticated;

alter table pascaldent.payment_verifications enable row level security;
alter table pascaldent.payment_verifications force row level security;
revoke all on pascaldent.payment_verifications from anon, authenticated;
grant select on pascaldent.payment_verifications to authenticated;
create policy payment_verifications_select on pascaldent.payment_verifications for select to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and (select pascaldent.can_view_account()) and (select pascaldent.cobro_feature_ver(clinic_id)));

-- ───────── register_payment: misma firma y mismas reglas, con claves opcionales por medio ─────────
-- Medio: {medio, monto, referencia?, cuenta_id?, comprobante_path?, verificado?}. cuenta_id debe ser una cuenta ACTIVA de la clínica que corresponda al medio;
-- comprobante_path, una ruta <clinica>/comprobantes/<uuid>.<ext> sin usar; verificado=true solo cuenta si quien cobra es owner, admin o caja.
create or replace function pascaldent.register_payment(p_patient uuid, p_medios jsonb, p_reparto jsonb default null, p_key text default null, p_nota text default null, p_plan uuid default null) returns jsonb
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent._cobro_actor('cobrar');
  v_flex boolean := pascaldent.feature_enabled(v_clinic, auth.uid(), 'cobros_flexibles');
  s pascaldent.cash_sessions; prev pascaldent.payments; x jsonb; m pascaldent.payment_methods; r record; pac pascaldent.patients;
  v_id uuid := gen_random_uuid(); v_rec uuid := gen_random_uuid(); v_num bigint;
  v_total bigint := 0; v_asig bigint := 0; v_fav bigint; v_monto bigint; v_ref text; v_take bigint; v_resto bigint;
  v_lineas jsonb := '[]'::jsonb; v_asigs jsonb := '[]'::jsonb; v_conceptos jsonb := '[]'::jsonb; v_vistos uuid[] := '{}'; v_item uuid;
  v_deuda_antes bigint; v_favor_antes bigint; v_cajero text; v_clinica text; v_dir text; v_tel text; a jsonb; v_rec_num bigint;
  -- F3-3a: cuenta usada, comprobante, verificación y referencias repetidas.
  cta pascaldent.payment_accounts; v_ctaid text; v_comp text; v_puede_verif boolean := pascaldent.can_verify_payments(); v_line uuid;
  v_dups jsonb := '[]'::jsonb; v_pend int := 0; d record;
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
    -- F3-3a: claves opcionales del medio. El código anterior no las envía y todo sigue igual.
    cta := null; v_comp := null;
    v_ctaid := nullif(btrim(x ->> 'cuenta_id'), '');
    if v_ctaid is not null then
      if v_ctaid !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'esa cuenta de cobro no existe' using errcode = '23514', hint = 'cuenta_invalida';
      end if;
      if not pascaldent.feature_enabled(v_clinic, auth.uid(), 'pago_qr') then
        raise exception 'cobrar con QR o cuenta de la clínica no está incluido en tu plan o tu usuario' using errcode = '42501', hint = 'sin_qr';
      end if;
      select * into cta from pascaldent.payment_accounts where id = v_ctaid::uuid and clinic_id = v_clinic;
      if not found then raise exception 'esa cuenta de cobro no existe' using errcode = '23514', hint = 'cuenta_invalida'; end if;
      if not cta.activa then raise exception 'esa cuenta de cobro está inactiva' using errcode = '23514', hint = 'cuenta_inactiva'; end if;
      if cta.medio <> m.code then raise exception 'esa cuenta de cobro no corresponde al medio de pago elegido' using errcode = '23514', hint = 'cuenta_medio'; end if;
    end if;
    v_comp := nullif(btrim(x ->> 'comprobante_path'), '');
    if v_comp is not null then
      if not m.requiere_verificacion or v_comp !~ ('^' || v_clinic::text || '/comprobantes/[0-9a-f-]{36}\.(png|jpg|jpeg|webp|pdf)$') then
        raise exception 'el comprobante no es válido para este medio de pago' using errcode = '23514', hint = 'comprobante_invalido';
      end if;
      if exists (select 1 from pascaldent.payment_lines where clinic_id = v_clinic and comprobante_path = v_comp) then
        raise exception 'ese comprobante ya respalda otro pago' using errcode = '23514', hint = 'comprobante_repetido';
      end if;
    end if;
    -- Aviso (no bloqueo) de referencia repetida: la misma referencia en otro pago vigente de la clínica con el mismo medio.
    if v_ref is not null and pascaldent._ref_norm(v_ref) is not null then
      for d in select r2.numero from pascaldent.payment_lines l2
               join pascaldent.payments p2 on p2.id = l2.payment_id and p2.clinic_id = l2.clinic_id
               join pascaldent.receipts r2 on r2.payment_id = p2.id
               where l2.clinic_id = v_clinic and l2.medio = m.code and p2.estado = 'vigente' and pascaldent._ref_norm(l2.referencia) = pascaldent._ref_norm(v_ref)
               order by r2.numero desc limit 3 loop
        v_dups := v_dups || jsonb_build_object('medio', m.code, 'referencia', v_ref, 'recibo', d.numero);
      end loop;
    end if;
    v_total := v_total + v_monto;
    v_lineas := v_lineas || jsonb_build_object('medio', m.code, 'nombre', m.nombre, 'monto', v_monto, 'referencia', v_ref,
      'cuenta', cta.nombre, 'cuenta_id', cta.id, 'comprobante_path', v_comp, 'verificar', m.requiere_verificacion,
      -- Se marca verificado al cobrar solo si lo pide quien puede confirmarlo (owner, admin o caja); si no, queda por verificar.
      'verificado', m.requiere_verificacion and v_puede_verif and coalesce((x ->> 'verificado') = 'true', false));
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
    insert into pascaldent.payment_lines (clinic_id, payment_id, medio, monto, referencia, cuenta_id, cuenta_nombre, comprobante_path, requiere_verificacion)
    values (v_clinic, v_id, x ->> 'medio', (x ->> 'monto')::bigint, x ->> 'referencia', (x ->> 'cuenta_id')::uuid, x ->> 'cuenta', x ->> 'comprobante_path', (x ->> 'verificar')::boolean)
    returning id into v_line;
    if (x ->> 'verificar')::boolean then
      if (x ->> 'verificado')::boolean then
        insert into pascaldent.payment_verifications (clinic_id, line_id, payment_id, verificado_por, verificado_nombre, momento)
        values (v_clinic, v_line, v_id, auth.uid(), v_cajero, 'al_cobrar');
      else
        v_pend := v_pend + 1;
      end if;
    end if;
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
    'cajero', v_cajero, 'fecha', now(),
    -- La copia del recibo lleva el NOMBRE de la cuenta, nunca su número, ni rutas de archivos privados.
    'medios', (select jsonb_agg(l - 'cuenta_id' - 'comprobante_path' - 'verificar' - 'verificado' order by n) from jsonb_array_elements(v_lineas) with ordinality t(l, n)), 'conceptos', v_conceptos, 'total', v_total, 'asignado', v_asig, 'a_favor', v_fav,
    'deuda_antes', v_deuda_antes, 'deuda_despues', pascaldent._cobro_deuda(p_patient),
    'favor_antes', v_favor_antes, 'favor_despues', pascaldent._cobro_favor(p_patient), 'nota', nullif(btrim(p_nota), '')), auth.uid());
  perform pascaldent.presup_audit(v_clinic, 'cobro.pago', 'payments', v_id::text, null,
    jsonb_build_object('patient_id', p_patient, 'recibo', v_num, 'total', v_total, 'asignado', v_asig, 'a_favor', v_fav, 'medios', (select jsonb_agg(l ->> 'medio') from jsonb_array_elements(v_lineas) l),
      'cuentas', (select jsonb_agg(l ->> 'cuenta_id') from jsonb_array_elements(v_lineas) l where l ->> 'cuenta_id' is not null),
      'por_verificar', v_pend, 'referencias_repetidas', v_dups));
  return jsonb_build_object('payment_id', v_id, 'receipt_id', v_rec, 'numero', v_num, 'a_favor', v_fav, 'repetido', false, 'por_verificar', v_pend, 'referencias_repetidas', v_dups);
end $$;

-- ───────── Funciones de verificación y de referencia repetida ─────────
-- ¿Esta referencia ya está en otro pago vigente de la clínica con el mismo medio? Solo avisa: nunca bloquea el cobro.
create function pascaldent.check_reference(p_medio text, p_referencia text) returns jsonb
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._cuentas_actor('cobrar'); v_norm text := pascaldent._ref_norm(p_referencia); v_n int; v_rec bigint; v_fecha timestamptz;
begin
  if v_norm is null or char_length(coalesce(p_medio, '')) not between 2 and 31 then return jsonb_build_object('repetida', false); end if;
  select count(*), max(r.numero), max(p.created_at) into v_n, v_rec, v_fecha
  from pascaldent.payment_lines l
  join pascaldent.payments p on p.id = l.payment_id and p.clinic_id = l.clinic_id
  join pascaldent.receipts r on r.payment_id = p.id
  where l.clinic_id = v_clinic and l.medio = p_medio and p.estado = 'vigente' and pascaldent._ref_norm(l.referencia) = v_norm;
  return jsonb_build_object('repetida', v_n > 0, 'veces', v_n, 'recibo', v_rec, 'fecha', v_fecha);
end $$;

-- Pagos por verificar: líneas de medios que lo requieren, de pagos vigentes y sin confirmar. Los anulados no aparecen.
create function pascaldent.pending_verifications() returns table (
  line_id uuid, payment_id uuid, receipt_id uuid, recibo bigint, fecha timestamptz, patient_id uuid, paciente text, medio text, medio_nombre text,
  monto bigint, referencia text, cuenta text, comprobante_path text, referencia_repetida boolean, cobrado_por text)
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._cuentas_actor('verificar');
begin
  return query
  select l.id, p.id, r.id, r.numero, p.created_at, p.patient_id, (r.datos ->> 'paciente')::text, l.medio, m.nombre, l.monto, l.referencia, l.cuenta_nombre, l.comprobante_path,
         (l.referencia is not null and exists (select 1 from pascaldent.payment_lines l2 join pascaldent.payments p2 on p2.id = l2.payment_id and p2.clinic_id = l2.clinic_id
            where l2.clinic_id = v_clinic and l2.medio = l.medio and l2.payment_id <> l.payment_id and p2.estado = 'vigente'
              and pascaldent._ref_norm(l2.referencia) = pascaldent._ref_norm(l.referencia))),
         p.created_by_nombre
  from pascaldent.payment_lines l
  join pascaldent.payments p on p.id = l.payment_id and p.clinic_id = l.clinic_id
  join pascaldent.receipts r on r.payment_id = p.id
  join pascaldent.payment_methods m on m.code = l.medio
  where l.clinic_id = v_clinic and l.requiere_verificacion and p.estado = 'vigente'
    and not exists (select 1 from pascaldent.payment_verifications v where v.line_id = l.id)
  order by p.created_at, l.id;
end $$;

-- Confirma que el dinero llegó a la cuenta. Una sola vía: no se deshace (si no llegó, se anula el pago con el flujo existente).
create function pascaldent.verify_payment_line(p_line uuid) returns jsonb
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._cuentas_actor('verificar'); l pascaldent.payment_lines; p pascaldent.payments; v_nombre text; v_id uuid;
begin
  select * into l from pascaldent.payment_lines where id = p_line and clinic_id = v_clinic;
  if not found then raise exception 'el pago no existe' using errcode = '23503'; end if;
  if not l.requiere_verificacion then raise exception 'este medio de pago no necesita verificación' using errcode = '23514', hint = 'no_verificable'; end if;
  select * into p from pascaldent.payments where id = l.payment_id;
  perform pascaldent._cobro_lock(p.patient_id);
  select * into p from pascaldent.payments where id = l.payment_id;
  if p.estado = 'anulado' then raise exception 'este pago está anulado' using errcode = '23514', hint = 'ya_anulado'; end if;
  if exists (select 1 from pascaldent.payment_verifications where line_id = l.id) then
    return jsonb_build_object('line_id', l.id, 'repetido', true);
  end if;
  select full_name into v_nombre from pascaldent.profiles where user_id = auth.uid();
  insert into pascaldent.payment_verifications (clinic_id, line_id, payment_id, verificado_por, verificado_nombre, momento)
  values (v_clinic, l.id, l.payment_id, auth.uid(), v_nombre, 'despues') returning id into v_id;
  perform pascaldent.presup_audit(v_clinic, 'cobro.verificar', 'payment_lines', l.id::text, jsonb_build_object('verificado', false),
    jsonb_build_object('verificado', true, 'payment_id', l.payment_id, 'medio', l.medio, 'monto', l.monto, 'cuenta', l.cuenta_nombre, 'referencia', l.referencia));
  return jsonb_build_object('line_id', l.id, 'verification_id', v_id, 'repetido', false);
end $$;

do $$
declare f text;
begin
  foreach f in array array['check_reference(text, text)', 'pending_verifications()', 'verify_payment_line(uuid)'] loop
    execute format('revoke all on function pascaldent.%s from public, anon', f);
    execute format('grant execute on function pascaldent.%s to authenticated', f);
  end loop;
end $$;
-- register_payment conserva sus permisos (create or replace no los toca); se reafirman por claridad.
revoke all on function pascaldent.register_payment(uuid, jsonb, jsonb, text, text, uuid) from public, anon;
grant execute on function pascaldent.register_payment(uuid, jsonb, jsonb, text, text, uuid) to authenticated;

revoke all on all tables in schema pascaldent from anon;

-- ───────── Bucket privado de cobros (QR y comprobantes) ─────────
-- Rutas: <clinic_id>/qr/<uuid>.png|jpg|jpeg|webp (suben owner/admin con «pago_qr»), <clinic_id>/comprobantes/<uuid>.png|jpg|jpeg|webp|pdf
-- (suben quienes cobran). Ven los archivos quienes cobran de esa clínica. Sin UPDATE ni DELETE. 3 MB. Si no existe storage (Postgres plano) no hace nada.
do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'storage no existe: se omite el bucket de cobros';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('pascaldent-cobros', 'pascaldent-cobros', false, 3145728, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'])
  on conflict (id) do update set public = false, file_size_limit = 3145728, allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];

  execute $p$create policy pascaldent_cobros_select on storage.objects for select to authenticated
    using (bucket_id = 'pascaldent-cobros'
           and (storage.foldername(name))[1] = (select pascaldent.current_clinic_id())::text
           and (select pascaldent.can_collect())
           and (select pascaldent.feature_enabled(pascaldent.current_clinic_id(), (select auth.uid()), 'caja')))$p$;
  execute $p$create policy pascaldent_cobros_insert_qr on storage.objects for insert to authenticated
    with check (bucket_id = 'pascaldent-cobros'
           and name ~ '^[0-9a-f-]{36}/qr/[0-9a-f-]{36}\.(png|jpg|jpeg|webp)$'
           and (storage.foldername(name))[1] = (select pascaldent.current_clinic_id())::text
           and (select pascaldent.is_clinic_admin())
           and (select pascaldent.feature_enabled(pascaldent.current_clinic_id(), (select auth.uid()), 'pago_qr')))$p$;
  execute $p$create policy pascaldent_cobros_insert_comprobante on storage.objects for insert to authenticated
    with check (bucket_id = 'pascaldent-cobros'
           and name ~ '^[0-9a-f-]{36}/comprobantes/[0-9a-f-]{36}\.(png|jpg|jpeg|webp|pdf)$'
           and (storage.foldername(name))[1] = (select pascaldent.current_clinic_id())::text
           and (select pascaldent.can_collect())
           and (select pascaldent.feature_enabled(pascaldent.current_clinic_id(), (select auth.uid()), 'caja'))
           and (select pascaldent.feature_enabled(pascaldent.current_clinic_id(), (select auth.uid()), 'pago_qr')))$p$;
end $$;

commit;
