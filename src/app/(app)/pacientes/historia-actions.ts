"use server";

import { validarAnamnesis, type EntradaAnamnesis } from "@/lib/historia/anamnesis";
import { cargarHistoria, contextoHistoria, type ContextoHistoria } from "@/lib/historia/data.server";
import { validarMotivo, validarNota, validarNuevaEntrada, type NuevaEntrada } from "@/lib/historia/entrada";
import type { DatosHistoria, ObjetivoNota, OpcionCups, ResultadoHistoria } from "@/lib/historia/tipos";

// Todo pasa por el cliente con la sesión del usuario: la base aplica RLS (clínica, rol y features) y los triggers de inalterabilidad.

const SIN_SESION = "Tu sesión terminó o tu cuenta no pertenece a una clínica. Vuelve a entrar.";
const SIN_PERMISO = "No tienes permiso para ver o escribir la historia clínica de este paciente.";
const UUID = /^[0-9a-f-]{36}$/i;

function mensajeDeBase(error: { code?: string; message?: string; hint?: string }): string {
  if (error.hint === "cups_requerido") return "Elige el código CUPS del tratamiento realizado.";
  if (error.code === "42501") return "No tienes permiso para esto, o la historia ya no se puede modificar. Para corregir algo usa una nota aclaratoria.";
  if (error.code === "23505") return "Esa entrada ya fue anulada.";
  if (error.code === "23514") return "Los datos no cumplen las reglas de la historia clínica. Revisa e inténtalo de nuevo.";
  if (error.code === "23503") return "No encontramos el registro al que se refiere.";
  return "No pudimos guardar. Intenta de nuevo.";
}

async function contexto(patientId: string, escribir: boolean): Promise<{ ctx: ContextoHistoria } | { error: string }> {
  if (!UUID.test(patientId)) return { error: "Paciente no válido." };
  const ctx = await contextoHistoria();
  if (!ctx) return { error: SIN_SESION };
  if (!ctx.acceso.puedeLeer || (escribir && !ctx.acceso.puedeEscribir)) return { error: SIN_PERMISO };
  return { ctx };
}

async function recordId(ctx: ContextoHistoria, patientId: string): Promise<string | null> {
  const { data } = await ctx.supabase.rpc("open_clinical_record", { p_patient: patientId });
  return (data as string | null) ?? null;
}

/** Abre la historia: deja constancia de la lectura (auditoría), crea la historia si no existe y quien puede escribir, y devuelve todo. */
export async function abrirHistoria(patientId: string): Promise<ResultadoHistoria<{ datos: DatosHistoria }>> {
  const c = await contexto(patientId, false);
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  const { error } = await ctx.supabase.rpc("log_record_access", { p_patient: patientId });
  if (error) return { ok: false, error: error.code === "42501" ? SIN_PERMISO : "No pudimos registrar el acceso a la historia. Intenta de nuevo." };
  if (ctx.acceso.puedeEscribir) await recordId(ctx, patientId);
  return { ok: true, datos: await cargarHistoria(ctx, patientId) };
}

/** Vuelve a leer la historia después de guardar (no cuenta como una apertura nueva). */
export async function recargarHistoria(patientId: string): Promise<ResultadoHistoria<{ datos: DatosHistoria }>> {
  const c = await contexto(patientId, false);
  if ("error" in c) return { ok: false, error: c.error };
  return { ok: true, datos: await cargarHistoria(c.ctx, patientId) };
}

export async function guardarAnamnesis(patientId: string, entrada: EntradaAnamnesis): Promise<ResultadoHistoria<{ datos: DatosHistoria }>> {
  const c = await contexto(patientId, true);
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  const r = validarAnamnesis(entrada);
  if (!r.ok || !r.datos) return { ok: false, error: "Revisa los datos marcados.", errores: r.errores };
  const rid = await recordId(ctx, patientId);
  if (!rid) return { ok: false, error: "No pudimos abrir la historia clínica." };
  // La versión (número) la asigna la base de datos; el cliente no la decide.
  const { error } = await ctx.supabase.from("anamnesis_versions").insert({ clinic_id: ctx.clinicId, patient_id: patientId, record_id: rid, version: 1, ...r.datos });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  return { ok: true, datos: await cargarHistoria(ctx, patientId) };
}

export async function registrarEntradaOdonto(patientId: string, entrada: NuevaEntrada): Promise<ResultadoHistoria<{ datos: DatosHistoria }>> {
  const c = await contexto(patientId, true);
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  if (!ctx.acceso.odontograma) return { ok: false, error: SIN_PERMISO };
  const actual = await cargarHistoria(ctx, patientId);
  const v = validarNuevaEntrada(entrada, actual.condiciones, actual.cupsConDatos);
  if (!v.ok) return { ok: false, error: v.error };
  const rid = actual.recordId ?? (await recordId(ctx, patientId));
  if (!rid) return { ok: false, error: "No pudimos abrir la historia clínica." };
  const { error } = await ctx.supabase.from("odontogram_entries").insert({ clinic_id: ctx.clinicId, patient_id: patientId, record_id: rid, ...v.datos });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  return { ok: true, datos: await cargarHistoria(ctx, patientId) };
}

/** «Anular» no borra: agrega una entrada que anula a la anterior, con el motivo. */
export async function anularEntradaOdonto(patientId: string, entradaId: string, motivo: string): Promise<ResultadoHistoria<{ datos: DatosHistoria }>> {
  const c = await contexto(patientId, true);
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  if (!ctx.acceso.odontograma) return { ok: false, error: SIN_PERMISO };
  const falla = validarMotivo(motivo);
  if (falla) return { ok: false, error: falla };
  if (!UUID.test(entradaId)) return { ok: false, error: "Entrada no válida." };
  const { data: e } = await ctx.supabase.from("odontogram_entries").select("*").eq("id", entradaId).eq("patient_id", patientId).maybeSingle();
  if (!e) return { ok: false, error: "No encontramos esa entrada." };
  if (e.estado !== "activo") return { ok: false, error: "Esa entrada es una anulación y no se puede anular." };
  const { error } = await ctx.supabase.from("odontogram_entries").insert({
    clinic_id: ctx.clinicId, patient_id: patientId, record_id: e.record_id, diente: e.diente, superficie: e.superficie, condition_code: e.condition_code,
    tipo: e.tipo, cups_codigo: e.cups_codigo, estado: "anulacion", anula_a: e.id, motivo: motivo.trim(),
  });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  return { ok: true, datos: await cargarHistoria(ctx, patientId) };
}

const OBJETIVOS: readonly ObjetivoNota[] = ["clinical_records", "anamnesis_versions", "odontogram_entries", "clinical_addenda", "clinical_evolutions", "prescriptions", "patient_consents", "clinical_images"];

/** Nota aclaratoria ligada a cualquier registro de la historia: la forma de corregir sin editar. */
export async function agregarNota(patientId: string, objetivo: { tabla: ObjetivoNota; id: string }, texto: string): Promise<ResultadoHistoria<{ datos: DatosHistoria }>> {
  const c = await contexto(patientId, true);
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  const falla = validarNota(texto);
  if (falla) return { ok: false, error: falla };
  if (!OBJETIVOS.includes(objetivo.tabla) || !UUID.test(objetivo.id)) return { ok: false, error: "Registro no válido." };
  const rid = await recordId(ctx, patientId);
  if (!rid) return { ok: false, error: "No pudimos abrir la historia clínica." };
  const { error } = await ctx.supabase.from("clinical_addenda").insert({ clinic_id: ctx.clinicId, patient_id: patientId, record_id: rid, target_table: objetivo.tabla, target_id: objetivo.id, texto: texto.trim() });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  return { ok: true, datos: await cargarHistoria(ctx, patientId) };
}

/** Buscador de CUPS: por código o texto, solo odontológicos por defecto y los más usados por la clínica primero. */
export async function buscarCups(q: string, soloOdonto = true): Promise<ResultadoHistoria<{ items: OpcionCups[] }>> {
  const ctx = await contextoHistoria();
  if (!ctx || !ctx.acceso.puedeLeer) return { ok: false, error: SIN_PERMISO };
  const { data, error } = await ctx.supabase.rpc("search_cups", { p_q: String(q ?? "").slice(0, 80) || null, p_solo_odonto: soloOdonto, p_limit: 20 });
  if (error) return { ok: false, error: "No pudimos buscar en el catálogo CUPS." };
  return { ok: true, items: ((data ?? []) as Array<{ codigo: string; descripcion: string; usos: number | string }>).map((x) => ({ codigo: x.codigo, descripcion: x.descripcion, usos: Number(x.usos) })) };
}
