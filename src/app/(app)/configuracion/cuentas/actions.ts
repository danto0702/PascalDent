"use server";

import { MEDIO_DE_TIPO, RUTA_QR, validarArchivo, validarCuenta, type CuentaCobro } from "@/lib/cobros/cuentas";
import { BUCKET_COBROS, cargarCuentasConQr, contextoCobros, type ContextoCobros } from "@/lib/cobros/data.server";
import { mensajeDeBaseCobros } from "@/lib/cobros/errores";
import type { Resultado } from "@/lib/cobros/tipos";

// Solo el dueño y el administrador (con la función «pago_qr») configuran las cuentas. La base lo vuelve a exigir con RLS y deja en la
// auditoría el antes y el después de cada cambio: cambiar un número o un QR es un vector de fraude.

const SIN_SESION = "Tu sesión terminó o tu cuenta no pertenece a una clínica. Vuelve a entrar.";
const SOLO_ADMIN = "Solo el dueño o un administrador de la clínica cambia las cuentas y los QR de cobro.";
const UUID = /^[0-9a-f-]{36}$/i;

async function contextoAdmin(): Promise<{ ctx: ContextoCobros } | { error: string }> {
  const ctx = await contextoCobros();
  if (!ctx) return { error: SIN_SESION };
  if (!ctx.acceso.puedeConfigurarCuentas) return { error: SOLO_ADMIN };
  return { ctx };
}

function mensaje(error: { code?: string; hint?: string; message?: string }): string {
  if (error.code === "23505") return "Ya tienes una cuenta con ese nombre (sin importar tildes ni mayúsculas). Usa otro nombre.";
  if (error.code === "23514") return "Los datos de la cuenta no cumplen las reglas. Revisa el tipo, el número y el titular.";
  return mensajeDeBaseCobros(error);
}

type Salida = Resultado<{ cuentas: CuentaCobro[] }>;

const texto = (f: FormData, k: string) => (typeof f.get(k) === "string" ? (f.get(k) as string) : "");

/** Crea o edita una cuenta. El QR llega como archivo: se valida su contenido real (bytes), no la extensión, y se guarda en la carpeta de la clínica. */
export async function guardarCuenta(formData: FormData): Promise<Salida> {
  const c = await contextoAdmin();
  if ("error" in c) return { ok: false, error: c.error };
  const { ctx } = c;
  const id = texto(formData, "id") || null;
  if (id !== null && !UUID.test(id)) return { ok: false, error: "Cuenta no válida." };
  let qrActual: string | null = null;
  if (id) {
    const { data } = await ctx.supabase.from("payment_accounts").select("qr_path").eq("id", id).maybeSingle();
    if (!data) return { ok: false, error: "No encontramos esa cuenta." };
    qrActual = (data.qr_path as string | null) ?? null;
  }
  const archivo = formData.get("qr");
  const hayArchivo = archivo instanceof File && archivo.size > 0;
  const v = validarCuenta({
    nombre: texto(formData, "nombre"), tipo: texto(formData, "tipo"), banco: texto(formData, "banco"), tipo_cuenta: texto(formData, "tipo_cuenta"),
    numero_cuenta: texto(formData, "numero_cuenta"), titular: texto(formData, "titular"), documento_titular: texto(formData, "documento_titular"),
    llave: texto(formData, "llave"), instrucciones: texto(formData, "instrucciones"), activa: texto(formData, "activa") !== "false",
    orden: Number.parseInt(texto(formData, "orden") || "100", 10),
  }, hayArchivo || qrActual !== null);
  if (!v.ok) return { ok: false, error: v.error };

  let qrPath = qrActual;
  if (hayArchivo) {
    if (archivo.size > 3 * 1024 * 1024) return { ok: false, error: "La imagen del QR pesa más de 3 MB. Usa una captura o una foto más pequeña." };
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    const a = validarArchivo(bytes, false);
    if (!a.ok) return { ok: false, error: a.error };
    const ruta = RUTA_QR(ctx.clinicId, crypto.randomUUID(), a.tipo.ext);
    // El bucket no permite reemplazar ni borrar: la imagen anterior queda guardada (y el cambio, en la auditoría).
    const { error } = await ctx.supabase.storage.from(BUCKET_COBROS).upload(ruta, bytes, { contentType: a.tipo.mime, upsert: false });
    if (error) return { ok: false, error: "No pudimos guardar la imagen del QR. Revisa tu conexión e inténtalo de nuevo." };
    qrPath = ruta;
  }
  const fila = { ...v.datos, medio: MEDIO_DE_TIPO[v.datos.tipo], qr_path: qrPath };
  const { error } = id === null
    ? await ctx.supabase.from("payment_accounts").insert({ ...fila, clinic_id: ctx.clinicId })
    : await ctx.supabase.from("payment_accounts").update(fila).eq("id", id);
  if (error) return { ok: false, error: mensaje(error as { code?: string; hint?: string }) };
  return { ok: true, cuentas: await cargarCuentasConQr(ctx) };
}

/** Se inactiva, no se borra: los recibos ya emitidos conservan el nombre de la cuenta. */
export async function cambiarActivaCuenta(id: string, activa: boolean): Promise<Salida> {
  const c = await contextoAdmin();
  if ("error" in c) return { ok: false, error: c.error };
  if (!UUID.test(id ?? "")) return { ok: false, error: "Cuenta no válida." };
  const { error } = await c.ctx.supabase.from("payment_accounts").update({ activa }).eq("id", id);
  if (error) return { ok: false, error: mensaje(error as { code?: string; hint?: string }) };
  return { ok: true, cuentas: await cargarCuentasConQr(c.ctx) };
}

export async function recargarCuentas(): Promise<Salida> {
  const c = await contextoAdmin();
  if ("error" in c) return { ok: false, error: c.error };
  return { ok: true, cuentas: await cargarCuentasConQr(c.ctx) };
}
