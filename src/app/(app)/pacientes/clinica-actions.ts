"use server";

import { randomUUID } from "node:crypto";
import { leerFirmaPng, rellenarPlantilla, validarFirmante, validarPlantilla, type DatosFirmante } from "@/lib/historia/consentimiento";
import { cargarHistoria, contextoHistoria, type ContextoHistoria } from "@/lib/historia/data.server";
import { validarMotivo } from "@/lib/historia/entrada";
import { validarEvolucion, type EvolucionEntrada } from "@/lib/historia/evolucion";
import { soloFecha } from "@/lib/historia/formato";
import { validarReceta, type RecetaEntrada } from "@/lib/historia/receta";
import type { DatosHistoria, OpcionCie10, ResultadoHistoria } from "@/lib/historia/tipos";
import { TIPO_DOCUMENTO_LABEL } from "@/lib/pacientes/constantes";
import { obtenerPaciente } from "@/lib/pacientes/data.server";
import { documentoLegible, nombreCompleto } from "@/lib/pacientes/formato";

// Evoluciones, recetas y consentimientos. Todo pasa por el cliente con la sesión del usuario: la base aplica RLS
// (clínica, rol y feature), los triggers de inalterabilidad y calcula los hashes. Aquí solo se valida y se arma el pedido.

const SIN_SESION = "Tu sesión terminó o tu cuenta no pertenece a una clínica. Vuelve a entrar.";
const SIN_PERMISO = "No tienes permiso para ver o escribir este módulo de la historia clínica.";
const UUID = /^[0-9a-f-]{36}$/i;
const BUCKET = "pascaldent-firmas";

type Modulo = "evoluciones" | "recetas" | "consentimientos";

function mensajeDeBase(error: { code?: string; message?: string; hint?: string }): string {
  if (error.hint === "cups_requerido") return "Cada procedimiento realizado necesita su código CUPS.";
  if (error.hint === "cups_inactivo") return "Uno de los códigos CUPS no está activo en la versión vigente. Búscalo de nuevo.";
  if (error.hint === "cie10_requerido") return "Elige el diagnóstico del catálogo CIE-10.";
  if (error.hint === "cie10_inactivo") return "Uno de los diagnósticos CIE-10 no está activo. Búscalo de nuevo.";
  if (error.hint === "dx_principal") return "Indica un diagnóstico principal.";
  if (error.hint === "sin_items") return "Agrega al menos un medicamento.";
  if (error.code === "42501") return "No tienes permiso para esto, o el módulo está apagado en tu clínica. Los registros no se editan: para corregir usa una nota aclaratoria.";
  if (error.code === "23505") return "Eso ya fue registrado (por ejemplo, ya está anulado).";
  if (error.code === "23514") return "Los datos no cumplen las reglas de la historia clínica. Revisa e inténtalo de nuevo.";
  if (error.code === "23503") return "No encontramos el registro al que se refiere.";
  return "No pudimos guardar. Intenta de nuevo.";
}

async function contexto(modulo: Modulo, patientId: string | null, escribir: boolean): Promise<{ ctx: ContextoHistoria } | { error: string }> {
  if (patientId !== null && !UUID.test(patientId)) return { error: "Paciente no válido." };
  const ctx = await contextoHistoria();
  if (!ctx) return { error: SIN_SESION };
  if (!ctx.modulos[modulo] || (escribir && !ctx.acceso.puedeEscribir)) return { error: SIN_PERMISO };
  return { ctx };
}

type Salida = ResultadoHistoria<{ datos: DatosHistoria }>;

// ───────── Evoluciones ─────────

export async function guardarEvolucion(patientId: string, entrada: EvolucionEntrada): Promise<Salida> {
  const c = await contexto("evoluciones", patientId, true);
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  const actual = await cargarHistoria(ctx, patientId);
  const v = validarEvolucion(entrada, { cie10ConDatos: actual.cie10ConDatos, cupsConDatos: actual.cupsConDatos });
  if (!v.ok) return { ok: false, error: v.error };
  const { error } = await ctx.supabase.rpc("create_clinical_evolution", { p_patient: patientId, p_datos: v.datos });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  return { ok: true, datos: await cargarHistoria(ctx, patientId) };
}

/** Buscador CIE-10: por código (con o sin punto) o por palabras; los odontológicos (K00–K14) primero. */
export async function buscarCie10(q: string, soloOdonto = false): Promise<ResultadoHistoria<{ items: OpcionCie10[] }>> {
  const c = await contexto("evoluciones", null, false);
  if ("error" in c) return { ok: false, error: c.error };
  const { data, error } = await c.ctx.supabase.rpc("search_cie10", { p_q: String(q ?? "").slice(0, 80) || null, p_solo_odonto: soloOdonto, p_limit: 20 });
  if (error) return { ok: false, error: "No pudimos buscar en el catálogo CIE-10." };
  return { ok: true, items: ((data ?? []) as Array<{ codigo: string; nombre: string; es_odontologico: boolean; usos: number | string }>).map((x) => ({ codigo: x.codigo, nombre: x.nombre, es_odontologico: x.es_odontologico, usos: Number(x.usos) })) };
}

// ───────── Recetas ─────────

export async function guardarReceta(patientId: string, entrada: RecetaEntrada): Promise<Salida & { recetaId?: string }> {
  const c = await contexto("recetas", patientId, true);
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  const v = validarReceta(entrada);
  if (!v.ok) return { ok: false, error: v.error };
  const { data, error } = await ctx.supabase.rpc("create_prescription", { p_patient: patientId, p_datos: v.datos });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  return { ok: true, recetaId: (data as string | null) ?? undefined, datos: await cargarHistoria(ctx, patientId) };
}

/** «Anular» no borra ni edita: agrega la anulación con el motivo, el usuario y la fecha. */
export async function anularReceta(patientId: string, recetaId: string, motivo: string): Promise<Salida> {
  const c = await contexto("recetas", patientId, true);
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  const falla = validarMotivo(motivo);
  if (falla) return { ok: false, error: falla };
  if (!UUID.test(recetaId)) return { ok: false, error: "Receta no válida." };
  const { error } = await ctx.supabase.from("prescription_voids").insert({ clinic_id: ctx.clinicId, patient_id: patientId, prescription_id: recetaId, motivo: motivo.trim() });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  return { ok: true, datos: await cargarHistoria(ctx, patientId) };
}

// ───────── Consentimientos ─────────

export interface EntradaConsentimiento {
  plantillaId: string;
  firmante: DatosFirmante;
  /** PNG en data URL del lienzo. */
  firmaPaciente: string;
  /** Opcional: firma del profesional (en la misma pantalla). */
  firmaProfesional?: string | null;
}

export async function firmarConsentimiento(patientId: string, entrada: EntradaConsentimiento): Promise<Salida & { consentimientoId?: string }> {
  const c = await contexto("consentimientos", patientId, true);
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  if (!UUID.test(entrada.plantillaId ?? "")) return { ok: false, error: "Elige el consentimiento a firmar." };
  const firmante = validarFirmante(entrada.firmante);
  if (!firmante.ok) return { ok: false, error: firmante.error };
  const pac = leerFirmaPng(entrada.firmaPaciente, "La firma del paciente");
  if (!pac.ok) return { ok: false, error: pac.error };
  const prof = entrada.firmaProfesional ? leerFirmaPng(entrada.firmaProfesional, "La firma del profesional") : null;
  if (prof && !prof.ok) return { ok: false, error: prof.error };

  const [paciente, plantilla, clinica, perfil] = await Promise.all([
    obtenerPaciente(ctx.supabase, patientId),
    ctx.supabase.from("consent_templates").select("id, codigo, titulo, cuerpo, version, activo").eq("id", entrada.plantillaId).maybeSingle(),
    ctx.supabase.from("clinics").select("name").eq("id", ctx.clinicId).maybeSingle(),
    ctx.supabase.from("profiles").select("full_name").eq("user_id", ctx.userId).maybeSingle(),
  ]);
  if (!paciente) return { ok: false, error: "No encontramos al paciente." };
  const p = plantilla.data;
  if (!p || !p.activo) return { ok: false, error: "Ese consentimiento no existe o está desactivado." };

  const texto = rellenarPlantilla(p.cuerpo as string, {
    paciente: nombreCompleto(paciente),
    documento: `${TIPO_DOCUMENTO_LABEL[paciente.tipo_documento]} ${documentoLegible(paciente.numero_documento)}`,
    clinica: (clinica.data?.name as string | undefined) ?? "la clínica",
    profesional: (perfil.data?.full_name as string | null) ?? "el profesional tratante",
    fecha: soloFecha(new Date().toISOString()),
  });

  const { data: rid } = await ctx.supabase.rpc("open_clinical_record", { p_patient: patientId });
  if (!rid) return { ok: false, error: "No pudimos abrir la historia clínica." };

  // Las firmas se suben primero (bucket privado, carpeta de la clínica). Si el registro falla, el archivo huérfano
  // queda inofensivo: no está referenciado y el bucket no permite borrar (la firma es inmutable).
  const id = randomUUID();
  const carpeta = `${ctx.clinicId}/${patientId}`;
  const rutaPac = `${carpeta}/${id}-paciente.png`;
  const rutaProf = prof ? `${carpeta}/${id}-profesional.png` : null;
  const subidas: Array<[string, Uint8Array]> = [[rutaPac, pac.bytes]];
  if (prof && prof.ok && rutaProf) subidas.push([rutaProf, prof.bytes]);
  for (const [ruta, bytes] of subidas) {
    const { error } = await ctx.supabase.storage.from(BUCKET).upload(ruta, bytes, { contentType: "image/png", upsert: false });
    if (error) return { ok: false, error: "No pudimos guardar la firma. Revisa tu conexión e inténtalo de nuevo." };
  }

  const { error } = await ctx.supabase.from("patient_consents").insert({
    id, clinic_id: ctx.clinicId, patient_id: patientId, record_id: rid as string, template_id: p.id, template_codigo: p.codigo, template_titulo: p.titulo, template_version: p.version,
    texto_snapshot: texto, firmante_tipo: firmante.datos.tipo, firmante_nombre: firmante.datos.nombre, firmante_documento: firmante.datos.documento, firmante_parentesco: firmante.datos.parentesco,
    firma_paciente_path: rutaPac, firma_paciente_sha256: pac.sha256,
    firma_profesional_path: prof && prof.ok ? rutaProf : null, firma_profesional_sha256: prof && prof.ok ? prof.sha256 : null,
  });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  return { ok: true, consentimientoId: id, datos: await cargarHistoria(ctx, patientId) };
}

export async function anularConsentimiento(patientId: string, consentimientoId: string, motivo: string): Promise<Salida> {
  const c = await contexto("consentimientos", patientId, true);
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  const falla = validarMotivo(motivo);
  if (falla) return { ok: false, error: falla };
  if (!UUID.test(consentimientoId)) return { ok: false, error: "Consentimiento no válido." };
  const { error } = await ctx.supabase.from("consent_voids").insert({ clinic_id: ctx.clinicId, patient_id: patientId, consent_id: consentimientoId, motivo: motivo.trim() });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  return { ok: true, datos: await cargarHistoria(ctx, patientId) };
}

/** Edición de una plantilla (solo dueño o administrador; la base lo exige y sube la versión). */
export async function guardarPlantilla(patientId: string, plantillaId: string, cambios: { titulo: string; cuerpo: string; activo: boolean; revisado: boolean }): Promise<Salida> {
  const c = await contexto("consentimientos", patientId, false);
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  if (!ctx.rol || !["owner", "admin"].includes(ctx.rol)) return { ok: false, error: "Solo el dueño o el administrador de la clínica edita las plantillas." };
  if (!UUID.test(plantillaId)) return { ok: false, error: "Plantilla no válida." };
  const falla = validarPlantilla(cambios);
  if (falla) return { ok: false, error: falla };
  const { data, error } = await ctx.supabase.from("consent_templates")
    .update({ titulo: cambios.titulo.trim(), cuerpo: cambios.cuerpo.trim(), activo: !!cambios.activo, revision_legal_pendiente: !cambios.revisado })
    .eq("id", plantillaId).select("id");
  if (error) return { ok: false, error: mensajeDeBase(error) };
  if (!data?.length) return { ok: false, error: SIN_PERMISO };
  return { ok: true, datos: await cargarHistoria(ctx, patientId) };
}
