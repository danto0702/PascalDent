"use server";

import { revalidatePath } from "next/cache";
import { MAX_RESPUESTA } from "@/lib/rips/cuv";
import { contextoRips, type ContextoRips } from "@/lib/rips/data.server";
import { RIPS_APAGADO } from "@/lib/rips/datos";
import { esFecha, esUuid, mensajeDocumento, validarEncabezado } from "@/lib/rips/documentos";
import { cargarDocumento } from "@/lib/rips/documentos.server";
import { nombreArchivoRips, textoRips } from "@/lib/rips/generar";
import { hayRechazos, validarRips } from "@/lib/rips/validar";

// Cada acción comprueba feature y rol aquí; las funciones de la base vuelven a exigirlos. Nada clínico va a la URL ni a los registros.

export type Resultado = { ok: true } | { ok: false; error: string };
export interface Candidata {
  procedure_id: string; patient_id: string; paciente: string; documento: string; fecha: string; cups: string | null; descripcion: string;
  diente: number | null; cantidad: number; profesional: string | null; uso: string | null; convenio: string | null;
}

const SIN_PERMISO = "Solo el dueño o un administrador de la clínica maneja los RIPS.";
const INVALIDO = "Esos datos no son válidos. Actualiza la página.";

async function contexto(): Promise<{ ctx: ContextoRips } | { error: string }> {
  const ctx = await contextoRips();
  if (!ctx) return { error: RIPS_APAGADO };
  if (!ctx.admin) return { error: SIN_PERMISO };
  return { ctx };
}

async function llamar(funcion: string, args: Record<string, unknown>): Promise<Resultado> {
  const c = await contexto();
  if ("error" in c) return { ok: false, error: c.error };
  const { error } = await c.ctx.supabase.rpc(funcion, args);
  if (error) return { ok: false, error: mensajeDocumento(error) };
  revalidatePath("/rips", "layout");
  return { ok: true };
}

export async function buscarCandidatas(filtro: { desde: string; hasta: string; convenio?: string | null }): Promise<{ ok: true; items: Candidata[] } | { ok: false; error: string }> {
  const c = await contexto();
  if ("error" in c) return { ok: false, error: c.error };
  if (!esFecha(filtro?.desde) || !esFecha(filtro?.hasta) || filtro.hasta < filtro.desde) return { ok: false, error: "Revisa el periodo." };
  const { data, error } = await c.ctx.supabase.rpc("rips_candidates", { p_desde: filtro.desde, p_hasta: filtro.hasta, p_agreement: esUuid(filtro.convenio) ? filtro.convenio : null });
  if (error) return { ok: false, error: mensajeDocumento(error) };
  return { ok: true, items: (data ?? []) as Candidata[] };
}

export async function crearBorrador(encabezado: unknown, atenciones: string[]): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const c = await contexto();
  if ("error" in c) return { ok: false, error: c.error };
  const v = validarEncabezado(encabezado);
  if (!v.ok) return { ok: false, error: v.error };
  if (!Array.isArray(atenciones) || !atenciones.length || atenciones.length > 500 || !atenciones.every(esUuid)) return { ok: false, error: "Elige entre 1 y 500 atenciones." };
  const { data, error } = await c.ctx.supabase.rpc("rips_create_draft", { p: v.datos, p_procedures: atenciones });
  if (error) return { ok: false, error: mensajeDocumento(error) };
  revalidatePath("/rips", "layout");
  return { ok: true, id: data as string };
}

export async function guardarEncabezado(doc: string, encabezado: unknown): Promise<Resultado> {
  const v = validarEncabezado(encabezado);
  if (!v.ok) return { ok: false, error: v.error };
  if (!esUuid(doc)) return { ok: false, error: INVALIDO };
  return llamar("rips_save_header", { p_doc: doc, p: v.datos });
}

export async function guardarLinea(linea: string, cambios: Record<string, string>): Promise<Resultado> {
  if (!esUuid(linea) || !cambios || typeof cambios !== "object" || Object.values(cambios).some((x) => typeof x !== "string" || x.length > 60)) return { ok: false, error: INVALIDO };
  const limpio = { ...cambios };
  for (const k of ["vr_servicio", "valor_moderador"]) {
    if (!(k in limpio)) continue;
    limpio[k] = limpio[k].replace(/[.$\s]/g, "");
    if (!/^\d{0,10}$/.test(limpio[k])) return { ok: false, error: "Escribe los valores en pesos, sin decimales." };
  }
  for (const k of ["dx_principal", "dx_rel1", "dx_rel2", "dx_rel3"]) {
    const d = limpio[k]?.trim().replace(/\./g, "").toUpperCase();
    if (d && !/^[A-Z][0-9]{2}[0-9A-Z]{0,2}$/.test(d)) return { ok: false, error: "Un diagnóstico no tiene forma de código CIE-10 (por ejemplo K021)." };
  }
  return llamar("rips_update_line", { p_line: linea, p: limpio });
}

export async function quitarLinea(linea: string): Promise<Resultado> {
  return esUuid(linea) ? llamar("rips_remove_line", { p_line: linea }) : { ok: false, error: INVALIDO };
}

export async function guardarPacienteRips(doc: string, paciente: string, datos: { incapacidad: boolean; tipo_usuario: string; registro_siras: string }): Promise<Resultado> {
  if (!esUuid(doc) || !esUuid(paciente) || (datos?.registro_siras ?? "").length > 60) return { ok: false, error: INVALIDO };
  return llamar("rips_set_patient", { p_doc: doc, p_patient: paciente, p: { incapacidad: datos.incapacidad === true, tipo_usuario: datos.tipo_usuario, registro_siras: datos.registro_siras } });
}

/** Revisa en el servidor y, sin rechazos, congela el archivo. */
export async function generarDocumento(id: string): Promise<Resultado> {
  const c = await contexto();
  if ("error" in c) return { ok: false, error: c.error };
  if (!esUuid(id)) return { ok: false, error: INVALIDO };
  let cargado;
  try { cargado = await cargarDocumento(c.ctx.supabase, c.ctx.clinicId, id); } catch { return { ok: false, error: "No pudimos revisar el RIPS. Intenta de nuevo." }; }
  if (!cargado) return { ok: false, error: "No encontramos ese RIPS." };
  if (cargado.fila.estado !== "borrador") return { ok: false, error: mensajeDocumento({ hint: "transicion_invalida" }) };
  if (hayRechazos(validarRips(cargado.doc))) {
    revalidatePath("/rips", "layout");
    return { ok: false, error: "Todavía no se puede generar: revisa la lista «Lo que falta»." };
  }
  return llamar("rips_mark_generated", { p_doc: id, p_json: textoRips(cargado.doc), p_revision: cargado.fila.revision });
}

/** El archivo tal como quedó congelado. */
export async function descargarRips(id: string): Promise<{ ok: true; nombre: string; contenido: string } | { ok: false; error: string }> {
  const c = await contexto();
  if ("error" in c) return { ok: false, error: c.error };
  if (!esUuid(id)) return { ok: false, error: INVALIDO };
  const { data } = await c.ctx.supabase.from("rips_documents").select("num_factura, json_texto").eq("id", id).maybeSingle();
  if (!data?.json_texto) return { ok: false, error: "Este RIPS no tiene un archivo generado." };
  return { ok: true, nombre: nombreArchivoRips(data.num_factura as string), contenido: data.json_texto as string };
}

export async function volverABorrador(id: string): Promise<Resultado> {
  return esUuid(id) ? llamar("rips_back_to_draft", { p_doc: id }) : { ok: false, error: INVALIDO };
}

export async function registrarResultado(id: string, cuv: string | null, respuesta: string | null): Promise<Resultado> {
  if (!esUuid(id)) return { ok: false, error: INVALIDO };
  if ((respuesta ?? "").length > MAX_RESPUESTA) return { ok: false, error: "La respuesta es demasiado larga." };
  return llamar("rips_register_result", { p_doc: id, p_cuv: cuv?.trim() || null, p_respuesta: respuesta?.trim() || null });
}

export async function marcarRadicado(id: string): Promise<Resultado> {
  return esUuid(id) ? llamar("rips_radicar", { p_doc: id }) : { ok: false, error: INVALIDO };
}

export async function anularDocumento(id: string, motivo: string): Promise<Resultado> {
  if (!esUuid(id) || typeof motivo !== "string") return { ok: false, error: INVALIDO };
  if (motivo.trim().length < 5 || motivo.length > 1000) return { ok: false, error: "Escribe el motivo (mínimo 5 letras)." };
  return llamar("rips_annul", { p_doc: id, p_motivo: motivo });
}
