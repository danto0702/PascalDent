-- PascalDent · migración 33: el dueño descarga toda la información de su clínica.
-- Solo el dueño, solo su clínica y siempre con un registro previo en la auditoría.
-- Las lecturas no dependen de qué funciones estén prendidas: lo que se guardó antes de apagar un módulo también es de la clínica.
-- Solo lee: funciona igual cuando la clínica está en solo consulta.
begin;

-- Qué tablas se entregan, con qué llave se recorren, qué columnas internas se quitan y cuántas filas van por página.
create function pascaldent._descarga_tablas() returns table (tabla text, llave text, quita text[], pagina int)
language sql immutable set search_path = pascaldent, pg_temp as $$
  values
    ('patients', 'id::text', array['busqueda', 'orden'], 1000), ('patient_agreements', 'patient_id::text', '{}'::text[], 1000),
    ('branches', 'id::text', '{}', 1000), ('chairs', 'id::text', '{}', 1000), ('professionals', 'id::text', '{}', 1000), ('profiles', 'user_id::text', array['is_platform_admin'], 1000), ('roles', 'id::text', '{}', 1000),
    ('visit_reasons', 'id::text', '{}', 1000), ('work_hours', 'id::text', '{}', 1000), ('schedule_blocks', 'id::text', '{}', 1000), ('clinic_agenda_settings', 'clinic_id::text', '{}', 1000),
    ('appointments', 'id::text', '{}', 1000), ('appointment_status_log', 'id::text', '{}', 1000),
    ('clinical_records', 'id::text', '{}', 1000), ('anamnesis_versions', 'id::text', '{}', 500), ('odontogram_entries', 'id::text', '{}', 1000), ('clinical_addenda', 'id::text', '{}', 1000),
    ('clinical_evolutions', 'id::text', '{}', 500), ('evolution_diagnoses', 'id::text', '{}', 1000), ('evolution_procedures', 'id::text', '{}', 1000),
    ('prescriptions', 'id::text', '{}', 1000), ('prescription_items', 'id::text', '{}', 1000), ('prescription_voids', 'id::text', '{}', 1000),
    ('consent_templates', 'id::text', '{}', 200), ('patient_consents', 'id::text', '{}', 200), ('consent_voids', 'id::text', '{}', 1000),
    ('services', 'id::text', '{}', 1000), ('agreements', 'id::text', '{}', 1000), ('agreement_prices', 'agreement_id::text || service_id::text', '{}', 1000),
    ('treatment_plans', 'id::text', '{}', 1000), ('treatment_plan_items', 'id::text', '{}', 1000), ('treatment_plan_events', 'id::text', '{}', 1000), ('treatment_plan_acceptances', 'id::text', '{}', 1000),
    ('installment_plans', 'id::text', '{}', 1000), ('installments', 'id::text', '{}', 1000),
    ('payments', 'id::text', array['idempotency_key'], 1000), ('payment_lines', 'id::text', '{}', 1000), ('payment_allocations', 'id::text', '{}', 1000), ('payment_verifications', 'id::text', '{}', 1000),
    ('receipts', 'id::text', '{}', 500), ('credit_ledger', 'id::text', '{}', 1000), ('credit_refunds', 'id::text', array['idempotency_key'], 1000),
    ('cash_sessions', 'id::text', '{}', 500), ('cash_movements', 'id::text', array['idempotency_key'], 1000), ('payment_accounts', 'id::text', '{}', 1000),
    ('rips_documents', 'id::text', '{}', 5), ('rips_document_patients', 'document_id::text || patient_id::text', '{}', 1000), ('rips_lines', 'id::text', '{}', 1000), ('clinic_rips_settings', 'clinic_id::text', '{}', 1000),
    ('clinic_letterhead', 'clinic_id::text', '{}', 1000)
$$;
revoke all on function pascaldent._descarga_tablas() from public, anon, authenticated;

create function pascaldent._es_dueno() returns boolean
language sql stable security definer set search_path = pascaldent, pg_temp as $$
  select coalesce((select r.code = 'owner' from pascaldent.profiles p join pascaldent.roles r on r.id = p.role_id
                   where p.user_id = auth.uid() and p.clinic_id = pascaldent.current_clinic_id()), false)
$$;
revoke all on function pascaldent._es_dueno() from public, anon, authenticated;

-- Abre la descarga: la deja en la auditoría y dice cuántas filas debe traer cada tabla (con eso se comprueba que no falte nada).
create function pascaldent.start_data_download() returns jsonb
language plpgsql volatile security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent.current_clinic_id(); v_filas jsonb := '{}'; v_n bigint; t record;
begin
  if v_clinic is null or not pascaldent._es_dueno() then
    raise exception 'solo el dueño descarga la información de la clínica' using errcode = '42501';
  end if;
  for t in select * from pascaldent._descarga_tablas() loop
    execute format('select count(*) from pascaldent.%I where clinic_id = $1', t.tabla) into v_n using v_clinic;
    v_filas := v_filas || jsonb_build_object(t.tabla, v_n);
  end loop;
  insert into pascaldent.audit_log (clinic_id, user_id, action, table_name, record_id, new_data)
  values (v_clinic, auth.uid(), 'datos.descarga', 'clinics', v_clinic::text, jsonb_build_object('pacientes', v_filas -> 'patients', 'evoluciones', v_filas -> 'clinical_evolutions', 'pagos', v_filas -> 'payments'));
  return jsonb_build_object(
    'clinica', (select name from pascaldent.clinics where id = v_clinic),
    'filas', v_filas,
    'condiciones', (select coalesce(jsonb_object_agg(code, nombre), '{}') from pascaldent.odontogram_conditions),
    'medios', (select coalesce(jsonb_object_agg(code, nombre), '{}') from pascaldent.payment_methods),
    'cups', (select coalesce(jsonb_object_agg(c.codigo, c.descripcion), '{}') from pascaldent.cups_catalog c
             where c.codigo in (select e.cups_codigo from pascaldent.odontogram_entries e where e.clinic_id = v_clinic)),
    'municipios', (select coalesce(jsonb_object_agg(m.codigo, m.nombre), '{}') from pascaldent.rips_ref_values m
             where m.table_code = 'Municipio' and m.codigo in (select p.municipio_codigo from pascaldent.patients p where p.clinic_id = v_clinic)));
end $$;
revoke all on function pascaldent.start_data_download() from public, anon;
grant execute on function pascaldent.start_data_download() to authenticated;

-- Una página de una tabla. Exige que la misma persona haya abierto la descarga en las últimas 6 horas: no se lee nada sin constancia.
create function pascaldent.data_download_page(p_tabla text, p_desde text default '') returns jsonb
language plpgsql stable security definer set search_path = pascaldent, pg_temp as $$
declare v_clinic uuid := pascaldent.current_clinic_id(); t record; v jsonb;
begin
  if v_clinic is null or not pascaldent._es_dueno() or not exists (
    select 1 from pascaldent.audit_log a where a.clinic_id = v_clinic and a.user_id = auth.uid() and a.action = 'datos.descarga' and a.created_at > now() - interval '6 hours') then
    raise exception 'solo el dueño descarga la información de la clínica' using errcode = '42501';
  end if;
  select * into t from pascaldent._descarga_tablas() d where d.tabla = p_tabla;
  if not found then raise exception 'tabla no disponible' using errcode = '22023'; end if;
  execute format(
    'select jsonb_build_object(''filas'', coalesce(jsonb_agg(x.f order by x.k), ''[]''), ''ultimo'', max(x.k), ''mas'', count(*) = $4)
     from (select (%s) collate "C" as k, to_jsonb(t) - $3 as f from pascaldent.%I t where t.clinic_id = $1 and (%s) collate "C" > $2 order by 1 limit $4) x', t.llave, t.tabla, t.llave)
    into v using v_clinic, coalesce(p_desde, ''), t.quita, t.pagina;
  return v;
end $$;
revoke all on function pascaldent.data_download_page(text, text) from public, anon;
grant execute on function pascaldent.data_download_page(text, text) to authenticated;

commit;
