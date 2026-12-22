"use server";

import { validarConvenio, validarPrecioConvenio } from "@/lib/presupuestos/convenios";
import { cargarConvenios, cargarServicios, contextoPresupuestos, type ContextoPresupuestos } from "@/lib/presupuestos/data.server";
import type { Convenio, PrecioConvenio, Resultado, Servicio } from "@/lib/presupuestos/tipos";
import { mensajeDeBasePresupuesto } from "@/lib/presupuestos/errores";
import { contextoRips } from "@/lib/rips/data.server";
import { mensajeRips, RIPS_APAGADO, validarRipsConvenio, type DatosRipsConvenio } from "@/lib/rips/datos";

const SIN_SESION = "Tu sesión terminó o tu cuenta no pertenece a una clínica. Vuelve a entrar.";
const SOLO_ADMIN = "Solo el dueño o un administrador de la clínica cambia los convenios.";
const UUID = /^[0-9a-f-]{36}$/i;

type Salida = Resultado<{ convenios: Convenio[]; precios: PrecioConvenio[] }>;

async function contextoAdmin(): Promise<{ ctx: ContextoPresupuestos } | { error: string }> {
  const ctx = await contextoPresupuestos();
  if (!ctx) return { error: SIN_SESION };
  if (!ctx.acceso.puedeCatalogo || !ctx.acceso.convenios) return { error: SOLO_ADMIN };
  return { ctx };
}

function mensaje(error: { code?: string; hint?: string }): string {
  if (error.code === "23505") return "Ya existe un convenio con ese nombre.";
  return mensajeRips(error) ?? mensajeDeBasePresupuesto(error);
}

export async function cargarCatalogoConvenios(): Promise<Resultado<{ convenios: Convenio[]; precios: PrecioConvenio[]; servicios: Servicio[] }>> {
  const c = await contextoAdmin();
  if ("error" in c) return { ok: false, error: c.error };
  const [conv, servicios] = await Promise.all([cargarConvenios(c.ctx), cargarServicios(c.ctx)]);
  return { ok: true, ...conv, servicios };
}

export async function guardarConvenio(id: string | null, entrada: { nombre: string; entidad: string; nit: string; descuento: string; vigencia_desde: string; vigencia_hasta: string; activo: boolean }, rips?: DatosRipsConvenio): Promise<Salida> {
  const c = await contextoAdmin();
  if ("error" in c) return { ok: false, error: c.error };
  const v = validarConvenio({ ...entrada });
  if (!v.ok) return { ok: false, error: v.error };
  if (id !== null && !UUID.test(id)) return { ok: false, error: "Convenio no válido." };
  let extra: DatosRipsConvenio = {};
  if (rips !== undefined) {
    if (!(await contextoRips())) return { ok: false, error: RIPS_APAGADO };
    const r = validarRipsConvenio(rips);
    if (!r.ok) return { ok: false, error: r.error };
    extra = r.datos;
  }
  const { error } = id === null
    ? await c.ctx.supabase.from("agreements").insert({ ...v.datos, ...extra, clinic_id: c.ctx.clinicId })
    : await c.ctx.supabase.from("agreements").update({ ...v.datos, ...extra }).eq("id", id);
  if (error) return { ok: false, error: mensaje(error as { code?: string; hint?: string }) };
  return { ok: true, ...(await cargarConvenios(c.ctx)) };
}

/** Precio específico de un servicio en un convenio: prima sobre el descuento general. */
export async function guardarPrecioConvenio(agreementId: string, serviceId: string, precio: string | number): Promise<Salida> {
  const c = await contextoAdmin();
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(agreementId) || !UUID.test(serviceId)) return { ok: false, error: "Convenio o servicio no válido." };
  const p = validarPrecioConvenio(precio);
  if (p === null) return { ok: false, error: "El precio debe ser un valor en pesos, sin decimales." };
  const { error } = await c.ctx.supabase.from("agreement_prices").upsert({ clinic_id: c.ctx.clinicId, agreement_id: agreementId, service_id: serviceId, precio: p }, { onConflict: "agreement_id,service_id" });
  if (error) return { ok: false, error: mensaje(error as { code?: string; hint?: string }) };
  return { ok: true, ...(await cargarConvenios(c.ctx)) };
}

export async function quitarPrecioConvenio(agreementId: string, serviceId: string): Promise<Salida> {
  const c = await contextoAdmin();
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(agreementId) || !UUID.test(serviceId)) return { ok: false, error: "Convenio o servicio no válido." };
  const { error } = await c.ctx.supabase.from("agreement_prices").delete().eq("agreement_id", agreementId).eq("service_id", serviceId);
  if (error) return { ok: false, error: mensaje(error as { code?: string; hint?: string }) };
  return { ok: true, ...(await cargarConvenios(c.ctx)) };
}
