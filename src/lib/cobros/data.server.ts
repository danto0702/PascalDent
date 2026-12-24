import "server-only";
import { getSessionState } from "@/lib/auth.server";
import { cargarFilaMembrete, cargarLogo } from "@/lib/membrete/data.server";
import type { Supabase } from "@/lib/pacientes/data.server";
import { calcularAccesoCobros, type AccesoCobros } from "./acceso";
import { COLUMNAS_CUENTA, type CuentaCobro } from "./cuentas";
import type { CuentaPaciente, CuentaPorCobrar, FilaRecaudo, MedioPago, MovimientoCaja, PagoPorVerificar, Recibo, ResumenCaja, SesionCaja } from "./tipos";

export interface ContextoCobros {
  supabase: Supabase;
  userId: string;
  clinicId: string;
  rol: string | null;
  nombre: string | null;
  acceso: AccesoCobros;
}

/** Sesión + clínica + permisos de caja y cobros (rol y features). La base de datos vuelve a exigirlos en cada consulta. */
export async function contextoCobros(): Promise<ContextoCobros | null> {
  const s = await getSessionState();
  const clinicId = s?.profile?.clinic_id;
  if (!s || !clinicId) return null;
  const [caja, presupuestos, flex, reportes, pagoQr] = await Promise.all(
    ["caja", "presupuestos", "cobros_flexibles", "reportes", "pago_qr"].map(async (code) => {
      const { data } = await s.supabase.rpc("feature_enabled", { clinic: clinicId, user: s.user.id, code });
      return data === true;
    }),
  );
  const rol = s.profile?.roleCode ?? null;
  return { supabase: s.supabase, userId: s.user.id, clinicId, rol, nombre: s.profile?.full_name ?? null, acceso: calcularAccesoCobros(rol, { caja, presupuestos, cobros_flexibles: flex, reportes, pago_qr: pagoQr }) };
}

const n = (v: unknown): number => Number(v ?? 0);

export async function cargarMedios(ctx: ContextoCobros): Promise<MedioPago[]> {
  const { data } = await ctx.supabase.from("payment_methods").select("code, nombre, es_efectivo, requiere_referencia, requiere_verificacion, orden").eq("activo", true).order("orden");
  return ((data ?? []) as MedioPago[]).map((m) => ({ ...m, orden: n(m.orden) }));
}

export async function cargarCuenta(ctx: ContextoCobros, patientId: string): Promise<CuentaPaciente | null> {
  const { data, error } = await ctx.supabase.rpc("patient_account", { p_patient: patientId });
  if (error || !data) return null;
  return data as CuentaPaciente;
}

/** La caja abierta del usuario (una por usuario). */
export async function cargarCajaAbierta(ctx: ContextoCobros): Promise<SesionCaja | null> {
  if (!ctx.acceso.puedeCobrar) return null;
  const { data } = await ctx.supabase.from("cash_sessions").select(COLUMNAS_SESION).eq("user_id", ctx.userId).eq("estado", "abierta").maybeSingle();
  return data ? numerosSesion(data as unknown as SesionCaja) : null;
}

const COLUMNAS_SESION = "id, user_id, usuario_nombre, base, estado, abierta_en, cerrada_en, conteo_efectivo, esperado_efectivo, diferencia, resumen, nota_cierre";
function numerosSesion(s: SesionCaja): SesionCaja {
  return { ...s, base: n(s.base), conteo_efectivo: s.conteo_efectivo === null ? null : n(s.conteo_efectivo), esperado_efectivo: s.esperado_efectivo === null ? null : n(s.esperado_efectivo), diferencia: s.diferencia === null ? null : n(s.diferencia) };
}

export async function cargarHistorialCajas(ctx: ContextoCobros): Promise<SesionCaja[]> {
  const { data } = await ctx.supabase.from("cash_sessions").select(COLUMNAS_SESION).eq("estado", "cerrada").order("cerrada_en", { ascending: false }).limit(40);
  return ((data ?? []) as unknown as SesionCaja[]).map(numerosSesion);
}

export async function cargarResumenCaja(ctx: ContextoCobros, sessionId: string): Promise<ResumenCaja | null> {
  const { data, error } = await ctx.supabase.rpc("cash_session_summary", { p_session: sessionId });
  return error || !data ? null : (data as ResumenCaja);
}

/** Inicio del día de hoy en Colombia, como instante ISO (UTC-5 todo el año). */
export function inicioDiaCo(dia?: string): string {
  const d = dia ?? new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  return `${d}T00:00:00-05:00`;
}

/** Movimientos de caja del día (de la caja del usuario, o de toda la clínica para dueño, administrador y caja), con el recibo y el paciente. */
export async function cargarMovimientosDia(ctx: ContextoCobros): Promise<MovimientoCaja[]> {
  const { data } = await ctx.supabase.from("cash_movements")
    .select("id, session_id, tipo, origen, medio, monto, referencia, motivo, payment_id, created_at, user_id").gte("created_at", inicioDiaCo()).order("created_at", { ascending: false }).limit(300);
  const filas = (data ?? []) as Array<Omit<MovimientoCaja, "recibo" | "paciente">>;
  const pagos = [...new Set(filas.flatMap((f) => (f.payment_id ? [f.payment_id] : [])))];
  const recibos = new Map<string, { numero: number; paciente: string }>();
  if (pagos.length) {
    const { data: r } = await ctx.supabase.from("receipts").select("payment_id, numero, datos").in("payment_id", pagos);
    for (const x of (r ?? []) as Array<{ payment_id: string; numero: number; datos: { paciente?: string } }>) recibos.set(x.payment_id, { numero: n(x.numero), paciente: x.datos?.paciente ?? "" });
  }
  return filas.map((f) => ({ ...f, monto: n(f.monto), recibo: f.payment_id ? recibos.get(f.payment_id)?.numero ?? null : null, paciente: f.payment_id ? recibos.get(f.payment_id)?.paciente ?? null : null }));
}

export async function cargarCuentasPorCobrar(ctx: ContextoCobros): Promise<CuentaPorCobrar[]> {
  const { data } = await ctx.supabase.rpc("accounts_receivable");
  return ((data ?? []) as CuentaPorCobrar[]).map((c) => ({ ...c, deuda: n(c.deuda), pagado: n(c.pagado), saldo_favor: n(c.saldo_favor), cuotas_vencidas: n(c.cuotas_vencidas), valor_vencido: n(c.valor_vencido) }));
}

const COLUMNAS_RECIBO = "id, numero, estado, created_at, anulado_en, anulado_motivo, payment_id, patient_id, datos";
export async function cargarRecibo(ctx: ContextoCobros, id: string): Promise<Recibo | null> {
  const { data } = await ctx.supabase.from("receipts").select(COLUMNAS_RECIBO).eq("id", id).maybeSingle();
  if (!data) return null;
  const r = data as unknown as Recibo;
  // El logotipo es el que tenía la clínica al cobrar; si entonces no había configurado su membrete, se usa el actual.
  const guardado = r.datos.membrete?.logo_path;
  const ruta = guardado !== undefined ? guardado : (await cargarFilaMembrete(ctx.supabase, ctx.clinicId)).fila?.logo_path;
  return { ...r, numero: n(r.numero), logo: await cargarLogo(ctx.supabase, ruta) };
}

/** Busca recibos por número o por nombre del paciente (los más recientes primero). */
export async function buscarRecibos(ctx: ContextoCobros, texto: string): Promise<Recibo[]> {
  const t = texto.trim();
  let q = ctx.supabase.from("receipts").select(COLUMNAS_RECIBO).order("numero", { ascending: false }).limit(60);
  if (/^\d{1,9}$/.test(t)) q = q.eq("numero", Number(t));
  else if (t) q = q.ilike("datos->>paciente", `%${t.replace(/[%_\\]/g, " ")}%`);
  const { data } = await q;
  return ((data ?? []) as unknown as Recibo[]).map((r) => ({ ...r, numero: n(r.numero) }));
}

export async function cargarReporte(ctx: ContextoCobros, desde: string, hasta: string, medio: string | null, usuario: string | null): Promise<{ ok: true; filas: FilaRecaudo[] } | { ok: false; code?: string; hint?: string; message?: string }> {
  const { data, error } = await ctx.supabase.rpc("collection_report", { p_desde: desde, p_hasta: hasta, p_medio: medio, p_usuario: usuario });
  if (error) return { ok: false, code: error.code, hint: error.hint, message: error.message };
  return { ok: true, filas: ((data ?? []) as FilaRecaudo[]).map((f) => ({ ...f, monto: n(f.monto), recibo: f.recibo === null ? null : n(f.recibo) })) };
}

export async function cargarUsuariosClinica(ctx: ContextoCobros): Promise<Array<{ id: string; nombre: string }>> {
  const { data } = await ctx.supabase.from("profiles").select("user_id, full_name").eq("clinic_id", ctx.clinicId).order("full_name");
  return ((data ?? []) as Array<{ user_id: string; full_name: string | null }>).map((p) => ({ id: p.user_id, nombre: p.full_name ?? "Sin nombre" }));
}

export async function cargarEncabezado(ctx: ContextoCobros): Promise<{ clinica: string; telefono: string | null }> {
  const { data } = await ctx.supabase.from("clinics").select("name").eq("id", ctx.clinicId).maybeSingle();
  return { clinica: (data?.name as string | undefined) ?? "Clínica", telefono: null };
}

const nCuenta = (c: CuentaCobro): CuentaCobro => ({ ...c, orden: n(c.orden) });

/**
 * Cuentas y QR de la clínica. `soloActivas` = lo que ve quien cobra (la base ya filtra por rol: quien cobra solo recibe las activas);
 * el dueño y el administrador, para configurar, reciben también las inactivas. La imagen del QR no viaja aquí: se pide firmada al abrirla.
 */
export async function cargarCuentasCobro(ctx: ContextoCobros, opciones: { soloActivas: boolean }): Promise<CuentaCobro[]> {
  if (opciones.soloActivas ? !ctx.acceso.puedeUsarCuentas : !ctx.acceso.puedeConfigurarCuentas) return [];
  let q = ctx.supabase.from("payment_accounts").select(COLUMNAS_CUENTA).order("orden").order("nombre");
  if (opciones.soloActivas) q = q.eq("activa", true);
  const { data } = await q;
  return ((data ?? []) as unknown as CuentaCobro[]).map(nCuenta);
}

/** Enlaces temporales (firmados, 10 minutos) a archivos del bucket privado de cobros. Quien llama ya validó el rol; el bucket vuelve a exigirlo. */
export async function firmarArchivosCobro(ctx: ContextoCobros, rutas: string[], segundos = 600): Promise<Map<string, string>> {
  const salida = new Map<string, string>();
  const propias = [...new Set(rutas.filter((r) => r.startsWith(`${ctx.clinicId}/`)))];
  if (!propias.length) return salida;
  const { data } = await ctx.supabase.storage.from(BUCKET_COBROS).createSignedUrls(propias, segundos);
  for (const x of data ?? []) if (x.path && x.signedUrl) salida.set(x.path, x.signedUrl);
  return salida;
}
export const BUCKET_COBROS = "pascaldent-cobros";

/** Pagos por verificar (los anulados no aparecen: lo decide la base). Solo owner, admin y caja. */
export async function cargarPorVerificar(ctx: ContextoCobros): Promise<PagoPorVerificar[]> {
  if (!ctx.acceso.puedeVerificar) return [];
  const { data, error } = await ctx.supabase.rpc("pending_verifications");
  if (error || !data) return [];
  const filas = data as Array<Omit<PagoPorVerificar, "comprobante_url"> & { comprobante_path: string | null }>;
  const urls = await firmarArchivosCobro(ctx, filas.flatMap((f) => (f.comprobante_path ? [f.comprobante_path] : [])));
  return filas.map(({ comprobante_path, ...f }) => ({ ...f, recibo: n(f.recibo), monto: n(f.monto), comprobante_url: comprobante_path ? urls.get(comprobante_path) ?? null : null }));
}

/** Lista para configurar (activas e inactivas) con un enlace temporal a cada QR para verlo. */
export async function cargarCuentasConQr(ctx: ContextoCobros): Promise<CuentaCobro[]> {
  const cuentas = await cargarCuentasCobro(ctx, { soloActivas: false });
  const urls = await firmarArchivosCobro(ctx, cuentas.flatMap((c) => (c.qr_path ? [c.qr_path] : [])), 3600);
  return cuentas.map((c) => ({ ...c, qr_url: c.qr_path ? urls.get(c.qr_path) ?? null : null }));
}
