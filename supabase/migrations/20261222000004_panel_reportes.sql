begin;

-- Panel de inicio y reportes (F4-1). Todo vive en el esquema pascaldent y solo LEE: no crea ni cambia dinero, citas ni presupuestos.
--
-- * home_summary(): el día de HOY (hora de Colombia) para quien consulta. Cada bloque va en el resultado SOLO si el rol y las features lo
--   permiten; si no, la clave NO existe (no se devuelve un cero que parezca un dato).
-- * report_production / report_services / report_appointments / report_plans: dueño y administrador con la feature «reportes»,
--   con rango de fechas obligatorio de hasta un año, por días de Colombia. Además cada uno exige el módulo del que sale su dato
--   (presupuestos o agenda): con el módulo apagado no se responde.
-- * RECAUDO NETO = abonos − anulaciones − devoluciones: los movimientos de caja con origen «pago», «anulacion» o «devolucion».
--   NO entran la base de la caja ni los movimientos manuales (ingresos y egresos anotados a mano).

-- Para sumar lo realizado en un rango de fechas sin recorrer todos los ítems de la clínica.
create index items_realizado_idx on pascaldent.treatment_plan_items (clinic_id, realizado_en) where estado = 'realizado';

-- ───────── Recaudo neto de un rango de días de Colombia (interna) ─────────
-- p_caja_de: limita a las cajas de ese usuario (quien no ve todas las cajas); nulo = toda la clínica.
create function pascaldent._recaudo_neto(p_clinic uuid, p_desde date, p_hasta date, p_caja_de uuid default null) returns bigint
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce(sum(case when m.tipo = 'ingreso' then m.monto else -m.monto end), 0)::bigint
  from pascaldent.cash_movements m
  where m.clinic_id = p_clinic and m.origen in ('pago', 'anulacion', 'devolucion')
    and m.created_at >= (p_desde::timestamp at time zone 'America/Bogota')
    and m.created_at < ((p_hasta + 1)::timestamp at time zone 'America/Bogota')
    and (p_caja_de is null or m.caja_user = p_caja_de)
$$;
revoke all on function pascaldent._recaudo_neto(uuid, date, date, uuid) from public, anon, authenticated;

-- ───────── Panel de inicio ─────────
create function pascaldent.home_summary() returns jsonb
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare
  v_clinic uuid := pascaldent.current_clinic_id();
  v_uid uuid := auth.uid();
  v_rol text := pascaldent.current_role_code();
  v_hoy date := pascaldent.hoy_co();
  v_ini timestamptz;
  v_man timestamptz;
  v_pas timestamptz;
  v_admin boolean := pascaldent.is_clinic_admin();
  f_agenda boolean; f_pacientes boolean; f_presup boolean; f_caja boolean; f_reportes boolean;
  v_solo_mias boolean;
  v_profs uuid[];
  v_bloque jsonb;
  v_mes_ini date; v_ant_ini date; v_ant_fin date;
  v_out jsonb;
begin
  if v_clinic is null or v_rol is null then raise exception 'sin clínica' using errcode = '42501', hint = 'sin_permiso'; end if;
  f_agenda := pascaldent.feature_enabled(v_clinic, v_uid, 'agenda');
  f_pacientes := pascaldent.feature_enabled(v_clinic, v_uid, 'pacientes');
  f_presup := pascaldent.feature_enabled(v_clinic, v_uid, 'presupuestos');
  f_caja := pascaldent.feature_enabled(v_clinic, v_uid, 'caja');
  f_reportes := pascaldent.feature_enabled(v_clinic, v_uid, 'reportes');
  v_ini := v_hoy::timestamp at time zone 'America/Bogota';
  v_man := (v_hoy + 1)::timestamp at time zone 'America/Bogota';
  v_pas := (v_hoy + 2)::timestamp at time zone 'America/Bogota';
  v_out := jsonb_build_object('fecha', v_hoy);

  -- Agenda. El rol «profesional» ve solo sus citas (professionals.profile_id = su cuenta).
  if f_agenda then
    v_solo_mias := v_rol = 'profesional';
    select coalesce(array_agg(p.id), '{}') into v_profs from pascaldent.professionals p where p.clinic_id = v_clinic and p.profile_id = v_uid;
    select jsonb_build_object(
      'solo_mias', v_solo_mias,
      'sin_profesional', v_solo_mias and cardinality(v_profs) = 0,
      'total', (select count(*) from pascaldent.appointments a
                where a.clinic_id = v_clinic and a.inicio >= v_ini and a.inicio < v_man and (not v_solo_mias or a.professional_id = any (v_profs))),
      'por_estado', coalesce((select jsonb_object_agg(x.estado, x.n) from (
                    select a.estado, count(*) as n from pascaldent.appointments a
                    where a.clinic_id = v_clinic and a.inicio >= v_ini and a.inicio < v_man and (not v_solo_mias or a.professional_id = any (v_profs))
                    group by a.estado) x), '{}'::jsonb),
      -- Próximas de hoy: las que no han terminado (o siguen en sala o en atención).
      'proximas', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'hora', to_char(q.inicio at time zone 'America/Bogota', 'HH24:MI'),
                      'paciente', q.paciente, 'profesional', q.profesional, 'motivo', q.motivo, 'estado', q.estado) order by q.inicio, q.id)
                    from (select a.id, a.inicio, btrim(pa.nombres || ' ' || pa.apellidos) as paciente, pr.nombre as profesional, vr.nombre as motivo, a.estado
                          from pascaldent.appointments a
                          join pascaldent.patients pa on pa.id = a.patient_id and pa.clinic_id = a.clinic_id
                          join pascaldent.professionals pr on pr.id = a.professional_id and pr.clinic_id = a.clinic_id
                          left join pascaldent.visit_reasons vr on vr.id = a.visit_reason_id and vr.clinic_id = a.clinic_id
                          where a.clinic_id = v_clinic and a.inicio >= v_ini and a.inicio < v_man and (not v_solo_mias or a.professional_id = any (v_profs))
                            and (a.estado in ('en_sala', 'en_atencion') or (a.estado in ('agendada', 'confirmada') and a.fin > now()))
                          order by a.inicio, a.id limit 8) q), '[]'::jsonb),
      'manana_sin_confirmar', (select count(*) from pascaldent.appointments a
                where a.clinic_id = v_clinic and a.inicio >= v_man and a.inicio < v_pas and a.estado = 'agendada' and (not v_solo_mias or a.professional_id = any (v_profs))))
    into v_bloque;
    v_out := v_out || jsonb_build_object('agenda', v_bloque);
  end if;

  -- Caja: quien cobra. Quien no ve todas las cajas (recepción) solo ve lo de la suya.
  if f_caja and pascaldent.can_collect() then
    v_bloque := jsonb_build_object(
      'solo_mi_caja', not pascaldent.can_see_all_cash(),
      'recaudo_hoy', pascaldent._recaudo_neto(v_clinic, v_hoy, v_hoy, case when pascaldent.can_see_all_cash() then null else v_uid end),
      'caja_abierta', exists (select 1 from pascaldent.cash_sessions s where s.clinic_id = v_clinic and s.user_id = v_uid and s.estado = 'abierta'));
    if pascaldent.can_verify_payments() then
      v_bloque := v_bloque || jsonb_build_object('por_verificar',
        (select jsonb_build_object('cantidad', count(*), 'total', coalesce(sum(pv.monto), 0)) from pascaldent.pending_verifications() pv));
    end if;
    v_out := v_out || jsonb_build_object('caja', v_bloque);
  end if;

  -- Cartera: dueño, administrador y caja. Misma definición que accounts_receivable() (sin su límite de 2.000 filas).
  if f_caja and v_rol in ('owner', 'admin', 'caja') then
    select jsonb_build_object('deuda_total', coalesce(sum(d.deuda), 0), 'pacientes_con_deuda', count(*) filter (where d.deuda > 0))
    into v_bloque
    from (select i.patient_id, sum(i.total - coalesce(a.pagado, 0))::bigint as deuda
          from pascaldent.treatment_plan_items i
          join pascaldent.treatment_plans p on p.id = i.plan_id
          left join lateral (select sum(x.monto) as pagado from pascaldent.payment_allocations x where x.item_id = i.id and x.estado = 'activa') a on true
          where i.clinic_id = v_clinic and i.estado <> 'anulado' and p.estado in ('aceptado', 'en_curso', 'terminado')
          group by i.patient_id) d;
    v_bloque := v_bloque || (select jsonb_build_object('cuotas_vencidas', count(*), 'valor_vencido', coalesce(sum(q.valor - q.pagado), 0))
                             from pascaldent._cobro_cuotas(null) q where q.estado = 'vencida');
    v_out := v_out || jsonb_build_object('cartera', v_bloque);
  end if;

  -- Presupuestos presentados que esperan respuesta (un presupuesto con varias versiones cuenta una vez).
  if f_presup and pascaldent.can_read_budgets() then
    select jsonb_build_object(
      'esperando_respuesta', count(distinct p.numero),
      'por_vencer', count(distinct p.numero) filter (where p.vigencia_hasta <= v_hoy + 7))
    into v_bloque
    from pascaldent.treatment_plans p
    where p.clinic_id = v_clinic and p.estado = 'presentado' and p.vigencia_hasta >= v_hoy;
    v_out := v_out || jsonb_build_object('presupuestos', v_bloque);
  end if;

  -- El mes: del día 1 hasta hoy contra el mismo tramo de días del mes anterior (recortado si ese mes es más corto).
  if v_admin and f_reportes then
    v_mes_ini := date_trunc('month', v_hoy)::date;
    v_ant_ini := (v_mes_ini - interval '1 month')::date;
    v_ant_fin := least(v_ant_ini + (v_hoy - v_mes_ini), v_mes_ini - 1);
    v_bloque := jsonb_build_object('desde', v_mes_ini, 'hasta', v_hoy, 'anterior_desde', v_ant_ini, 'anterior_hasta', v_ant_fin);
    if f_caja then
      v_bloque := v_bloque || jsonb_build_object(
        'recaudo', pascaldent._recaudo_neto(v_clinic, v_mes_ini, v_hoy),
        'recaudo_anterior', pascaldent._recaudo_neto(v_clinic, v_ant_ini, v_ant_fin));
    end if;
    if f_pacientes then
      v_bloque := v_bloque || jsonb_build_object('pacientes_nuevos',
        (select count(*) from pascaldent.patients pa where pa.clinic_id = v_clinic
          and pa.created_at >= (v_mes_ini::timestamp at time zone 'America/Bogota') and pa.created_at < v_man));
    end if;
    v_out := v_out || jsonb_build_object('mes', v_bloque);
  end if;

  -- Primeros pasos de una clínica nueva: qué ya existe (cada paso solo si quien consulta puede hacerlo).
  if v_admin or v_rol = 'recepcion' then
    v_bloque := '{}'::jsonb;
    if v_admin and f_agenda then
      v_bloque := v_bloque || jsonb_build_object('profesionales', exists (select 1 from pascaldent.professionals x where x.clinic_id = v_clinic and x.activo));
    end if;
    if v_admin and f_presup then
      v_bloque := v_bloque || jsonb_build_object('servicios', exists (select 1 from pascaldent.services x where x.clinic_id = v_clinic and x.activo));
    end if;
    if f_pacientes then
      v_bloque := v_bloque || jsonb_build_object('pacientes', exists (select 1 from pascaldent.patients x where x.clinic_id = v_clinic));
    end if;
    if f_agenda then
      v_bloque := v_bloque || jsonb_build_object('citas', exists (select 1 from pascaldent.appointments x where x.clinic_id = v_clinic));
    end if;
    v_out := v_out || jsonb_build_object('pasos', v_bloque);
  end if;

  return v_out;
end $$;

-- ───────── Reportes de gestión ─────────
create function pascaldent._reporte_actor(p_modulo text, p_desde date, p_hasta date) returns uuid
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare v uuid := pascaldent.current_clinic_id();
begin
  if v is null or not pascaldent.is_clinic_admin() or not pascaldent.feature_enabled(v, auth.uid(), 'reportes') then
    raise exception 'los reportes de gestión son del dueño y los administradores' using errcode = '42501', hint = 'sin_permiso';
  end if;
  if not pascaldent.feature_enabled(v, auth.uid(), p_modulo) then
    raise exception 'el módulo de este reporte está apagado' using errcode = '42501', hint = 'modulo_apagado';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then raise exception 'revisa las fechas del reporte' using errcode = '23514', hint = 'fechas_invalidas'; end if;
  if p_hasta - p_desde > 366 then raise exception 'el reporte admite hasta un año por vez' using errcode = '23514', hint = 'rango_largo'; end if;
  return v;
end $$;
revoke all on function pascaldent._reporte_actor(text, date, date) from public, anon, authenticated;

-- Ítems de presupuesto REALIZADOS en el rango (treatment_plan_items.realizado_en), con el precio neto acordado en el ítem.
-- QUIÉN LO HIZO: el ítem guarda qué CUENTA lo marcó realizado (realizado_por), no el profesional. Se usa el profesional enlazado a esa
-- cuenta; si quien marcó no es profesional (p. ej. un administrador), el profesional del presupuesto; si tampoco hay, «Sin profesional».
-- Un ítem anulado después de realizado no cuenta; si se anula el presupuesto completo, lo ya realizado sigue contando (se hizo).
create function pascaldent.report_production(p_desde date, p_hasta date) returns table (professional_id uuid, profesional text, items bigint, valor bigint)
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._reporte_actor('presupuestos', p_desde, p_hasta);
begin
  return query
  select pr.id, coalesce(pr.nombre, 'Sin profesional'), count(*)::bigint, coalesce(sum(i.total), 0)::bigint
  from pascaldent.treatment_plan_items i
  join pascaldent.treatment_plans p on p.id = i.plan_id and p.clinic_id = i.clinic_id
  left join pascaldent.professionals marca on marca.clinic_id = i.clinic_id and marca.profile_id = i.realizado_por
  left join pascaldent.professionals pr on pr.clinic_id = i.clinic_id and pr.id = coalesce(marca.id, p.professional_id)
  where i.clinic_id = v_clinic and i.estado = 'realizado'
    and i.realizado_en >= (p_desde::timestamp at time zone 'America/Bogota')
    and i.realizado_en < ((p_hasta + 1)::timestamp at time zone 'America/Bogota')
  group by pr.id, pr.nombre
  order by 4 desc, 2;
end $$;

-- Lo realizado por servicio y código CUPS (cantidad = suma de las cantidades de los ítems).
create function pascaldent.report_services(p_desde date, p_hasta date) returns table (service_id uuid, servicio text, cups text, cantidad bigint, valor bigint)
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._reporte_actor('presupuestos', p_desde, p_hasta);
begin
  return query
  select s.id, s.nombre, i.cups_codigo, sum(i.cantidad)::bigint, coalesce(sum(i.total), 0)::bigint
  from pascaldent.treatment_plan_items i
  join pascaldent.services s on s.id = i.service_id and s.clinic_id = i.clinic_id
  where i.clinic_id = v_clinic and i.estado = 'realizado'
    and i.realizado_en >= (p_desde::timestamp at time zone 'America/Bogota')
    and i.realizado_en < ((p_hasta + 1)::timestamp at time zone 'America/Bogota')
  group by s.id, s.nombre, i.cups_codigo
  order by 5 desc, 4 desc, 2;
end $$;

-- Citas por profesional, según la fecha de la cita.
--   total       = todas las citas del rango.
--   pct_inasistencia = no_asistio / base_inasistencia × 100, donde
--   base_inasistencia = citas YA PASADAS (inicio anterior a ahora) que no quedaron canceladas ni reprogramadas.
--                  (Una cita pasada que nadie actualizó sigue en la base.) Sin base, el porcentaje es nulo, no cero.
create function pascaldent.report_appointments(p_desde date, p_hasta date) returns table (
  professional_id uuid, profesional text, total bigint, atendidas bigint, canceladas bigint, no_asistio bigint, base_inasistencia bigint, pct_inasistencia numeric)
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._reporte_actor('agenda', p_desde, p_hasta);
begin
  return query
  with x as (
    select a.professional_id as pid, count(*) as tot,
           count(*) filter (where a.estado = 'atendida') as ate,
           count(*) filter (where a.estado = 'cancelada') as can,
           count(*) filter (where a.estado = 'no_asistio') as noa,
           count(*) filter (where a.inicio < now() and a.estado not in ('cancelada', 'reprogramada')) as base,
           count(*) filter (where a.inicio < now() and a.estado = 'no_asistio') as noa_pasadas
    from pascaldent.appointments a
    where a.clinic_id = v_clinic
      and a.inicio >= (p_desde::timestamp at time zone 'America/Bogota')
      and a.inicio < ((p_hasta + 1)::timestamp at time zone 'America/Bogota')
    group by a.professional_id
  )
  select pr.id, pr.nombre, x.tot::bigint, x.ate::bigint, x.can::bigint, x.noa::bigint, x.base::bigint,
         case when x.base > 0 then round(x.noa_pasadas * 100.0 / x.base, 1) end
  from x join pascaldent.professionals pr on pr.id = x.pid and pr.clinic_id = v_clinic
  order by x.tot desc, pr.nombre;
end $$;

-- Presupuestos CREADOS en el rango (fecha de su primera versión), cada uno contado una sola vez aunque tenga varias versiones,
-- con lo que ha pasado con ellos hasta hoy:
--   presentados     = alguna versión se presentó, aceptó o rechazó.
--   aceptados       = alguna versión aceptada y vigente (una aceptación anulada sin reemplazo no cuenta).
--   rechazados      = no aceptados y cuya versión más reciente quedó rechazada.
--   valor_aceptado  = total aceptado de la versión aceptada vigente más reciente.
--   tasa_aceptacion = aceptados / presentados × 100 (nula si no se presentó ninguno).
create function pascaldent.report_plans(p_desde date, p_hasta date) returns table (
  creados bigint, presentados bigint, aceptados bigint, rechazados bigint, valor_aceptado bigint, tasa_aceptacion numeric)
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent._reporte_actor('presupuestos', p_desde, p_hasta);
begin
  return query
  with cohorte as (
    select p.numero from pascaldent.treatment_plans p
    where p.clinic_id = v_clinic and p.version = 1
      and p.created_at >= (p_desde::timestamp at time zone 'America/Bogota')
      and p.created_at < ((p_hasta + 1)::timestamp at time zone 'America/Bogota')
  ), por_numero as (
    select c.numero,
           bool_or(p.presentado_en is not null or p.aceptado_en is not null or p.estado = 'rechazado') as presentado,
           (array_agg(p.total_aceptado order by p.version desc) filter (where p.aceptado_en is not null and p.estado <> 'anulado'))[1] as aceptado,
           (array_agg(p.estado order by p.version desc))[1] as ultimo
    from cohorte c join pascaldent.treatment_plans p on p.clinic_id = v_clinic and p.numero = c.numero
    group by c.numero
  )
  select count(*)::bigint,
         count(*) filter (where n.presentado)::bigint,
         count(n.aceptado)::bigint,
         count(*) filter (where n.aceptado is null and n.ultimo = 'rechazado')::bigint,
         coalesce(sum(n.aceptado), 0)::bigint,
         case when count(*) filter (where n.presentado) > 0 then round(count(n.aceptado) * 100.0 / count(*) filter (where n.presentado), 1) end
  from por_numero n;
end $$;

do $$
declare f text;
begin
  foreach f in array array['home_summary()', 'report_production(date, date)', 'report_services(date, date)', 'report_appointments(date, date)', 'report_plans(date, date)'] loop
    execute format('revoke all on function pascaldent.%s from public, anon', f);
    execute format('grant execute on function pascaldent.%s to authenticated', f);
  end loop;
end $$;

commit;
