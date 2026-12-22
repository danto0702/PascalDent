"use server";

import { obtenerPaciente } from "@/lib/pacientes/data.server";
import { nombreCompleto } from "@/lib/pacientes/formato";
import { parsearPesos } from "@/lib/presupuestos/dinero";
import {
  BUCKET_COBROS, buscarRecibos, cargarCajaAbierta, cargarCuenta, cargarCuentasCobro, cargarEncabezado, cargarMedios, cargarPorVerificar, cargarRecibo, cargarReporte, contextoCobros, firmarArchivosCobro, type ContextoCobros,
} from "@/lib/cobros/data.server";
import { esRutaComprobante, RUTA_COMPROBANTE, validarArchivo } from "@/lib/cobros/cuentas";
import { mensajeDeBaseCobros } from "@/lib/cobros/errores";
import type { AvisosAbono, DatosCuenta, FilaRecaudo, PagoPorVerificar, Recibo, Resultado } from "@/lib/cobros/tipos";

// Todo pasa por el cliente con la sesión del usuario: la base aplica RLS, valida roles, features y estados, y calcula el dinero.
// Aquí solo se valida la forma del pedido. Nada de saldos ni totales viene del navegador.

const SIN_SESION = "Tu sesión terminó o tu cuenta no pertenece a una clínica. Vuelve a entrar.";
const SIN_PERMISO = "No tienes permiso para esto en caja y cobros, o el módulo está apagado en tu clínica.";
const UUID = /^[0-9a-f-]{36}$/i;
const LLAVE = /^[A-Za-z0-9_-]{8,80}$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

type Nivel = "ver" | "cobrar" | "anular" | "reporte" | "cuentas" | "verificar";
async function contexto(nivel: Nivel): Promise<{ ctx: ContextoCobros } | { error: string }> {
  const ctx = await contextoCobros();
  if (!ctx) return { error: SIN_SESION };
  const a = ctx.acceso;
  const ok = nivel === "ver" ? a.puedeVer : nivel === "cobrar" ? a.puedeCobrar : nivel === "anular" ? a.puedeAnular : nivel === "cuentas" ? a.puedeUsarCuentas : nivel === "verificar" ? a.puedeVerificar : a.puedeReporte;
  return ok ? { ctx } : { error: SIN_PERMISO };
}

async function armarCuenta(ctx: ContextoCobros, patientId: string): Promise<Resultado<{ datos: DatosCuenta }>> {
  if (!UUID.test(patientId)) return { ok: false, error: "Paciente no válido." };
  const paciente = await obtenerPaciente(ctx.supabase, patientId);
  if (!paciente) return { ok: false, error: "No encontramos al paciente." };
  const [cuenta, medios, caja, enc, cuentas] = await Promise.all([cargarCuenta(ctx, patientId), cargarMedios(ctx), cargarCajaAbierta(ctx), cargarEncabezado(ctx), cargarCuentasCobro(ctx, { soloActivas: true })]);
  if (!cuenta) return { ok: false, error: "No pudimos cargar la cuenta del paciente." };
  return {
    ok: true,
    datos: {
      cuenta, medios, caja: caja ? { id: caja.id, abierta_en: caja.abierta_en } : null,
      paciente: { nombre: nombreCompleto(paciente), telefono: paciente.telefono_movil }, clinica: enc.clinica,
      puedeCobrar: ctx.acceso.puedeCobrar, puedeAnular: ctx.acceso.puedeAnular, flexibles: ctx.acceso.flexibles,
      cuentas, puedeVerificar: ctx.acceso.puedeVerificar, puedeConfigurarCuentas: ctx.acceso.puedeConfigurarCuentas,
    },
  };
}

/** Abre la pestaña «Cuenta» de la ficha. */
export async function abrirCuenta(patientId: string): Promise<Resultado<{ datos: DatosCuenta }>> {
  const c = await contexto("ver");
  if ("error" in c) return { ok: false, error: c.error };
  return armarCuenta(c.ctx, patientId);
}

function pesos(v: unknown): number | null {
  return typeof v === "number" ? (Number.isSafeInteger(v) && v > 0 ? v : null) : parsearPesos(v as string);
}

export interface MedioEntrada {
  medio: string;
  monto: number;
  referencia?: string | null;
  /** Cuenta de cobro usada (la base exige que sea activa, de la clínica y del medio). */
  cuenta_id?: string | null;
  /** Ruta del comprobante subido con subirComprobante. */
  comprobante_path?: string | null;
  /** «Ya llegó el dinero»: solo cuenta si quien cobra es owner, admin o caja; si no, queda por verificar. */
  verificado?: boolean;
}
export interface AbonoEntrada {
  /** Llave del envío (una por formulario abierto): un doble toque no cobra dos veces. */
  llave: string;
  medios: MedioEntrada[];
  /** null = reparto automático; [] = todo a saldo a favor (anticipo); lista = reparto manual. */
  reparto?: Array<{ item_id: string; monto: number }> | null;
  plan_id?: string | null;
  nota?: string | null;
}

/** Registra un abono: siempre genera un recibo. Devuelve la cuenta actualizada y el recibo. */
export async function registrarAbono(patientId: string, e: AbonoEntrada): Promise<Resultado<{ datos: DatosCuenta; recibo: Recibo; repetido: boolean; avisos: AvisosAbono }>> {
  const c = await contexto("cobrar");
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  if (!UUID.test(patientId)) return { ok: false, error: "Paciente no válido." };
  if (!LLAVE.test(e.llave ?? "")) return { ok: false, error: "No pudimos validar el envío. Recarga la página e intenta de nuevo." };
  if (!Array.isArray(e.medios) || e.medios.length < 1 || e.medios.length > 8) return { ok: false, error: "Indica el medio de pago y el valor." };
  const medios: Array<Record<string, unknown>> = [];
  for (const m of e.medios) {
    const monto = pesos(m.monto);
    if (!monto) return { ok: false, error: "El valor de cada medio debe ser un número entero en pesos, mayor que cero." };
    if (!/^[a-z][a-z0-9_]{1,30}$/.test(m.medio ?? "")) return { ok: false, error: "Elige un medio de pago." };
    if ((m.referencia ?? "").length > 60) return { ok: false, error: "La referencia admite hasta 60 caracteres." };
    const fila: Record<string, unknown> = { medio: m.medio, monto, referencia: (m.referencia ?? "").trim() || null };
    if (m.cuenta_id) {
      if (!UUID.test(m.cuenta_id)) return { ok: false, error: "Cuenta de cobro no válida." };
      fila.cuenta_id = m.cuenta_id;
    }
    if (m.comprobante_path) {
      if (!esRutaComprobante(m.comprobante_path, ctx.clinicId)) return { ok: false, error: "El comprobante no es válido. Súbelo de nuevo." };
      fila.comprobante_path = m.comprobante_path;
    }
    if (m.verificado === true) fila.verificado = true;
    medios.push(fila);
  }
  let reparto: Array<Record<string, unknown>> | null = null;
  if (e.reparto) {
    if (!Array.isArray(e.reparto) || e.reparto.length > 200) return { ok: false, error: "El reparto no es válido." };
    reparto = [];
    for (const r of e.reparto) {
      const monto = pesos(r.monto);
      if (!UUID.test(r.item_id ?? "") || !monto) return { ok: false, error: "Cada reparto lleva un ítem y un valor entero mayor que cero." };
      reparto.push({ item_id: r.item_id, monto });
    }
  }
  if (e.plan_id && !UUID.test(e.plan_id)) return { ok: false, error: "Presupuesto no válido." };
  if ((e.nota ?? "").length > 500) return { ok: false, error: "La nota admite hasta 500 caracteres." };
  const { data, error } = await ctx.supabase.rpc("register_payment", {
    p_patient: patientId, p_medios: medios, p_reparto: reparto, p_key: e.llave, p_nota: (e.nota ?? "").trim() || null, p_plan: e.plan_id ?? null,
  });
  if (error) return { ok: false, error: mensajeDeBaseCobros(error) };
  const r = data as { receipt_id: string; repetido: boolean; por_verificar?: number; referencias_repetidas?: AvisosAbono["referenciasRepetidas"] };
  const [recibo, cuenta] = await Promise.all([cargarRecibo(ctx, r.receipt_id), armarCuenta(ctx, patientId)]);
  if (!recibo || !cuenta.ok) return { ok: false, error: "El abono se guardó, pero no pudimos mostrar el recibo. Búscalo en Caja → Recibos." };
  return { ok: true, datos: cuenta.datos, recibo, repetido: r.repetido === true, avisos: { porVerificar: Number(r.por_verificar ?? 0), referenciasRepetidas: r.referencias_repetidas ?? [] } };
}

export async function abrirCajaDesdeCuenta(patientId: string, base: number): Promise<Resultado<{ datos: DatosCuenta }>> {
  const c = await contexto("cobrar");
  if ("error" in c) return { ok: false, error: c.error };
  const v = base === 0 ? 0 : pesos(base);
  if (v === null) return { ok: false, error: "La base debe ser un valor en pesos, sin decimales." };
  const { error } = await c.ctx.supabase.rpc("open_cash_session", { p_base: v });
  if (error && error.hint !== "caja_ya_abierta") return { ok: false, error: mensajeDeBaseCobros(error) };
  return armarCuenta(c.ctx, patientId);
}

/** Aplica el saldo a favor a la deuda (automático o a ítems elegidos). */
export async function aplicarSaldoFavor(patientId: string, reparto: Array<{ item_id: string; monto: number }> | null, monto: number | null): Promise<Resultado<{ datos: DatosCuenta }>> {
  const c = await contexto("cobrar");
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(patientId)) return { ok: false, error: "Paciente no válido." };
  const m = monto === null ? null : pesos(monto);
  if (monto !== null && m === null) return { ok: false, error: "El valor debe ser un entero en pesos, mayor que cero." };
  const { error } = await c.ctx.supabase.rpc("apply_credit", { p_patient: patientId, p_reparto: reparto, p_monto: m });
  if (error) return { ok: false, error: mensajeDeBaseCobros(error) };
  return armarCuenta(c.ctx, patientId);
}

export async function devolverSaldoFavor(patientId: string, e: { llave: string; monto: number; medio: string; motivo: string; referencia?: string | null }): Promise<Resultado<{ datos: DatosCuenta }>> {
  const c = await contexto("anular");
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(patientId) || !LLAVE.test(e.llave ?? "")) return { ok: false, error: "No pudimos validar el envío. Recarga la página e intenta de nuevo." };
  const monto = pesos(e.monto);
  if (!monto) return { ok: false, error: "El valor debe ser un entero en pesos, mayor que cero." };
  if ((e.motivo ?? "").trim().length < 5) return { ok: false, error: "Escribe el motivo (mínimo 5 letras)." };
  const { error } = await c.ctx.supabase.rpc("refund_credit", { p_patient: patientId, p_monto: monto, p_medio: e.medio, p_motivo: e.motivo.trim(), p_key: e.llave, p_referencia: (e.referencia ?? "").trim() || null });
  if (error) return { ok: false, error: mensajeDeBaseCobros(error) };
  return armarCuenta(c.ctx, patientId);
}

export async function anularPago(patientId: string, paymentId: string, motivo: string): Promise<Resultado<{ datos: DatosCuenta }>> {
  const c = await contexto("anular");
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(patientId) || !UUID.test(paymentId)) return { ok: false, error: "Pago no válido." };
  if ((motivo ?? "").trim().length < 5) return { ok: false, error: "Escribe el motivo de la anulación (mínimo 5 letras)." };
  const { error } = await c.ctx.supabase.rpc("void_payment", { p_payment: paymentId, p_motivo: motivo.trim() });
  if (error) return { ok: false, error: mensajeDeBaseCobros(error) };
  return armarCuenta(c.ctx, patientId);
}

export interface CuotasEntrada { cuotas: number; primera: string; periodicidad: "semanal" | "quincenal" | "mensual" }
export async function crearCuotas(patientId: string, planId: string, e: CuotasEntrada): Promise<Resultado<{ datos: DatosCuenta }>> {
  const c = await contexto("cobrar");
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(patientId) || !UUID.test(planId)) return { ok: false, error: "Presupuesto no válido." };
  if (!Number.isInteger(e.cuotas) || e.cuotas < 2 || e.cuotas > 60) return { ok: false, error: "Elige entre 2 y 60 cuotas." };
  if (!FECHA.test(e.primera ?? "")) return { ok: false, error: "Elige la fecha de la primera cuota." };
  if (!["semanal", "quincenal", "mensual"].includes(e.periodicidad)) return { ok: false, error: "Elige la periodicidad." };
  const { error } = await c.ctx.supabase.rpc("create_installments", { p_plan: planId, p_datos: { cuotas: e.cuotas, primera: e.primera, periodicidad: e.periodicidad } });
  if (error) return { ok: false, error: mensajeDeBaseCobros(error) };
  return armarCuenta(c.ctx, patientId);
}

export async function anularCuotas(patientId: string, instId: string, motivo: string): Promise<Resultado<{ datos: DatosCuenta }>> {
  const c = await contexto("cobrar");
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(patientId) || !UUID.test(instId)) return { ok: false, error: "Cronograma no válido." };
  if ((motivo ?? "").trim().length < 5) return { ok: false, error: "Escribe el motivo (mínimo 5 letras)." };
  const { error } = await c.ctx.supabase.rpc("void_installments", { p_inst: instId, p_motivo: motivo.trim() });
  if (error) return { ok: false, error: mensajeDeBaseCobros(error) };
  return armarCuenta(c.ctx, patientId);
}

// ───────── Caja ─────────
export async function abrirCaja(base: number): Promise<Resultado<{ id: string }>> {
  const c = await contexto("cobrar");
  if ("error" in c) return { ok: false, error: c.error };
  const v = base === 0 ? 0 : pesos(base);
  if (v === null) return { ok: false, error: "La base debe ser un valor en pesos, sin decimales." };
  const { data, error } = await c.ctx.supabase.rpc("open_cash_session", { p_base: v });
  if (error) return { ok: false, error: mensajeDeBaseCobros(error) };
  return { ok: true, id: data as string };
}

export async function cerrarCaja(sessionId: string, conteo: number, nota: string): Promise<Resultado<{ diferencia: number; esperado: number }>> {
  const c = await contexto("cobrar");
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(sessionId)) return { ok: false, error: "Caja no válida." };
  const v = conteo === 0 ? 0 : pesos(conteo);
  if (v === null) return { ok: false, error: "El conteo debe ser un valor en pesos, sin decimales." };
  const { data, error } = await c.ctx.supabase.rpc("close_cash_session", { p_session: sessionId, p_conteo: v, p_nota: (nota ?? "").trim() || null });
  if (error) return { ok: false, error: mensajeDeBaseCobros(error) };
  const r = data as { diferencia: number; esperado: number };
  return { ok: true, diferencia: Number(r.diferencia), esperado: Number(r.esperado) };
}

export async function registrarMovimiento(e: { llave: string; tipo: "ingreso" | "egreso"; monto: number; motivo: string; medio: string }): Promise<Resultado<{ id: string }>> {
  const c = await contexto("cobrar");
  if ("error" in c) return { ok: false, error: c.error };
  if (!LLAVE.test(e.llave ?? "")) return { ok: false, error: "No pudimos validar el envío. Recarga la página e intenta de nuevo." };
  if (e.tipo !== "ingreso" && e.tipo !== "egreso") return { ok: false, error: "Elige si es un ingreso o un egreso." };
  const monto = pesos(e.monto);
  if (!monto) return { ok: false, error: "El valor debe ser un entero en pesos, mayor que cero." };
  if ((e.motivo ?? "").trim().length < 5) return { ok: false, error: "Escribe el motivo (mínimo 5 letras)." };
  const { data, error } = await c.ctx.supabase.rpc("add_cash_movement", { p_tipo: e.tipo, p_monto: monto, p_motivo: e.motivo.trim(), p_medio: e.medio || "efectivo", p_key: e.llave });
  if (error) return { ok: false, error: mensajeDeBaseCobros(error) };
  return { ok: true, id: data as string };
}

export async function buscarRecibosAccion(texto: string): Promise<Resultado<{ recibos: Recibo[] }>> {
  const c = await contexto("ver");
  if ("error" in c) return { ok: false, error: c.error };
  return { ok: true, recibos: await buscarRecibos(c.ctx, (texto ?? "").slice(0, 80)) };
}

export async function cargarReporteAccion(e: { desde: string; hasta: string; medio: string | null; usuario: string | null }): Promise<Resultado<{ filas: FilaRecaudo[] }>> {
  const c = await contexto("reporte");
  if ("error" in c) return { ok: false, error: c.error };
  if (!FECHA.test(e.desde) || !FECHA.test(e.hasta)) return { ok: false, error: "Elige las dos fechas del reporte." };
  if (e.medio && !/^[a-z][a-z0-9_]{1,30}$/.test(e.medio)) return { ok: false, error: "Medio no válido." };
  if (e.usuario && !UUID.test(e.usuario)) return { ok: false, error: "Usuario no válido." };
  const r = await cargarReporte(c.ctx, e.desde, e.hasta, e.medio || null, e.usuario || null);
  return r.ok ? { ok: true, filas: r.filas } : { ok: false, error: mensajeDeBaseCobros({ code: r.code, hint: r.hint, message: r.message }) };
}

// ───────── QR y transferencia directa (F3-3a) ─────────
/** Enlace temporal a la imagen del QR de una cuenta (se pide al abrir la pantalla de cobro; el archivo es privado). */
export async function obtenerQrCuenta(cuentaId: string): Promise<Resultado<{ url: string | null }>> {
  const c = await contexto("cuentas");
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(cuentaId ?? "")) return { ok: false, error: "Cuenta no válida." };
  const { data } = await c.ctx.supabase.from("payment_accounts").select("qr_path").eq("id", cuentaId).eq("activa", true).maybeSingle();
  const ruta = (data?.qr_path as string | null | undefined) ?? null;
  if (!ruta) return { ok: true, url: null };
  const urls = await firmarArchivosCobro(c.ctx, [ruta], 600);
  const url = urls.get(ruta) ?? null;
  return url ? { ok: true, url } : { ok: false, error: "No pudimos abrir la imagen del QR. Intenta de nuevo." };
}

/** Sube la foto o PDF del comprobante. Se valida el contenido real del archivo (bytes mágicos), el tamaño (3 MB) y se guarda en la carpeta de la clínica. */
export async function subirComprobante(formData: FormData): Promise<Resultado<{ ruta: string }>> {
  const c = await contexto("cuentas");
  if ("error" in c) return { ok: false, error: c.error };
  const archivo = formData.get("archivo");
  if (!(archivo instanceof File)) return { ok: false, error: "Elige o toma la foto del comprobante." };
  if (archivo.size > 3 * 1024 * 1024) return { ok: false, error: "El archivo pesa más de 3 MB. Toma la foto de nuevo con menos calidad." };
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const v = validarArchivo(bytes, true);
  if (!v.ok) return { ok: false, error: v.error };
  const ruta = RUTA_COMPROBANTE(c.ctx.clinicId, crypto.randomUUID(), v.tipo.ext);
  // Un comprobante que luego no se use queda inofensivo: nadie lo referencia y el bucket no permite borrar.
  const { error } = await c.ctx.supabase.storage.from(BUCKET_COBROS).upload(ruta, bytes, { contentType: v.tipo.mime, upsert: false });
  if (error) return { ok: false, error: "No pudimos guardar el comprobante. Revisa tu conexión e inténtalo de nuevo." };
  return { ok: true, ruta };
}

export interface AvisoReferencia { repetida: boolean; recibo: number | null; veces: number }
/** ¿La referencia ya está en otro pago vigente con el mismo medio? Solo avisa: nunca bloquea. */
export async function consultarReferencia(medio: string, referencia: string): Promise<Resultado<{ aviso: AvisoReferencia }>> {
  const c = await contexto("cobrar");
  if ("error" in c) return { ok: false, error: c.error };
  if (!/^[a-z][a-z0-9_]{1,30}$/.test(medio ?? "") || (referencia ?? "").trim().length < 3 || referencia.length > 60) return { ok: true, aviso: { repetida: false, recibo: null, veces: 0 } };
  const { data, error } = await c.ctx.supabase.rpc("check_reference", { p_medio: medio, p_referencia: referencia });
  if (error) return { ok: false, error: mensajeDeBaseCobros(error) };
  const r = data as { repetida: boolean; recibo: number | null; veces: number };
  return { ok: true, aviso: { repetida: r.repetida === true, recibo: r.recibo === null ? null : Number(r.recibo), veces: Number(r.veces ?? 0) } };
}

export async function cargarPorVerificarAccion(): Promise<Resultado<{ pagos: PagoPorVerificar[] }>> {
  const c = await contexto("verificar");
  if ("error" in c) return { ok: false, error: c.error };
  return { ok: true, pagos: await cargarPorVerificar(c.ctx) };
}

/** «Sí llegó»: confirma que el dinero está en la cuenta. Una sola vía: si no llegó, se anula el pago (dueño o administrador). */
export async function verificarPago(lineId: string): Promise<Resultado<{ pagos: PagoPorVerificar[] }>> {
  const c = await contexto("verificar");
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(lineId ?? "")) return { ok: false, error: "Pago no válido." };
  const { error } = await c.ctx.supabase.rpc("verify_payment_line", { p_line: lineId });
  if (error) return { ok: false, error: mensajeDeBaseCobros(error) };
  return { ok: true, pagos: await cargarPorVerificar(c.ctx) };
}
