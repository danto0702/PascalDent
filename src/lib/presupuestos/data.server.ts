import "server-only";
import { calcularAcceso, type AccesoHistoria } from "@/lib/historia/acceso";
import { getSessionState } from "@/lib/auth.server";
import type { Supabase } from "@/lib/pacientes/data.server";
import { calcularAccesoPresupuestos, type AccesoPresupuestos } from "./estados";
import type { AceptacionPlan, Convenio, ItemPlan, Plan, PlanCompleto, PlanConPaciente, PrecioConvenio, Servicio, TratamientoOdonto } from "./tipos";

export interface ContextoPresupuestos {
  supabase: Supabase;
  userId: string;
  clinicId: string;
  rol: string | null;
  acceso: AccesoPresupuestos;
  /** Acceso a la historia: solo quien puede leerla trae tratamientos «plan» del odontograma. */
  historia: AccesoHistoria;
}

/** Sesión + clínica + permisos de presupuestos (rol y features). La base de datos vuelve a exigirlos en cada consulta. */
export async function contextoPresupuestos(): Promise<ContextoPresupuestos | null> {
  const s = await getSessionState();
  const clinicId = s?.profile?.clinic_id;
  if (!s || !clinicId) return null;
  const [pre, con, his, odo] = await Promise.all(
    ["presupuestos", "convenios", "historia_clinica", "odontograma"].map(async (code) => {
      const { data } = await s.supabase.rpc("feature_enabled", { clinic: clinicId, user: s.user.id, code });
      return data === true;
    }),
  );
  const rol = s.profile?.roleCode ?? null;
  const atiende = rol === "admin" && (await s.supabase.rpc("atiende_pacientes")).data === true;
  return {
    supabase: s.supabase, userId: s.user.id, clinicId, rol,
    acceso: calcularAccesoPresupuestos(rol, { presupuestos: pre, convenios: con }),
    historia: calcularAcceso(rol, { historia_clinica: his, odontograma: odo }, atiende),
  };
}

export async function cargarServicios(ctx: ContextoPresupuestos, soloActivos = false): Promise<Servicio[]> {
  let q = ctx.supabase.from("services").select("id, nombre, cups_codigo, categoria, precio_base, duracion_min, activo").order("nombre").limit(5000);
  if (soloActivos) q = q.eq("activo", true);
  const { data } = await q;
  return ((data ?? []) as Servicio[]).map((s) => ({ ...s, precio_base: Number(s.precio_base) }));
}

export async function cargarConvenios(ctx: ContextoPresupuestos): Promise<{ convenios: Convenio[]; precios: PrecioConvenio[] }> {
  if (!ctx.acceso.convenios) return { convenios: [], precios: [] };
  const [c, p] = await Promise.all([
    ctx.supabase.from("agreements").select("id, nombre, entidad, nit, descuento_pct, vigencia_desde, vigencia_hasta, activo, tipo_pagador, cobertura_plan, modalidad_pago").order("nombre").limit(1000),
    ctx.supabase.from("agreement_prices").select("agreement_id, service_id, precio").limit(20000),
  ]);
  return {
    convenios: ((c.data ?? []) as Convenio[]).map((x) => ({ ...x, descuento_pct: Number(x.descuento_pct) })),
    precios: ((p.data ?? []) as PrecioConvenio[]).map((x) => ({ ...x, precio: Number(x.precio) })),
  };
}

function numerosPlan(p: Plan): Plan {
  return { ...p, numero: Number(p.numero), subtotal: Number(p.subtotal), descuento_total: Number(p.descuento_total), ahorro_convenio: Number(p.ahorro_convenio), total: Number(p.total),
    total_aceptado: p.total_aceptado === null ? null : Number(p.total_aceptado), convenio_descuento_pct: p.convenio_descuento_pct === null ? null : Number(p.convenio_descuento_pct) };
}
function numerosItem(i: ItemPlan): ItemPlan {
  return { ...i, precio_lista: Number(i.precio_lista), precio_unitario: Number(i.precio_unitario), bruto: Number(i.bruto), descuento_monto: Number(i.descuento_monto), total: Number(i.total),
    desc_valor: i.desc_valor === null ? null : Number(i.desc_valor) };
}

const COLUMNAS_PLAN = "id, patient_id, numero, version, reemplaza_a, professional_id, profesional_nombre, agreement_id, convenio_nombre, convenio_descuento_pct, estado, estado_motivo, vigencia_hasta, notas, subtotal, descuento_total, ahorro_convenio, total, total_aceptado, presentado_en, aceptado_en, created_at, updated_at";
const COLUMNAS_ITEM = "id, plan_id, orden, service_id, descripcion, cups_codigo, diente, superficie, cantidad, precio_lista, precio_unitario, desc_tipo, desc_valor, bruto, descuento_monto, total, estado, estado_motivo, realizado_en, adicional, origen_odontograma_id";
const COLUMNAS_ACEPTACION = "id, plan_id, con_firma, firmante_tipo, firmante_nombre, firmante_documento, firmante_parentesco, firma_metodo, pdf_path, pdf_sha256, contenido_hash, total_aceptado, aceptado_en";

/** Pasa a «vencido» los presentados cuya vigencia ya pasó (la regla vive en la base). */
export async function vencerPlanes(ctx: ContextoPresupuestos): Promise<void> {
  if (ctx.acceso.puedeLeer) await ctx.supabase.rpc("expire_treatment_plans");
}

export async function cargarPlanesPaciente(ctx: ContextoPresupuestos, patientId: string): Promise<PlanCompleto[]> {
  await vencerPlanes(ctx);
  const { data } = await ctx.supabase.from("treatment_plans").select(COLUMNAS_PLAN).eq("patient_id", patientId).order("numero", { ascending: false }).order("version", { ascending: false }).limit(300);
  const planes = ((data ?? []) as Plan[]).map(numerosPlan);
  if (!planes.length) return [];
  const ids = planes.map((p) => p.id);
  const [it, ac] = await Promise.all([
    ctx.supabase.from("treatment_plan_items").select(COLUMNAS_ITEM).in("plan_id", ids).order("orden").limit(10000),
    ctx.supabase.from("treatment_plan_acceptances").select(COLUMNAS_ACEPTACION).in("plan_id", ids),
  ]);
  const items = ((it.data ?? []) as ItemPlan[]).map(numerosItem);
  const aceptaciones = ((ac.data ?? []) as AceptacionPlan[]).map((a) => ({ ...a, total_aceptado: Number(a.total_aceptado) }));
  return planes.map((p) => ({ ...p, items: items.filter((i) => i.plan_id === p.id), aceptacion: aceptaciones.find((a) => a.plan_id === p.id) ?? null }));
}

export async function cargarPlan(ctx: ContextoPresupuestos, patientId: string, planId: string): Promise<PlanCompleto | null> {
  const { data } = await ctx.supabase.from("treatment_plans").select(COLUMNAS_PLAN).eq("id", planId).eq("patient_id", patientId).maybeSingle();
  if (!data) return null;
  const [it, ac] = await Promise.all([
    ctx.supabase.from("treatment_plan_items").select(COLUMNAS_ITEM).eq("plan_id", planId).order("orden"),
    ctx.supabase.from("treatment_plan_acceptances").select(COLUMNAS_ACEPTACION).eq("plan_id", planId).maybeSingle(),
  ]);
  return { ...numerosPlan(data as Plan), items: ((it.data ?? []) as ItemPlan[]).map(numerosItem), aceptacion: ac.data ? { ...(ac.data as AceptacionPlan), total_aceptado: Number((ac.data as AceptacionPlan).total_aceptado) } : null };
}

/** Lista para la página /presupuestos: con el nombre del paciente, filtrable por estado. */
export async function cargarPlanesClinica(ctx: ContextoPresupuestos, estado: string | null): Promise<PlanConPaciente[]> {
  await vencerPlanes(ctx);
  let q = ctx.supabase.from("treatment_plans").select(COLUMNAS_PLAN).order("created_at", { ascending: false }).limit(300);
  if (estado) q = q.eq("estado", estado);
  const { data } = await q;
  const planes = ((data ?? []) as Plan[]).map(numerosPlan);
  if (!planes.length) return [];
  const { data: pacs } = await ctx.supabase.from("patients").select("id, nombres, apellidos, tipo_documento, numero_documento").in("id", [...new Set(planes.map((p) => p.patient_id))]);
  const porId = new Map((pacs ?? []).map((p) => [p.id as string, p as { nombres: string; apellidos: string; tipo_documento: string; numero_documento: string }]));
  return planes.map((p) => {
    const x = porId.get(p.patient_id);
    return { ...p, paciente: x ? `${x.nombres} ${x.apellidos}` : "Paciente", documento: x ? `${x.tipo_documento} ${x.numero_documento}` : "" };
  });
}

export async function cargarConvenioPaciente(ctx: ContextoPresupuestos, patientId: string): Promise<{ agreement_id: string; numero_afiliado: string | null } | null> {
  if (!ctx.acceso.convenios) return null;
  const { data } = await ctx.supabase.from("patient_agreements").select("agreement_id, numero_afiliado").eq("patient_id", patientId).maybeSingle();
  return (data as { agreement_id: string; numero_afiliado: string | null } | null) ?? null;
}

export async function cargarProfesionales(ctx: ContextoPresupuestos): Promise<Array<{ id: string; nombre: string }>> {
  const { data } = await ctx.supabase.from("professionals").select("id, nombre").eq("activo", true).order("nombre");
  return (data ?? []) as Array<{ id: string; nombre: string }>;
}

/** Tratamientos en «plan» del odontograma. Solo para quien puede leer la historia; recepción y caja reciben una lista vacía. */
export async function cargarTratamientosOdontograma(ctx: ContextoPresupuestos, patientId: string): Promise<TratamientoOdonto[]> {
  if (!ctx.historia.puedeLeer || !ctx.historia.odontograma) return [];
  const { data } = await ctx.supabase.rpc("odontogram_state", { p_patient: patientId });
  return ((data ?? []) as Array<{ diente: number; superficie: string | null; entry_id: string; tipo: string; cups_codigo: string | null }>)
    .filter((e) => e.tipo === "plan")
    .map((e) => ({ entry_id: e.entry_id, diente: Number(e.diente), superficie: e.superficie, cups_codigo: e.cups_codigo }));
}

export interface EncabezadoClinicaPresupuesto { clinica: string; direccion: string | null; telefono: string | null }

export async function cargarEncabezadoClinica(ctx: ContextoPresupuestos): Promise<EncabezadoClinicaPresupuesto> {
  const [c, b] = await Promise.all([
    ctx.supabase.from("clinics").select("name").eq("id", ctx.clinicId).maybeSingle(),
    ctx.supabase.from("branches").select("address, phone").eq("clinic_id", ctx.clinicId).order("created_at").limit(1).maybeSingle(),
  ]);
  return { clinica: (c.data?.name as string | undefined) ?? "Clínica", direccion: (b.data?.address as string | null) ?? null, telefono: (b.data?.phone as string | null) ?? null };
}
