"use server";

import type { OpcionCups, ResultadoHistoria } from "@/lib/historia/tipos";
import { contextoPresupuestos, cargarServicios, type ContextoPresupuestos } from "@/lib/presupuestos/data.server";
import { MAX_FILAS_SERVICIOS, validarServicio, type ServicioEntrada } from "@/lib/presupuestos/servicios";
import type { Resultado, Servicio } from "@/lib/presupuestos/tipos";
import { mensajeDeBasePresupuesto } from "@/lib/presupuestos/errores";

const SIN_SESION = "Tu sesión terminó o tu cuenta no pertenece a una clínica. Vuelve a entrar.";
const SOLO_ADMIN = "Solo el dueño o un administrador de la clínica cambia los servicios y los precios.";
const UUID = /^[0-9a-f-]{36}$/i;

type Salida = Resultado<{ servicios: Servicio[] }>;

async function contextoAdmin(): Promise<{ ctx: ContextoPresupuestos } | { error: string }> {
  const ctx = await contextoPresupuestos();
  if (!ctx) return { error: SIN_SESION };
  if (!ctx.acceso.puedeCatalogo) return { error: SOLO_ADMIN };
  return { ctx };
}

function mensaje(error: { code?: string; hint?: string }): string {
  if (error.code === "23505") return "Ya existe un servicio con ese nombre (sin importar tildes ni mayúsculas).";
  return mensajeDeBasePresupuesto(error);
}

export async function cargarCatalogoServicios(): Promise<Resultado<{ servicios: Servicio[]; cupsConDatos: boolean }>> {
  const c = await contextoAdmin();
  if ("error" in c) return { ok: false, error: c.error };
  const { count } = await c.ctx.supabase.from("cups_catalog").select("codigo", { count: "exact", head: true }).limit(1);
  return { ok: true, servicios: await cargarServicios(c.ctx), cupsConDatos: (count ?? 0) > 0 };
}

export async function guardarServicio(id: string | null, entrada: { nombre: string; cups_codigo: string | null; categoria: string | null; precio: string | number; duracion_min: string | number | null; activo: boolean }): Promise<Salida> {
  const c = await contextoAdmin();
  if ("error" in c) return { ok: false, error: c.error };
  const v = validarServicio({ ...entrada });
  if (!v.ok) return { ok: false, error: v.error };
  if (id !== null && !UUID.test(id)) return { ok: false, error: "Servicio no válido." };
  const fila = { nombre: v.datos.nombre, cups_codigo: v.datos.cups_codigo, categoria: v.datos.categoria, precio_base: v.datos.precio_base, duracion_min: v.datos.duracion_min, activo: v.datos.activo };
  const { error } = id === null
    ? await c.ctx.supabase.from("services").insert({ ...fila, clinic_id: c.ctx.clinicId })
    : await c.ctx.supabase.from("services").update(fila).eq("id", id);
  if (error) return { ok: false, error: mensaje(error as { code?: string; hint?: string }) };
  return { ok: true, servicios: await cargarServicios(c.ctx) };
}

/** Se inactiva, no se borra: los presupuestos ya hechos conservan su copia. */
export async function cambiarActivoServicio(id: string, activo: boolean): Promise<Salida> {
  const c = await contextoAdmin();
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(id)) return { ok: false, error: "Servicio no válido." };
  const { error } = await c.ctx.supabase.from("services").update({ activo }).eq("id", id);
  if (error) return { ok: false, error: mensaje(error as { code?: string; hint?: string }) };
  return { ok: true, servicios: await cargarServicios(c.ctx) };
}

export interface InformeImportacion { creados: number; actualizados: number; errores: Array<{ fila: number; mensaje: string }> }

/** Importa servicios ya leídos del archivo: se vuelven a validar aquí y la base los guarda por nombre (crea o actualiza). */
export async function importarServicios(filas: ServicioEntrada[]): Promise<Salida & { informe?: InformeImportacion }> {
  const c = await contextoAdmin();
  if ("error" in c) return { ok: false, error: c.error };
  if (!Array.isArray(filas) || !filas.length) return { ok: false, error: "No hay servicios para importar." };
  if (filas.length > MAX_FILAS_SERVICIOS) return { ok: false, error: `Importa hasta ${MAX_FILAS_SERVICIOS.toLocaleString("es-CO")} servicios por vez.` };
  const limpias: ServicioEntrada[] = [];
  for (const [i, f] of filas.entries()) {
    const v = validarServicio({ ...f, precio: f.precio_base });
    if (!v.ok) return { ok: false, error: `Fila ${i + 1}: ${v.error}` };
    limpias.push(v.datos);
  }
  const { data, error } = await c.ctx.supabase.rpc("import_services", { p_filas: limpias });
  if (error) return { ok: false, error: mensaje(error as { code?: string; hint?: string }) };
  const r = data as { creados: number; actualizados: number; errores: Array<{ fila: number; codigo: string; pista: string }> };
  const informe: InformeImportacion = {
    creados: r.creados, actualizados: r.actualizados,
    errores: (r.errores ?? []).map((e) => ({ fila: e.fila, mensaje: e.pista === "cups_inactivo" ? `«${limpias[e.fila - 1]?.nombre}»: el código CUPS no está activo en el catálogo vigente.` : e.codigo === "23505" ? `«${limpias[e.fila - 1]?.nombre}»: el nombre está repetido.` : `«${limpias[e.fila - 1]?.nombre}»: no se pudo guardar.` })),
  };
  return { ok: true, servicios: await cargarServicios(c.ctx), informe };
}

export async function buscarCupsServicio(q: string, soloOdonto: boolean): Promise<ResultadoHistoria<{ items: OpcionCups[] }>> {
  const c = await contextoAdmin();
  if ("error" in c) return { ok: false, error: c.error };
  const { data, error } = await c.ctx.supabase.rpc("search_cups", { p_q: String(q ?? "").slice(0, 80) || null, p_solo_odonto: soloOdonto, p_limit: 20 });
  if (error) return { ok: false, error: "No pudimos buscar en el catálogo CUPS." };
  return { ok: true, items: ((data ?? []) as Array<{ codigo: string; descripcion: string; usos: number | string }>).map((x) => ({ codigo: x.codigo, descripcion: x.descripcion, usos: Number(x.usos) })) };
}
