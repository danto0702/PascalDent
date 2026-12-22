"use server";

import { revalidatePath } from "next/cache";
import { cargarConfigCampos, buscarPacientes, contextoPacientes, type Supabase } from "@/lib/pacientes/data.server";
import { validarPaciente, type EntradaPaciente, type PacienteGuardable } from "@/lib/pacientes/esquema";
import { TAMANO_LOTE } from "@/lib/pacientes/importar/filas";
import type { EstadoPaciente } from "@/lib/pacientes/constantes";
import { puedeLlenarRipsPaciente } from "@/lib/rips/data.server";
import { mensajeRips, RIPS_APAGADO, validarRipsPaciente, type DatosRipsPaciente } from "@/lib/rips/datos";
import { TAMANO_PAGINA, type CursorPacientes, type FiltroEstado, type PacienteFila, type ResultadoAccion } from "@/lib/pacientes/tipos";

// Todo pasa por el cliente con la sesión del usuario: la base aplica RLS (clínica + feature «pacientes»). Nada de service_role.

const SIN_SESION = "Tu sesión terminó o tu cuenta no pertenece a una clínica. Vuelve a entrar.";

function mensajeDeBase(error: { code?: string; message?: string; hint?: string }): string {
  const deRips = mensajeRips(error);
  if (deRips) return deRips;
  if (error.code === "23505") return "Ya existe un paciente con ese tipo y número de documento.";
  if (error.code === "42501") return "No tienes permiso para hacer esto. Pídele a tu administrador que active Pacientes.";
  return "No pudimos guardar los cambios. Intenta de nuevo.";
}

/** Datos de RIPS que envía la ficha: solo con permiso, comprobado aquí y otra vez en la base. */
async function datosRips(supabase: Supabase, rips: DatosRipsPaciente | undefined): Promise<{ datos: DatosRipsPaciente } | { error: string }> {
  if (rips === undefined) return { datos: {} };
  if (!(await puedeLlenarRipsPaciente(supabase))) return { error: RIPS_APAGADO };
  const v = validarRipsPaciente(rips);
  return v.ok ? { datos: v.datos } : { error: v.error };
}

export async function crearPaciente(entrada: EntradaPaciente, rips?: DatosRipsPaciente): Promise<ResultadoAccion<{ id: string }>> {
  const ctx = await contextoPacientes();
  if (!ctx) return { ok: false, error: SIN_SESION };
  const r = validarPaciente(entrada, await cargarConfigCampos(ctx.supabase));
  if (!r.ok) return { ok: false, error: "Revisa los datos marcados.", errores: r.errores as Record<string, string> };
  const extra = await datosRips(ctx.supabase, rips);
  if ("error" in extra) return { ok: false, error: extra.error };
  const fila = { ...r.datos, ...extra.datos, clinic_id: ctx.clinicId, consentimiento_fecha: r.datos.consentimiento_datos ? new Date().toISOString() : null };
  const { data, error } = await ctx.supabase.from("patients").insert(fila).select("id").single();
  if (error || !data) return { ok: false, error: mensajeDeBase(error ?? {}), errores: error?.code === "23505" ? { numero_documento: "Este documento ya está registrado." } : undefined };
  revalidatePath("/pacientes");
  return { ok: true, id: data.id as string };
}

export async function actualizarPaciente(id: string, entrada: EntradaPaciente, rips?: DatosRipsPaciente): Promise<ResultadoAccion> {
  const ctx = await contextoPacientes();
  if (!ctx) return { ok: false, error: SIN_SESION };
  const r = validarPaciente(entrada, await cargarConfigCampos(ctx.supabase));
  if (!r.ok) return { ok: false, error: "Revisa los datos marcados.", errores: r.errores as Record<string, string> };
  const { data: actual } = await ctx.supabase.from("patients").select("consentimiento_datos, consentimiento_fecha").eq("id", id).maybeSingle();
  if (!actual) return { ok: false, error: "No encontramos al paciente." };
  // La fecha de autorización se conserva; solo se escribe al otorgarla y se limpia al retirarla.
  const consentimiento_fecha = !r.datos.consentimiento_datos ? null : actual.consentimiento_datos ? actual.consentimiento_fecha : new Date().toISOString();
  const extra = await datosRips(ctx.supabase, rips);
  if ("error" in extra) return { ok: false, error: extra.error };
  const { error } = await ctx.supabase.from("patients").update({ ...r.datos, ...extra.datos, consentimiento_fecha }).eq("id", id);
  if (error) return { ok: false, error: mensajeDeBase(error), errores: error.code === "23505" ? { numero_documento: "Este documento ya está registrado." } : undefined };
  revalidatePath("/pacientes");
  revalidatePath(`/pacientes/${id}`);
  return { ok: true };
}

/** Inactivar en lugar de borrar: el paciente conserva su historial y se puede reactivar. */
export async function cambiarEstadoPaciente(id: string, estado: EstadoPaciente): Promise<ResultadoAccion> {
  if (estado !== "activo" && estado !== "inactivo") return { ok: false, error: "Estado no válido." };
  const ctx = await contextoPacientes();
  if (!ctx) return { ok: false, error: SIN_SESION };
  const { data, error } = await ctx.supabase.from("patients").update({ estado }).eq("id", id).select("id");
  if (error || !data?.length) return { ok: false, error: error ? mensajeDeBase(error) : "No encontramos al paciente." };
  revalidatePath("/pacientes");
  revalidatePath(`/pacientes/${id}`);
  return { ok: true };
}

export async function cargarMasPacientes(params: { q?: string; estado: FiltroEstado; cursor: CursorPacientes }): Promise<ResultadoAccion<{ items: PacienteFila[]; siguiente: CursorPacientes | null }>> {
  const ctx = await contextoPacientes();
  if (!ctx) return { ok: false, error: SIN_SESION };
  const estado: FiltroEstado = params.estado === "inactivo" || params.estado === "todos" ? params.estado : "activo";
  const r = await buscarPacientes(ctx.supabase, { q: String(params.q ?? "").slice(0, 100), estado, cursor: { orden: String(params.cursor.orden), id: String(params.cursor.id) }, limite: TAMANO_PAGINA });
  if (r.error) return { ok: false, error: r.error };
  return { ok: true, items: r.items, siguiente: r.siguiente };
}

export interface ResultadoLote {
  insertados: number;
  /** Ya existían en la clínica (mismo tipo y número de documento): se omiten. */
  omitidos: Array<{ tipo_documento: string; numero_documento: string }>;
  /** Filas del lote que el servidor rechazó al validar (índice dentro del lote). */
  rechazados: Array<{ indice: number; mensaje: string }>;
}

/** Recibe un lote ya validado en el navegador (hasta 500), lo vuelve a validar y lo inserta; los duplicados por documento se omiten. */
export async function importarLote(filas: EntradaPaciente[]): Promise<ResultadoAccion<ResultadoLote>> {
  const ctx = await contextoPacientes();
  if (!ctx) return { ok: false, error: SIN_SESION };
  if (!Array.isArray(filas) || filas.length === 0) return { ok: false, error: "El lote está vacío." };
  if (filas.length > TAMANO_LOTE) return { ok: false, error: `Cada lote admite hasta ${TAMANO_LOTE} pacientes.` };

  const config = await cargarConfigCampos(ctx.supabase);
  const rechazados: ResultadoLote["rechazados"] = [];
  const validos: Array<{ indice: number; datos: PacienteGuardable }> = [];
  const vistos = new Set<string>();
  filas.forEach((f, indice) => {
    const r = validarPaciente(f, config);
    if (!r.ok) return void rechazados.push({ indice, mensaje: Object.values(r.errores).join(" ") });
    const clave = `${r.datos.tipo_documento}|${r.datos.numero_documento}`;
    if (vistos.has(clave)) return void rechazados.push({ indice, mensaje: "Documento repetido en el lote." });
    vistos.add(clave);
    validos.push({ indice, datos: r.datos });
  });
  if (validos.length === 0) return { ok: true, insertados: 0, omitidos: [], rechazados };

  const ahora = new Date().toISOString();
  const payload = validos.map(({ datos }) => ({ ...datos, clinic_id: ctx.clinicId, consentimiento_fecha: datos.consentimiento_datos ? ahora : null }));
  // ON CONFLICT DO NOTHING sobre (clinic_id, tipo_documento, numero_documento): devuelve solo lo realmente insertado.
  const { data, error } = await ctx.supabase
    .from("patients")
    .upsert(payload, { onConflict: "clinic_id,tipo_documento,numero_documento", ignoreDuplicates: true })
    .select("tipo_documento, numero_documento");
  if (error) return { ok: false, error: mensajeDeBase(error) };

  const insertados = new Set((data ?? []).map((d) => `${d.tipo_documento}|${d.numero_documento}`));
  const omitidos = validos.filter((v) => !insertados.has(`${v.datos.tipo_documento}|${v.datos.numero_documento}`)).map((v) => ({ tipo_documento: v.datos.tipo_documento, numero_documento: v.datos.numero_documento }));
  revalidatePath("/pacientes");
  return { ok: true, insertados: insertados.size, omitidos, rechazados };
}
