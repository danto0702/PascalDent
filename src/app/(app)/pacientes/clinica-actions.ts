"use server";

import { randomUUID } from "node:crypto";
import { conLlave, ENVIO_DISTINTO } from "@/lib/envio";
import { motivoDeMenor } from "@/lib/historia/firmante";
import { esMenor } from "@/lib/pacientes/validacion";
import { leerFirmaPng, rellenarPlantilla, validarFirmante, validarPlantilla, type DatosFirmante } from "@/lib/historia/consentimiento";
import { cargarHistoria, cargarTextosEvolucion, contextoHistoria, type ContextoHistoria } from "@/lib/historia/data.server";
import { cargarConsentimientosRecepcion, contextoFirmaRecepcion, type DatosRecepcion } from "@/lib/historia/recepcion.server";
import { cargarMembrete } from "@/lib/membrete/data.server";
import { construirPdfBase, firmarPdf, leerPdf, type DatosConsentimientoPdf, type FirmaParaPdf, type MetodoFirma } from "@/lib/pascalsign/pdf";
import { abrir, cancelarEnvio, configPascalSign, crearEnvio, enlaceDeFirma, ErrorPascalSign, estadoEnvio, sellar, traerFirmado } from "@/lib/pascalsign/remoto";
import { validarMotivo } from "@/lib/historia/entrada";
import { validarEvolucion, type EvolucionEntrada } from "@/lib/historia/evolucion";
import { soloFecha } from "@/lib/historia/formato";
import { validarTexto, type NotaEvolucion, type TextoEvolucion } from "@/lib/historia/textos";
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
  if (error.hint === "envio_distinto") return ENVIO_DISTINTO;
  if (error.hint === "menor_sin_motivo") return "El paciente es menor de edad: firma su representante, o escribe el motivo por el que firma el menor.";
  if (error.hint === "sin_items") return "Agrega al menos un medicamento.";
  if (error.hint === "profesional_requerido") return "Elige el profesional que atiende al paciente.";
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

export async function guardarEvolucion(patientId: string, entrada: EvolucionEntrada, llave?: string): Promise<Salida> {
  const c = await contexto("evoluciones", patientId, true);
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  const actual = await cargarHistoria(ctx, patientId);
  const v = validarEvolucion(entrada, { cie10ConDatos: actual.cie10ConDatos, cupsConDatos: actual.cupsConDatos });
  if (!v.ok) return { ok: false, error: v.error };
  const { error } = await ctx.supabase.rpc("create_clinical_evolution", { p_patient: patientId, p_datos: conLlave(v.datos, llave) });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  return { ok: true, datos: await cargarHistoria(ctx, patientId) };
}

type SalidaTextos = ResultadoHistoria<{ textos: TextoEvolucion[] }>;

/** Guarda la redacción actual como texto listo de quien está en la sesión. No queda unida a ningún paciente. */
export async function guardarTextoEvolucion(titulo: string, nota: NotaEvolucion): Promise<SalidaTextos> {
  const c = await contexto("evoluciones", null, true);
  if ("error" in c) return { ok: false, error: c.error };
  const x = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const soap = nota.formato === "soap";
  const n: NotaEvolucion = { formato: nota.formato, subjetivo: soap ? x(nota.subjetivo) : "", objetivo: soap ? x(nota.objetivo) : "", analisis: soap ? x(nota.analisis) : "", plan_manejo: soap ? x(nota.plan_manejo) : "", nota_libre: soap ? "" : x(nota.nota_libre) };
  const falla = validarTexto(x(titulo), n);
  if (falla) return { ok: false, error: falla };
  const { error } = await c.ctx.supabase.from("evolution_snippets").insert({ titulo: x(titulo), ...n });
  if (error?.code === "23505") return { ok: false, error: "Ya tienes un texto con ese nombre. Usa otro, o borra el anterior." };
  if (error?.hint === "tope_textos") return { ok: false, error: "Ya tienes 40 textos guardados. Borra alguno para agregar otro." };
  if (error) return { ok: false, error: mensajeDeBase(error) };
  return { ok: true, textos: await cargarTextosEvolucion(c.ctx) };
}

export async function borrarTextoEvolucion(id: string): Promise<SalidaTextos> {
  const c = await contexto("evoluciones", null, true);
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(id)) return { ok: false, error: "Texto no válido." };
  const { error } = await c.ctx.supabase.from("evolution_snippets").delete().eq("id", id);
  if (error) return { ok: false, error: mensajeDeBase(error) };
  return { ok: true, textos: await cargarTextosEvolucion(c.ctx) };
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

export async function guardarReceta(patientId: string, entrada: RecetaEntrada, llave?: string): Promise<Salida & { recetaId?: string }> {
  const c = await contexto("recetas", patientId, true);
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  const v = validarReceta(entrada);
  if (!v.ok) return { ok: false, error: v.error };
  const { data, error } = await ctx.supabase.rpc("create_prescription", { p_patient: patientId, p_datos: conLlave(v.datos, llave) });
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
  /** PNG en data URL del recuadro de firma de PascalSign. */
  firmaPaciente: string;
  /** Cómo se hizo la firma: dibujada con el dedo o escrita con el teclado. */
  metodoPaciente?: MetodoFirma;
  /** Opcional: firma del profesional (en la misma pantalla). */
  firmaProfesional?: string | null;
  metodoProfesional?: MetodoFirma;
}

const METODOS: readonly MetodoFirma[] = ["dibujada", "escrita"];
const metodoValido = (m: unknown): MetodoFirma => ((METODOS as readonly unknown[]).includes(m) ? (m as MetodoFirma) : "dibujada");
const CORREO = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i;

/** Arma lo que necesitan el consentimiento presencial y el envío a distancia: texto con los datos ya reemplazados y datos del PDF. */
type Ctx = Pick<ContextoHistoria, "supabase" | "userId" | "clinicId">;

async function armarConsentimiento(ctx: Ctx, patientId: string, plantillaId: string, firmanteIn: DatosFirmante, profesionalId?: string) {
  if (!UUID.test(plantillaId ?? "")) return { error: "Elige el consentimiento a firmar." } as const;
  const firmante = validarFirmante(firmanteIn);
  if (!firmante.ok) return { error: firmante.error } as const;
  const [paciente, plantilla, clinica, perfil, prof] = await Promise.all([
    obtenerPaciente(ctx.supabase, patientId),
    ctx.supabase.from("consent_templates").select("id, codigo, titulo, cuerpo, version, activo").eq("id", plantillaId).maybeSingle(),
    cargarMembrete(ctx.supabase, ctx.clinicId),
    ctx.supabase.from("profiles").select("full_name").eq("user_id", ctx.userId).maybeSingle(),
    ctx.supabase.from("professionals").select("nombre, registro_profesional").eq(profesionalId ? "id" : "profile_id", profesionalId ?? ctx.userId).eq("activo", true).maybeSingle(),
  ]);
  if (!paciente) return { error: "No encontramos al paciente." } as const;
  const menor = motivoDeMenor(firmanteIn, esMenor(paciente));
  if (!menor.ok) return { error: menor.error } as const;
  if (profesionalId && !prof.data) return { error: "Elige el profesional que atiende al paciente." } as const;
  const p = plantilla.data;
  if (!p || !p.activo) return { error: "Ese consentimiento no existe o está desactivado." } as const;
  const nombreClinica = clinica.clinica;
  const profesionalNombre = (prof.data?.nombre as string | undefined) ?? (perfil.data?.full_name as string | null) ?? null;
  const documentoPaciente = `${TIPO_DOCUMENTO_LABEL[paciente.tipo_documento]} ${documentoLegible(paciente.numero_documento)}`;
  const texto = rellenarPlantilla(p.cuerpo as string, {
    paciente: nombreCompleto(paciente), documento: documentoPaciente, clinica: nombreClinica,
    profesional: profesionalNombre ?? "el profesional tratante", fecha: soloFecha(new Date().toISOString()),
  });
  const datosPdf: DatosConsentimientoPdf = {
    clinica: nombreClinica, membrete: clinica, titulo: p.titulo as string, version: p.version as number, pacienteNombre: nombreCompleto(paciente), pacienteDocumento: documentoPaciente,
    firmante: firmante.datos, motivoMenor: menor.motivo, profesionalNombre, profesionalRegistro: (prof.data?.registro_profesional as string | null | undefined) ?? null, texto,
    nombreArchivo: `${(p.codigo as string)}-${paciente.numero_documento}.pdf`,
  };
  return { firmante: firmante.datos, motivoMenor: menor.motivo, plantilla: { id: p.id as string, codigo: p.codigo as string, titulo: p.titulo as string, version: p.version as number }, texto, datosPdf, paciente } as const;
}

async function subir(ctx: Ctx, ruta: string, bytes: Uint8Array, contentType: string): Promise<boolean> {
  const { error } = await ctx.supabase.storage.from(BUCKET).upload(ruta, bytes, { contentType, upsert: false });
  return !error;
}

/**
 * Firma en la clínica con PascalSign: el paciente firma en el recuadro de PascalSign, el servidor incrusta la firma en el PDF
 * del consentimiento (con hoja de evidencia y SHA-256) y guarda el PDF firmado, los PNG y el registro inmutable.
 */
async function firmarEnPantalla(ctx: Ctx, patientId: string, entrada: EntradaConsentimiento, profesionalId?: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const pac = leerFirmaPng(entrada.firmaPaciente, "La firma del paciente");
  if (!pac.ok) return { ok: false, error: pac.error };
  const prof = entrada.firmaProfesional ? leerFirmaPng(entrada.firmaProfesional, "La firma del profesional") : null;
  if (prof && !prof.ok) return { ok: false, error: prof.error };
  const arm = await armarConsentimiento(ctx, patientId, entrada.plantillaId, entrada.firmante, profesionalId);
  if (arm.error !== undefined) return { ok: false, error: arm.error };

  const { data: rid } = await ctx.supabase.rpc(profesionalId ? "open_record_for_consent" : "open_clinical_record", { p_patient: patientId });
  if (!rid) return { ok: false, error: "No pudimos abrir la historia clínica." };

  // PDF original → firmas incrustadas + hoja de evidencia (el método de PascalSign) → SHA-256 del PDF firmado.
  const instante = new Date();
  const id = randomUUID();
  const metodoPac = metodoValido(entrada.metodoPaciente);
  let pdf;
  try {
    const base = await construirPdfBase(arm.datosPdf, instante);
    const firmas: FirmaParaPdf[] = [{ rol: "paciente", png: pac.bytes, metodo: metodoPac, id: randomUUID(), nombre: arm.firmante.nombre }];
    if (prof && prof.ok) firmas.push({ rol: "profesional", png: prof.bytes, metodo: metodoValido(entrada.metodoProfesional), id: randomUUID(), nombre: arm.datosPdf.profesionalNombre ?? "Profesional" });
    pdf = await firmarPdf(base, arm.datosPdf, firmas, instante);
  } catch {
    return { ok: false, error: "No pudimos generar el PDF del consentimiento. Revisa que las firmas sean imágenes válidas e inténtalo de nuevo." };
  }

  // Los archivos se suben primero (bucket privado, carpeta de la clínica). Si el registro falla, el archivo huérfano
  // queda inofensivo: no está referenciado y el bucket no permite borrar (la firma es inmutable).
  const carpeta = `${ctx.clinicId}/${patientId}`;
  const rutaPac = `${carpeta}/${id}-paciente.png`;
  const rutaProf = prof ? `${carpeta}/${id}-profesional.png` : null;
  const rutaPdf = `${carpeta}/${id}-consentimiento.pdf`;
  const subidas: Array<[string, Uint8Array, string]> = [[rutaPac, pac.bytes, "image/png"], [rutaPdf, pdf.bytes, "application/pdf"]];
  if (prof && prof.ok && rutaProf) subidas.push([rutaProf, prof.bytes, "image/png"]);
  for (const [ruta, bytes, tipo] of subidas) {
    if (!(await subir(ctx, ruta, bytes, tipo))) return { ok: false, error: "No pudimos guardar la firma. Revisa tu conexión e inténtalo de nuevo." };
  }

  const { error } = await ctx.supabase.from("patient_consents").insert({
    id, clinic_id: ctx.clinicId, patient_id: patientId, record_id: rid as string, template_id: arm.plantilla.id, template_codigo: arm.plantilla.codigo, template_titulo: arm.plantilla.titulo, template_version: arm.plantilla.version,
    texto_snapshot: arm.texto, firmante_tipo: arm.firmante.tipo, firmante_nombre: arm.firmante.nombre, firmante_documento: arm.firmante.documento, firmante_parentesco: arm.firmante.parentesco, firmante_motivo_menor: arm.motivoMenor,
    firma_paciente_path: rutaPac, firma_paciente_sha256: pac.sha256,
    firma_profesional_path: prof && prof.ok ? rutaProf : null, firma_profesional_sha256: prof && prof.ok ? prof.sha256 : null,
    firma_origen: "pascalsign_presencial", firma_metodo: metodoPac, pdf_path: rutaPdf, pdf_sha256: pdf.sha256, pdf_original_sha256: pdf.originalSha256,
    ...(profesionalId ? { professional_id: profesionalId } : {}),
  });
  if (error) return { ok: false, error: mensajeDeBase(error) };
  return { ok: true, id };
}

export async function firmarConsentimiento(patientId: string, entrada: EntradaConsentimiento): Promise<Salida & { consentimientoId?: string }> {
  const c = await contexto("consentimientos", patientId, true);
  if ("error" in c) return { ok: false, error: c.error };
  const r = await firmarEnPantalla(c.ctx, patientId, entrada);
  if (!r.ok) return r;
  return { ok: true, consentimientoId: r.id, datos: await cargarHistoria(c.ctx, patientId) };
}

// ───────── Recepción: hace firmar sin ver la historia ─────────

type SalidaRecepcion = { ok: true; datos: DatosRecepcion; consentimientoId?: string } | { ok: false; error: string };

export async function abrirConsentimientosRecepcion(patientId: string): Promise<SalidaRecepcion> {
  if (!UUID.test(patientId)) return { ok: false, error: "Paciente no válido." };
  const ctx = await contextoFirmaRecepcion();
  if (!ctx) return { ok: false, error: "No tienes permiso para hacer firmar consentimientos." };
  const datos = await cargarConsentimientosRecepcion(ctx, patientId);
  return datos ? { ok: true, datos } : { ok: false, error: "No encontramos al paciente." };
}

export async function firmarConsentimientoRecepcion(patientId: string, entrada: Pick<EntradaConsentimiento, "plantillaId" | "firmante" | "firmaPaciente" | "metodoPaciente"> & { profesionalId: string }): Promise<SalidaRecepcion> {
  if (!UUID.test(patientId)) return { ok: false, error: "Paciente no válido." };
  if (!UUID.test(entrada.profesionalId ?? "")) return { ok: false, error: "Elige el profesional que atiende al paciente." };
  const ctx = await contextoFirmaRecepcion();
  if (!ctx) return { ok: false, error: "No tienes permiso para hacer firmar consentimientos." };
  const r = await firmarEnPantalla(ctx, patientId, { plantillaId: entrada.plantillaId, firmante: entrada.firmante, firmaPaciente: entrada.firmaPaciente, metodoPaciente: entrada.metodoPaciente }, entrada.profesionalId);
  if (!r.ok) return r;
  const datos = await cargarConsentimientosRecepcion(ctx, patientId);
  return datos ? { ok: true, consentimientoId: r.id, datos } : { ok: false, error: "Quedó firmado, pero no pudimos actualizar la lista. Recarga la página." };
}


// ───────── Firma a distancia con PascalSign (el paciente firma en su celular) ─────────

export interface EntradaEnvioFirma {
  plantillaId: string;
  firmante: DatosFirmante;
  /** Correo del paciente: PascalSign le envía un código para confirmar que es él antes de dejarlo firmar. */
  correo: string;
  mensaje?: string;
}

const NO_CONFIGURADO = "La firma a distancia con PascalSign aún no está activada en esta instalación. Mientras tanto, firma en la tableta de la clínica.";

function errorDe(e: unknown): string {
  if (e instanceof ErrorPascalSign) return e.message;
  return "No pudimos completar la operación con PascalSign. Inténtalo de nuevo.";
}

/** Crea el PDF del consentimiento, lo cifra y lo deja en PascalSign para que el paciente lo firme en su celular. Devuelve el enlace a compartir. */
export async function enviarAFirmarPascalSign(patientId: string, entrada: EntradaEnvioFirma): Promise<Salida & { enlace?: string; envioId?: string }> {
  const c = await contexto("consentimientos", patientId, true);
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  const cfg = configPascalSign();
  if (!cfg) return { ok: false, error: NO_CONFIGURADO };
  const correo = (entrada.correo ?? "").trim().toLowerCase();
  if (!CORREO.test(correo)) return { ok: false, error: "Escribe el correo del paciente (PascalSign le envía un código para confirmar que es él)." };
  const mensaje = (entrada.mensaje ?? "").trim().slice(0, 500);
  const arm = await armarConsentimiento(ctx, patientId, entrada.plantillaId, entrada.firmante);
  if (arm.error !== undefined) return { ok: false, error: arm.error };

  const id = randomUUID();
  const carpeta = `${ctx.clinicId}/${patientId}`;
  const rutaOriginal = `${carpeta}/${id}-original.pdf`;
  let base;
  try { base = await construirPdfBase(arm.datosPdf, new Date()); } catch { return { ok: false, error: "No pudimos generar el PDF del consentimiento." }; }
  if (!(await subir(ctx, rutaOriginal, base.bytes, "application/pdf"))) return { ok: false, error: "No pudimos guardar el documento. Revisa tu conexión e inténtalo de nuevo." };

  let envio;
  try {
    envio = await crearEnvio(cfg, {
      pdf: base.bytes, nombreDocumento: arm.datosPdf.nombreArchivo, remitenteNombre: arm.datosPdf.clinica.slice(0, 120), firmanteNombre: arm.firmante.nombre.slice(0, 120),
      firmanteCorreo: correo, mensaje: mensaje || `Consentimiento informado de ${arm.datosPdf.clinica}`, campos: [base.campos.paciente], clinicId: ctx.clinicId,
    });
  } catch (e) {
    return { ok: false, error: errorDe(e) };
  }
  const { error } = await ctx.supabase.from("consent_signature_requests").insert({
    id, clinic_id: ctx.clinicId, patient_id: patientId, template_id: arm.plantilla.id, template_codigo: arm.plantilla.codigo, template_titulo: arm.plantilla.titulo, template_version: arm.plantilla.version,
    texto_snapshot: arm.texto, firmante_tipo: arm.firmante.tipo, firmante_nombre: arm.firmante.nombre, firmante_documento: arm.firmante.documento, firmante_parentesco: arm.firmante.parentesco, firmante_motivo_menor: arm.motivoMenor,
    firmante_correo: correo, pdf_original_path: rutaOriginal, pdf_original_sha256: base.sha256, pascalsign_id: envio.pascalsignId,
    clave_cifrada: sellar(envio.clave, cfg.claveLocal), token_cifrado: sellar(envio.tokenSeguimiento, cfg.claveLocal), vence_en: envio.venceEn,
  });
  if (error) {
    // Sin registro en la clínica no se puede dar seguimiento: se cancela en PascalSign para no dejar un enlace vivo.
    await cancelarEnvio(cfg, envio.pascalsignId, envio.tokenSeguimiento).catch(() => undefined);
    return { ok: false, error: mensajeDeBase(error) };
  }
  return { ok: true, envioId: id, enlace: envio.enlaceFirma, datos: await cargarHistoria(ctx, patientId) };
}

async function cargarEnvio(ctx: ContextoHistoria, patientId: string, envioId: string) {
  if (!UUID.test(envioId)) return null;
  const { data } = await ctx.supabase.from("consent_signature_requests").select("*").eq("id", envioId).eq("patient_id", patientId).maybeSingle();
  return data as Record<string, unknown> | null;
}

/** Vuelve a dar el enlace de firma de un envío pendiente (para reenviarlo por WhatsApp). */
export async function enlaceDeEnvio(patientId: string, envioId: string): Promise<{ ok: true; enlace: string } | { ok: false; error: string }> {
  const c = await contexto("consentimientos", patientId, true);
  if ("error" in c) return { ok: false, error: c.error };
  const cfg = configPascalSign();
  if (!cfg) return { ok: false, error: NO_CONFIGURADO };
  const e = await cargarEnvio(c.ctx, patientId, envioId);
  if (!e) return { ok: false, error: "No encontramos ese envío." };
  if (e.estado !== "enviada") return { ok: false, error: "Ese envío ya no está pendiente de firma." };
  try {
    return { ok: true, enlace: enlaceDeFirma(cfg, e.pascalsign_id as string, abrir(e.clave_cifrada as string, cfg.claveLocal)) };
  } catch (x) {
    return { ok: false, error: errorDe(x) };
  }
}

/**
 * Consulta a PascalSign si el paciente ya firmó. Si firmó, baja el PDF firmado, comprueba su SHA-256, lo guarda en el bucket
 * privado y crea el consentimiento inmutable (con el hash y el correo verificado por PascalSign).
 */
export async function revisarEnvioFirma(patientId: string, envioId: string): Promise<Salida & { importado?: boolean; consentimientoId?: string }> {
  const c = await contexto("consentimientos", patientId, true);
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  const cfg = configPascalSign();
  if (!cfg) return { ok: false, error: NO_CONFIGURADO };
  const e = await cargarEnvio(ctx, patientId, envioId);
  if (!e) return { ok: false, error: "No encontramos ese envío." };
  if (e.estado === "importada" || e.estado === "cancelada" || e.estado === "vencida") return { ok: true, datos: await cargarHistoria(ctx, patientId) };

  try {
    const token = abrir(e.token_cifrado as string, cfg.claveLocal);
    const est = await estadoEnvio(cfg, e.pascalsign_id as string, token);
    const marcar = (estado: string) => ctx.supabase.from("consent_signature_requests").update({ estado, estado_revisado_en: new Date().toISOString() }).eq("id", envioId);
    if (est.estado === "vencida" || est.estado === "cancelada") {
      await marcar(est.estado);
      return { ok: true, datos: await cargarHistoria(ctx, patientId) };
    }
    if (est.estado === "pendiente") {
      await marcar("enviada");
      return { ok: true, datos: await cargarHistoria(ctx, patientId) };
    }
    // Firmada: se importa.
    await marcar("firmada");
    const firmado = await traerFirmado(est, abrir(e.clave_cifrada as string, cfg.claveLocal));
    const leido = await leerPdf(firmado.bytes);
    if (!leido) return { ok: false, error: "PascalSign devolvió un archivo que no es un PDF válido. No se importó." };
    const { data: rid } = await ctx.supabase.rpc("open_clinical_record", { p_patient: patientId });
    if (!rid) return { ok: false, error: "No pudimos abrir la historia clínica." };
    const id = randomUUID();
    const rutaPdf = `${ctx.clinicId}/${patientId}/${id}-pascalsign.pdf`;
    if (!(await subir(ctx, rutaPdf, firmado.bytes, "application/pdf"))) return { ok: false, error: "No pudimos guardar el documento firmado. Inténtalo de nuevo." };
    const { error } = await ctx.supabase.from("patient_consents").insert({
      id, clinic_id: ctx.clinicId, patient_id: patientId, record_id: rid as string, template_id: e.template_id, template_codigo: e.template_codigo, template_titulo: e.template_titulo, template_version: e.template_version,
      texto_snapshot: e.texto_snapshot, firmante_tipo: e.firmante_tipo, firmante_nombre: e.firmante_nombre, firmante_documento: e.firmante_documento, firmante_parentesco: e.firmante_parentesco, firmante_motivo_menor: e.firmante_motivo_menor,
      firma_paciente_path: null, firma_paciente_sha256: null, firma_profesional_path: null, firma_profesional_sha256: null,
      firma_origen: "pascalsign_remoto", firma_metodo: null, pdf_path: rutaPdf, pdf_sha256: firmado.sha256, pdf_original_sha256: e.pdf_original_sha256,
      pascalsign_solicitud_id: e.pascalsign_id, pascalsign_correo: e.firmante_correo, pascalsign_verificado_en: est.verificadoEn,
    });
    if (error) return { ok: false, error: error.code === "23505" ? "Ese consentimiento ya fue importado." : mensajeDeBase(error) };
    await ctx.supabase.from("consent_signature_requests").update({ estado: "importada", consent_id: id, estado_revisado_en: new Date().toISOString() }).eq("id", envioId);
    return { ok: true, importado: true, consentimientoId: id, datos: await cargarHistoria(ctx, patientId) };
  } catch (x) {
    return { ok: false, error: errorDe(x) };
  }
}

/** Cancela un envío pendiente: el enlace deja de funcionar y PascalSign borra el documento cifrado. */
export async function cancelarEnvioFirma(patientId: string, envioId: string): Promise<Salida> {
  const c = await contexto("consentimientos", patientId, true);
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  const cfg = configPascalSign();
  if (!cfg) return { ok: false, error: NO_CONFIGURADO };
  const e = await cargarEnvio(ctx, patientId, envioId);
  if (!e) return { ok: false, error: "No encontramos ese envío." };
  if (e.estado !== "enviada") return { ok: false, error: "Solo se cancela un envío que sigue pendiente." };
  try {
    await cancelarEnvio(cfg, e.pascalsign_id as string, abrir(e.token_cifrado as string, cfg.claveLocal));
  } catch (x) {
    return { ok: false, error: errorDe(x) };
  }
  const { error } = await ctx.supabase.from("consent_signature_requests").update({ estado: "cancelada", estado_revisado_en: new Date().toISOString() }).eq("id", envioId);
  if (error) return { ok: false, error: mensajeDeBase(error) };
  return { ok: true, datos: await cargarHistoria(ctx, patientId) };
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
