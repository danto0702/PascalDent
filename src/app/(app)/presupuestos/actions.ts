"use server";

import { randomUUID } from "node:crypto";
import { conLlave } from "@/lib/envio";
import { leerFirmaPng, validarFirmante, type DatosFirmante } from "@/lib/historia/consentimiento";
import { TIPO_DOCUMENTO_LABEL } from "@/lib/pacientes/constantes";
import { obtenerPaciente } from "@/lib/pacientes/data.server";
import { documentoLegible, nombreCompleto } from "@/lib/pacientes/formato";
import { cargarMembrete } from "@/lib/membrete/data.server";
import { construirPdfBase, firmarPdf, type DatosConsentimientoPdf, type MetodoFirma } from "@/lib/pascalsign/pdf";
import { validarMotivo } from "@/lib/historia/entrada";
import { mensajeDeBasePresupuesto } from "@/lib/presupuestos/errores";
import type { DatosPresupuestos } from "@/lib/presupuestos/datos";
import {
  cargarConvenioPaciente, cargarConvenios, cargarNombreClinica, cargarPlan, cargarPlanesPaciente, cargarProfesionales, cargarServicios, cargarTratamientosOdontograma,
  contextoPresupuestos, type ContextoPresupuestos,
} from "@/lib/presupuestos/data.server";
import { elegirFirma } from "@/lib/presupuestos/firmas";
import { bajarFirma, cargarFirmas } from "@/lib/presupuestos/firmas.server";
import { tituloPlan, textoAceptacion } from "@/lib/presupuestos/resumen";
import type { EstadoPlan, Resultado } from "@/lib/presupuestos/tipos";

// Todo pasa por el cliente con la sesión del usuario: la base aplica RLS, valida roles, features y estados, y calcula el dinero.
// Aquí solo se valida la forma del pedido y se arma lo que la base necesita. Nada de totales viene del navegador.

const SIN_SESION = "Tu sesión terminó o tu cuenta no pertenece a una clínica. Vuelve a entrar.";
const SIN_PERMISO = "No tienes permiso para esto en presupuestos, o el módulo está apagado en tu clínica.";
const UUID = /^[0-9a-f-]{36}$/i;
const BUCKET = "pascaldent-presupuestos";

type Salida = Resultado<{ datos: DatosPresupuestos }>;

async function contexto(patientId: string | null, nivel: "leer" | "crear" | "ejecutar"): Promise<{ ctx: ContextoPresupuestos } | { error: string }> {
  if (patientId !== null && !UUID.test(patientId)) return { error: "Paciente no válido." };
  const ctx = await contextoPresupuestos();
  if (!ctx) return { error: SIN_SESION };
  const ok = nivel === "leer" ? ctx.acceso.puedeLeer : nivel === "crear" ? ctx.acceso.puedeCrear : ctx.acceso.puedeEjecutar;
  if (!ok) return { error: SIN_PERMISO };
  return { ctx };
}

export async function armarDatos(ctx: ContextoPresupuestos, patientId: string): Promise<DatosPresupuestos | null> {
  const paciente = await obtenerPaciente(ctx.supabase, patientId);
  if (!paciente) return null;
  const [planes, servicios, conv, convenioPaciente, profesionales, clinica, tratamientosOdonto] = await Promise.all([
    cargarPlanesPaciente(ctx, patientId), cargarServicios(ctx, true), cargarConvenios(ctx), cargarConvenioPaciente(ctx, patientId),
    cargarProfesionales(ctx), cargarNombreClinica(ctx), cargarTratamientosOdontograma(ctx, patientId),
  ]);
  return {
    planes, servicios, convenios: conv.convenios, preciosConvenio: conv.precios, convenioPaciente, profesionales, clinica, acceso: ctx.acceso,
    paciente: { nombre: nombreCompleto(paciente), telefono: paciente.telefono_movil, documento: `${TIPO_DOCUMENTO_LABEL[paciente.tipo_documento]} ${documentoLegible(paciente.numero_documento)}` },
    tratamientosOdonto, puedeTraerOdonto: ctx.historia.puedeLeer && ctx.historia.odontograma,
  };
}

async function respuesta(ctx: ContextoPresupuestos, patientId: string): Promise<Salida> {
  const datos = await armarDatos(ctx, patientId);
  return datos ? { ok: true, datos } : { ok: false, error: "No encontramos al paciente." };
}

/** Abre la pestaña: carga presupuestos, catálogo y convenios. */
export async function abrirPresupuestos(patientId: string): Promise<Salida> {
  const c = await contexto(patientId, "leer");
  if ("error" in c) return { ok: false, error: c.error };
  return respuesta(c.ctx, patientId);
}

export interface ItemEntrada {
  service_id: string;
  cantidad: number;
  diente?: number | null;
  superficie?: string | null;
  desc_tipo?: "porcentaje" | "valor" | null;
  /** Porcentaje (hasta 2 decimales) o pesos enteros, según desc_tipo. */
  desc_valor?: number | null;
  origen_odontograma_id?: string | null;
}

export interface PresupuestoEntrada {
  agreement_id?: string | null;
  professional_id?: string | null;
  vigencia_hasta?: string | null;
  notas?: string | null;
  items: ItemEntrada[];
}

const DIENTE = /^(1[1-8]|2[1-8]|3[1-8]|4[1-8]|5[1-5]|6[1-5]|7[1-5]|8[1-5])$/;

function limpiarItems(items: ItemEntrada[]): { ok: true; items: Array<Record<string, unknown>> } | { ok: false; error: string } {
  if (!Array.isArray(items) || !items.length) return { ok: false, error: "Agrega al menos un servicio." };
  if (items.length > 200) return { ok: false, error: "Un presupuesto admite hasta 200 ítems por vez." };
  const salida: Array<Record<string, unknown>> = [];
  for (const i of items) {
    if (!UUID.test(i.service_id ?? "")) return { ok: false, error: "Hay un servicio no válido." };
    const cantidad = Number(i.cantidad);
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 999) return { ok: false, error: "La cantidad va de 1 a 999." };
    if (i.diente != null && !DIENTE.test(String(i.diente))) return { ok: false, error: "El diente no es válido (numeración FDI, por ejemplo 16 o 55)." };
    if (i.superficie != null && !["V", "L", "M", "D", "O"].includes(i.superficie)) return { ok: false, error: "La superficie no es válida." };
    if ((i.desc_tipo == null) !== (i.desc_valor == null)) return { ok: false, error: "Completa el tipo y el valor del descuento." };
    if (i.desc_tipo != null && !["porcentaje", "valor"].includes(i.desc_tipo)) return { ok: false, error: "El tipo de descuento no es válido." };
    if (i.desc_valor != null && (!Number.isFinite(Number(i.desc_valor)) || Number(i.desc_valor) < 0)) return { ok: false, error: "El descuento no es válido." };
    if (i.origen_odontograma_id != null && !UUID.test(i.origen_odontograma_id)) return { ok: false, error: "El tratamiento del odontograma no es válido." };
    salida.push({ service_id: i.service_id, cantidad, diente: i.diente ?? null, superficie: i.superficie ?? null, desc_tipo: i.desc_tipo ?? null, desc_valor: i.desc_valor ?? null, origen_odontograma_id: i.origen_odontograma_id ?? null });
  }
  return { ok: true, items: salida };
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export async function crearPresupuesto(patientId: string, entrada: PresupuestoEntrada, llave?: string): Promise<Salida & { planId?: string }> {
  const c = await contexto(patientId, "crear");
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  const items = limpiarItems(entrada.items);
  if (!items.ok) return { ok: false, error: items.error };
  if (entrada.agreement_id && !UUID.test(entrada.agreement_id)) return { ok: false, error: "Convenio no válido." };
  if (entrada.professional_id && !UUID.test(entrada.professional_id)) return { ok: false, error: "Profesional no válido." };
  if (entrada.vigencia_hasta && !FECHA.test(entrada.vigencia_hasta)) return { ok: false, error: "La vigencia no es una fecha válida." };
  if ((entrada.notas ?? "").length > 2000) return { ok: false, error: "Las notas admiten hasta 2000 caracteres." };
  const { data, error } = await ctx.supabase.rpc("create_treatment_plan", {
    p_patient: patientId,
    p_datos: conLlave({ agreement_id: entrada.agreement_id ?? null, professional_id: entrada.professional_id ?? null, vigencia_hasta: entrada.vigencia_hasta ?? null, notas: entrada.notas ?? null, items: items.items }, llave),
  });
  if (error) return { ok: false, error: mensajeDeBasePresupuesto(error) };
  const r = await respuesta(ctx, patientId);
  return r.ok ? { ...r, planId: data as string } : r;
}

export async function agregarItems(patientId: string, planId: string, items: ItemEntrada[]): Promise<Salida> {
  const c = await contexto(patientId, "crear");
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(planId)) return { ok: false, error: "Presupuesto no válido." };
  const limpios = limpiarItems(items);
  if (!limpios.ok) return { ok: false, error: limpios.error };
  const { error } = await c.ctx.supabase.rpc("add_plan_items", { p_plan: planId, p_items: limpios.items });
  if (error) return { ok: false, error: mensajeDeBasePresupuesto(error) };
  return respuesta(c.ctx, patientId);
}

export async function actualizarItem(patientId: string, itemId: string, cambios: { cantidad?: number; desc_tipo?: "porcentaje" | "valor" | null; desc_valor?: number | null; diente?: number | null; superficie?: string | null }): Promise<Salida> {
  const c = await contexto(patientId, "crear");
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(itemId)) return { ok: false, error: "Ítem no válido." };
  const v = limpiarItems([{ service_id: itemId, cantidad: cambios.cantidad ?? 1, diente: cambios.diente, superficie: cambios.superficie, desc_tipo: cambios.desc_tipo, desc_valor: cambios.desc_valor }]);
  if (!v.ok) return { ok: false, error: v.error };
  const { service_id: _s, origen_odontograma_id: _o, ...resto } = v.items[0];
  void _s; void _o;
  const { error } = await c.ctx.supabase.rpc("update_plan_item", { p_item: itemId, p_datos: resto });
  if (error) return { ok: false, error: mensajeDeBasePresupuesto(error) };
  return respuesta(c.ctx, patientId);
}

export async function anularItem(patientId: string, itemId: string, motivo: string): Promise<Salida> {
  const c = await contexto(patientId, "crear");
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(itemId)) return { ok: false, error: "Ítem no válido." };
  const { error } = await c.ctx.supabase.rpc("void_plan_item", { p_item: itemId, p_motivo: motivo?.trim() || null });
  if (error) return { ok: false, error: mensajeDeBasePresupuesto(error) };
  return respuesta(c.ctx, patientId);
}

export async function marcarRealizado(patientId: string, itemId: string): Promise<Salida> {
  const c = await contexto(patientId, "ejecutar");
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(itemId)) return { ok: false, error: "Ítem no válido." };
  const { error } = await c.ctx.supabase.rpc("mark_plan_item_done", { p_item: itemId });
  if (error) return { ok: false, error: mensajeDeBasePresupuesto(error) };
  return respuesta(c.ctx, patientId);
}

export async function actualizarPresupuesto(patientId: string, planId: string, cambios: { notas?: string | null; vigencia_hasta?: string; professional_id?: string | null }): Promise<Salida> {
  const c = await contexto(patientId, "crear");
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(planId)) return { ok: false, error: "Presupuesto no válido." };
  if (cambios.vigencia_hasta !== undefined && !FECHA.test(cambios.vigencia_hasta)) return { ok: false, error: "La vigencia no es una fecha válida." };
  if (cambios.professional_id && !UUID.test(cambios.professional_id)) return { ok: false, error: "Profesional no válido." };
  if ((cambios.notas ?? "").length > 2000) return { ok: false, error: "Las notas admiten hasta 2000 caracteres." };
  const { error } = await c.ctx.supabase.rpc("update_treatment_plan", { p_plan: planId, p_datos: cambios });
  if (error) return { ok: false, error: mensajeDeBasePresupuesto(error) };
  return respuesta(c.ctx, patientId);
}

/** Cambia el estado (presentar, rechazar, volver a borrador, en curso, terminado, anular con motivo). Aceptar tiene su propia acción. */
export async function cambiarEstadoPresupuesto(patientId: string, planId: string, estado: Exclude<EstadoPlan, "aceptado" | "vencido">, motivo?: string): Promise<Salida> {
  const c = await contexto(patientId, estado === "en_curso" || estado === "terminado" ? "ejecutar" : "crear");
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(planId)) return { ok: false, error: "Presupuesto no válido." };
  if (estado === "anulado") {
    const falla = validarMotivo(motivo ?? "");
    if (falla) return { ok: false, error: falla };
  }
  const { error } = await c.ctx.supabase.rpc("set_plan_status", { p_plan: planId, p_estado: estado, p_motivo: motivo?.trim() || null });
  if (error) return { ok: false, error: mensajeDeBasePresupuesto(error) };
  return respuesta(c.ctx, patientId);
}

export async function crearVersion(patientId: string, planId: string): Promise<Salida & { planId?: string }> {
  const c = await contexto(patientId, "crear");
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(planId)) return { ok: false, error: "Presupuesto no válido." };
  const { data, error } = await c.ctx.supabase.rpc("new_plan_version", { p_plan: planId });
  if (error) return { ok: false, error: mensajeDeBasePresupuesto(error) };
  const r = await respuesta(c.ctx, patientId);
  return r.ok ? { ...r, planId: data as string } : r;
}

export async function asignarConvenioPaciente(patientId: string, agreementId: string | null, numeroAfiliado: string): Promise<Salida> {
  const c = await contexto(patientId, "crear");
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  if (!ctx.acceso.convenios) return { ok: false, error: "Los convenios no están disponibles para tu usuario." };
  if ((numeroAfiliado ?? "").length > 40) return { ok: false, error: "El número de afiliado admite hasta 40 caracteres." };
  if (agreementId === null) {
    const { error } = await ctx.supabase.from("patient_agreements").delete().eq("patient_id", patientId);
    if (error) return { ok: false, error: mensajeDeBasePresupuesto(error) };
  } else {
    if (!UUID.test(agreementId)) return { ok: false, error: "Convenio no válido." };
    const { error } = await ctx.supabase.from("patient_agreements").upsert({ clinic_id: ctx.clinicId, patient_id: patientId, agreement_id: agreementId, numero_afiliado: numeroAfiliado.trim() || null }, { onConflict: "patient_id" });
    if (error) return { ok: false, error: mensajeDeBasePresupuesto(error) };
  }
  return respuesta(ctx, patientId);
}

// ───────── Aceptación (con firma opcional en la pantalla de la clínica) ─────────

export interface EntradaAceptacion {
  /** PNG en data URL del recuadro de PascalSign. Si no hay, se acepta sin firma. */
  firma?: string | null;
  metodo?: MetodoFirma;
  /** Quien firma o quien acepta. Obligatorio con firma; opcional sin firma. */
  firmante?: DatosFirmante | null;
}

const METODOS: readonly MetodoFirma[] = ["dibujada", "escrita"];

export async function aceptarPresupuesto(patientId: string, planId: string, entrada: EntradaAceptacion): Promise<Salida> {
  const c = await contexto(patientId, "crear");
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  if (!UUID.test(planId)) return { ok: false, error: "Presupuesto no válido." };
  const plan = await cargarPlan(ctx, patientId, planId);
  if (!plan) return { ok: false, error: "No encontramos el presupuesto." };
  if (plan.estado !== "borrador" && plan.estado !== "presentado") return { ok: false, error: "Este presupuesto ya no se puede aceptar." };
  const paciente = await obtenerPaciente(ctx.supabase, patientId);
  if (!paciente) return { ok: false, error: "No encontramos al paciente." };
  const { data: hash, error: errHash } = await ctx.supabase.rpc("plan_content_hash", { p_plan: planId });
  if (errHash || typeof hash !== "string") return { ok: false, error: mensajeDeBasePresupuesto(errHash ?? {}) };

  const datos: Record<string, unknown> = { hash_esperado: hash, con_firma: false };
  const quiere = !!entrada.firma;
  const firmante = entrada.firmante ? validarFirmante(entrada.firmante) : null;
  if (quiere && (!firmante || !firmante.ok)) return { ok: false, error: firmante && !firmante.ok ? firmante.error : "Indica quién firma." };
  if (!quiere && entrada.firmante && (entrada.firmante.nombre ?? "").trim() && firmante?.ok) {
    Object.assign(datos, { firmante_tipo: firmante.datos.tipo, firmante_nombre: firmante.datos.nombre, firmante_documento: firmante.datos.documento, firmante_parentesco: firmante.datos.parentesco });
  }

  if (quiere && firmante?.ok) {
    const png = leerFirmaPng(entrada.firma, "La firma del paciente");
    if (!png.ok) return { ok: false, error: png.error };
    const metodo: MetodoFirma = (METODOS as readonly unknown[]).includes(entrada.metodo) ? (entrada.metodo as MetodoFirma) : "dibujada";
    const membrete = await cargarMembrete(ctx.supabase, ctx.clinicId);
    const { modo, firmas } = await cargarFirmas(ctx);
    const elegida = elegirFirma(modo, firmas, plan.professional_id);
    const guardada = await bajarFirma(ctx, elegida);
    if (elegida && !guardada) return { ok: false, error: "No pudimos cargar la firma guardada de la clínica. Revisa tu conexión e inténtalo de nuevo." };
    const documento = `${TIPO_DOCUMENTO_LABEL[paciente.tipo_documento]} ${documentoLegible(paciente.numero_documento)}`;
    const datosPdf: DatosConsentimientoPdf = {
      clinica: membrete.clinica, membrete, titulo: `Aceptación del ${tituloPlan(plan).toLowerCase()}`, version: plan.version, pacienteNombre: nombreCompleto(paciente), pacienteDocumento: documento,
      firmante: firmante.datos, profesionalNombre: guardada?.nombre ?? plan.profesional_nombre, profesionalRegistro: null,
      texto: textoAceptacion({ clinica: membrete.clinica, paciente: firmante.datos.tipo === "paciente" ? firmante.datos.nombre : nombreCompleto(paciente), documento: firmante.datos.tipo === "paciente" ? firmante.datos.documento : documento, plan, items: plan.items }),
      nombreArchivo: `presupuesto-${plan.numero}-v${plan.version}-${paciente.numero_documento}.pdf`,
      tipoDocumento: "Aceptación de presupuesto", rotuloProfesional: guardada ? (guardada.cargo ?? (guardada.professional_id ? "Profesional responsable" : "Por la clínica")) : "Profesional responsable",
    };
    const instante = new Date();
    let pdf;
    let original;
    try {
      original = await construirPdfBase(datosPdf, instante);
      pdf = await firmarPdf(original, datosPdf, [{ rol: "paciente", png: png.bytes, metodo, id: randomUUID(), nombre: firmante.datos.nombre },
        ...(guardada ? [{ rol: "profesional" as const, png: guardada.png, metodo: "predefinida" as const, id: guardada.id, nombre: guardada.nombre }] : [])], instante);
    } catch {
      return { ok: false, error: "No pudimos generar el PDF de la aceptación. Revisa que la firma sea una imagen válida e inténtalo de nuevo." };
    }
    // Los archivos se suben primero (bucket privado propio, carpeta de la clínica). Si la aceptación falla, el archivo huérfano
    // queda inofensivo: nadie lo referencia y el bucket no permite borrar.
    const carpeta = `${ctx.clinicId}/${patientId}`;
    const id = randomUUID();
    const rutaFirma = `${carpeta}/${id}-firma.png`;
    const rutaPdf = `${carpeta}/${id}-presupuesto.pdf`;
    for (const [ruta, bytes, tipo] of [[rutaFirma, png.bytes, "image/png"], [rutaPdf, pdf.bytes, "application/pdf"]] as const) {
      const { error } = await ctx.supabase.storage.from(BUCKET).upload(ruta, bytes, { contentType: tipo, upsert: false });
      if (error) return { ok: false, error: "No pudimos guardar la firma. Revisa tu conexión e inténtalo de nuevo." };
    }
    Object.assign(datos, {
      con_firma: true, firmante_tipo: firmante.datos.tipo, firmante_nombre: firmante.datos.nombre, firmante_documento: firmante.datos.documento, firmante_parentesco: firmante.datos.parentesco,
      firma_metodo: metodo, firma_path: rutaFirma, firma_sha256: png.sha256, pdf_path: rutaPdf, pdf_sha256: pdf.sha256, pdf_original_sha256: pdf.originalSha256,
    });
  }

  const { error } = await ctx.supabase.rpc("accept_treatment_plan", { p_plan: planId, p_datos: datos });
  if (error) return { ok: false, error: mensajeDeBasePresupuesto(error) };
  return respuesta(ctx, patientId);
}
