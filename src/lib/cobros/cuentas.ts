import { formatoCop } from "@/lib/presupuestos/dinero";

// Cuentas y QR de cobro de cada clínica (F3-3a). El dinero llega directo a la cuenta de la clínica: aquí solo se guardan y se muestran
// los datos que la clínica configura. No se genera ningún QR: solo se muestra la imagen que la clínica subió. La base vuelve a validar todo.

export const TIPOS_CUENTA = ["qr", "cuenta_bancaria", "llave_breb", "nequi", "daviplata"] as const;
export type TipoCuenta = (typeof TIPOS_CUENTA)[number];

/** Medio de pago (payment_methods.code) de cada tipo de cuenta. Espejo del trigger payment_accounts_before_write. */
export const MEDIO_DE_TIPO: Record<TipoCuenta, string> = { qr: "qr", cuenta_bancaria: "transferencia", llave_breb: "breb", nequi: "nequi", daviplata: "daviplata" };
/** Medios que solo se ofrecen si la clínica tiene una cuenta activa de ese tipo (así «Sin cuentas configuradas» el flujo no cambia). */
export const MEDIOS_SOLO_CON_CUENTA: readonly string[] = ["qr", "breb"];

export const ETIQUETA_TIPO: Record<TipoCuenta, string> = {
  qr: "QR", cuenta_bancaria: "Cuenta bancaria", llave_breb: "Llave Bre-B", nequi: "Nequi", daviplata: "Daviplata",
};
export const AYUDA_TIPO: Record<TipoCuenta, string> = {
  qr: "Subes la imagen del QR de tu banco o billetera; el paciente la escanea con su app.",
  cuenta_bancaria: "Cuenta de ahorros o corriente a la que el paciente transfiere.",
  llave_breb: "La llave del sistema Bre-B (celular, correo, documento o alfanumérica).",
  nequi: "El celular de la clínica en Nequi.",
  daviplata: "El celular de la clínica en Daviplata.",
};

export interface CuentaCobro {
  id: string;
  nombre: string;
  tipo: TipoCuenta;
  medio: string;
  banco: string | null;
  tipo_cuenta: "ahorros" | "corriente" | null;
  numero_cuenta: string | null;
  titular: string;
  documento_titular: string | null;
  llave: string | null;
  qr_path: string | null;
  instrucciones: string | null;
  activa: boolean;
  orden: number;
  /** Enlace temporal (firmado) a la imagen del QR; solo para mostrar. Nunca se comparte por WhatsApp. */
  qr_url?: string | null;
}

export const COLUMNAS_CUENTA = "id, nombre, tipo, medio, banco, tipo_cuenta, numero_cuenta, titular, documento_titular, llave, qr_path, instrucciones, activa, orden";

export interface EntradaCuenta {
  nombre: string;
  tipo: string;
  banco: string;
  tipo_cuenta: string;
  numero_cuenta: string;
  titular: string;
  documento_titular: string;
  llave: string;
  instrucciones: string;
  activa: boolean;
  orden: number;
}
export interface DatosCuentaValidados {
  nombre: string;
  tipo: TipoCuenta;
  banco: string | null;
  tipo_cuenta: "ahorros" | "corriente" | null;
  numero_cuenta: string | null;
  titular: string;
  documento_titular: string | null;
  llave: string | null;
  instrucciones: string | null;
  activa: boolean;
  orden: number;
}

const vacio = (v: string | null | undefined): string | null => ((v ?? "").trim() === "" ? null : (v as string).trim());

/** Mismas reglas que la base (payment_accounts_coherente) con mensajes para la persona. `tieneQr` = ya hay imagen guardada o se sube una nueva. */
export function validarCuenta(e: EntradaCuenta, tieneQr: boolean): { ok: true; datos: DatosCuentaValidados } | { ok: false; error: string } {
  const nombre = (e.nombre ?? "").trim();
  if (nombre.length < 2 || nombre.length > 60) return { ok: false, error: "Escribe un nombre de 2 a 60 letras. Es el que verá la recepción, por ejemplo «Bancolombia ahorros»." };
  if (!(TIPOS_CUENTA as readonly string[]).includes(e.tipo)) return { ok: false, error: "Elige qué tipo de cuenta es." };
  const tipo = e.tipo as TipoCuenta;
  const titular = (e.titular ?? "").trim();
  if (titular.length < 2 || titular.length > 100) return { ok: false, error: "Escribe el nombre del titular, tal como aparece en la cuenta (así el paciente comprueba que paga a la clínica)." };
  const doc = vacio(e.documento_titular);
  if (doc !== null && !/^[0-9A-Za-z.-]{5,20}$/.test(doc)) return { ok: false, error: "El documento del titular debe tener de 5 a 20 caracteres (números, letras, punto o guion), o déjalo vacío." };
  const instrucciones = vacio(e.instrucciones);
  if ((instrucciones ?? "").length > 300) return { ok: false, error: "Las instrucciones admiten hasta 300 caracteres." };
  if (!Number.isInteger(e.orden) || e.orden < 0 || e.orden > 999) return { ok: false, error: "El orden debe ser un número entero entre 0 y 999." };
  const numero = (e.numero_cuenta ?? "").replace(/[\s.-]/g, "");
  const llave = vacio(e.llave);
  const banco = vacio(e.banco);
  if (banco !== null && (banco.length < 2 || banco.length > 60)) return { ok: false, error: "El banco debe tener entre 2 y 60 letras." };
  const base = { nombre, tipo, titular, documento_titular: doc, instrucciones, activa: e.activa, orden: e.orden };
  switch (tipo) {
    case "cuenta_bancaria":
      if (!banco) return { ok: false, error: "Escribe el banco de la cuenta." };
      if (e.tipo_cuenta !== "ahorros" && e.tipo_cuenta !== "corriente") return { ok: false, error: "Elige si la cuenta es de ahorros o corriente." };
      if (!/^[0-9]{5,25}$/.test(numero)) return { ok: false, error: "El número de cuenta debe tener solo números, entre 5 y 25 dígitos." };
      return { ok: true, datos: { ...base, banco, tipo_cuenta: e.tipo_cuenta, numero_cuenta: numero, llave: null } };
    case "llave_breb":
      if (!llave || llave.length < 3 || llave.length > 100) return { ok: false, error: "Escribe la llave Bre-B (de 3 a 100 caracteres)." };
      return { ok: true, datos: { ...base, banco, tipo_cuenta: null, numero_cuenta: null, llave } };
    case "nequi":
    case "daviplata":
      if (!/^3[0-9]{9}$/.test(numero)) return { ok: false, error: "El celular debe tener 10 números y empezar por 3, por ejemplo 3001234567." };
      return { ok: true, datos: { ...base, banco: null, tipo_cuenta: null, numero_cuenta: numero, llave: null } };
    case "qr":
      if (!tieneQr) return { ok: false, error: "Sube la imagen del QR (foto o captura de pantalla de tu banco o billetera)." };
      return { ok: true, datos: { ...base, banco, tipo_cuenta: null, numero_cuenta: null, llave: null } };
  }
}

// ───────── Archivos: se valida el contenido real (bytes mágicos), no la extensión ni el tipo que declara el navegador ─────────
export const MAX_BYTES_ARCHIVO = 3 * 1024 * 1024;
export interface TipoArchivo { ext: "png" | "jpg" | "webp" | "pdf"; mime: "image/png" | "image/jpeg" | "image/webp" | "application/pdf" }

/** Detecta PNG, JPEG, WebP y PDF por su cabecera. Cualquier otra cosa (SVG, HTML, ejecutables renombrados…) devuelve null. */
export function detectarArchivo(b: Uint8Array): TipoArchivo | null {
  const es = (inicio: number[], desde = 0) => b.length >= desde + inicio.length && inicio.every((v, i) => b[desde + i] === v);
  if (es([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) && b.length > 33) return { ext: "png", mime: "image/png" };
  if (es([0xff, 0xd8, 0xff]) && b.length > 10) return { ext: "jpg", mime: "image/jpeg" };
  if (es([0x52, 0x49, 0x46, 0x46]) && es([0x57, 0x45, 0x42, 0x50], 8) && b.length > 20) return { ext: "webp", mime: "image/webp" };
  if (es([0x25, 0x50, 0x44, 0x46, 0x2d]) && b.length > 20) return { ext: "pdf", mime: "application/pdf" };
  return null;
}

/** QR de la clínica: solo imágenes. Comprobantes: imágenes o PDF. */
export function validarArchivo(b: Uint8Array, permitePdf: boolean): { ok: true; tipo: TipoArchivo } | { ok: false; error: string } {
  if (b.length === 0) return { ok: false, error: "El archivo está vacío." };
  if (b.length > MAX_BYTES_ARCHIVO) return { ok: false, error: "El archivo pesa más de 3 MB. Toma la foto de nuevo con menos calidad o recórtala." };
  const t = detectarArchivo(b);
  if (!t || (t.ext === "pdf" && !permitePdf)) return { ok: false, error: permitePdf ? "Solo se admiten fotos (PNG, JPG, WebP) o PDF." : "Solo se admiten imágenes PNG, JPG o WebP." };
  return { ok: true, tipo: t };
}

export const RUTA_QR = (clinicId: string, id: string, ext: string) => `${clinicId}/qr/${id}.${ext}`;
export const RUTA_COMPROBANTE = (clinicId: string, id: string, ext: string) => `${clinicId}/comprobantes/${id}.${ext}`;
/** Una ruta de comprobante es válida solo si es de la clínica y tiene la forma exacta que genera el servidor. */
export function esRutaComprobante(ruta: string, clinicId: string): boolean {
  return ruta.startsWith(`${clinicId}/comprobantes/`) && /^[0-9a-f-]{36}\/comprobantes\/[0-9a-f-]{36}\.(png|jpg|jpeg|webp|pdf)$/i.test(ruta);
}

// ───────── Qué se muestra y qué se copia ─────────
/** Lo que el paciente teclea o pega en su app: el número de cuenta, el celular o la llave. El QR no tiene dato que copiar. */
export function datoParaCopiar(c: Pick<CuentaCobro, "tipo" | "numero_cuenta" | "llave">): string | null {
  return c.tipo === "llave_breb" ? c.llave : c.tipo === "qr" ? null : c.numero_cuenta;
}
export function etiquetaDato(c: Pick<CuentaCobro, "tipo" | "tipo_cuenta" | "banco">): string {
  switch (c.tipo) {
    case "llave_breb": return "Llave Bre-B";
    case "nequi": return "Celular Nequi";
    case "daviplata": return "Celular Daviplata";
    case "cuenta_bancaria": return `Cuenta de ${c.tipo_cuenta === "corriente" ? "corrientes" : "ahorros"}${c.banco ? ` · ${c.banco}` : ""}`;
    default: return "QR";
  }
}
/** Agrupa un número largo en bloques de 4 solo para leerlo mejor en pantalla (lo que se copia va sin espacios). */
export function numeroLegible(n: string): string {
  return /^\d+$/.test(n) && n.length > 4 ? n.replace(/(\d{4})(?=\d)/g, "$1 ") : n;
}
/** Cuentas que se ofrecen para un medio de pago: solo las activas de ese medio, en el orden de la clínica. */
export function cuentasDelMedio(cuentas: readonly CuentaCobro[], medio: string): CuentaCobro[] {
  return cuentas.filter((c) => c.activa && c.medio === medio).sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, "es"));
}
/** Los medios «qr» y «breb» solo aparecen si hay una cuenta activa de ese tipo. */
export function mediosVisibles<T extends { code: string }>(medios: readonly T[], cuentas: readonly CuentaCobro[]): T[] {
  return medios.filter((m) => !MEDIOS_SOLO_CON_CUENTA.includes(m.code) || cuentas.some((c) => c.activa && c.medio === m.code));
}

/**
 * Mensaje de WhatsApp «Enviar datos de pago». Solo valor, cuenta o llave y titular: sin datos clínicos, sin nombre del tratamiento y sin
 * enlaces a archivos privados (la imagen del QR no se envía). Devuelve null si la cuenta no tiene dato que enviar (un QR: se muestra en pantalla).
 */
export function mensajeWhatsappPago(d: { clinica: string; paciente: string; valor: number; cuenta: Pick<CuentaCobro, "nombre" | "tipo" | "tipo_cuenta" | "banco" | "numero_cuenta" | "llave" | "titular" | "instrucciones"> }): string | null {
  const dato = datoParaCopiar(d.cuenta);
  if (!dato) return null;
  const nombre = d.paciente.trim().split(/\s+/)[0] ?? "";
  return [
    `Hola${nombre ? `, ${nombre}` : ""}. Estos son los datos para pagar en ${d.clinica}:`,
    `Valor: ${formatoCop(d.valor)}`,
    `${etiquetaDato(d.cuenta)}: ${dato}`,
    `A nombre de: ${d.cuenta.titular}`,
    ...(d.cuenta.instrucciones ? [d.cuenta.instrucciones] : []),
    "Cuando pagues, avísanos por aquí o muéstranos el comprobante. Gracias.",
  ].join("\n");
}

/** Texto corto de «hace cuánto» para el aviso de referencia repetida. */
export function textoReferenciaRepetida(a: { recibo: number | null; veces?: number }): string {
  const base = a.recibo ? `Esta referencia ya está en el recibo N.º ${a.recibo}` : "Esta referencia ya se usó en otro pago";
  return `${base}${a.veces && a.veces > 1 ? ` y en ${a.veces - 1} más` : ""}. Si es un pago distinto puedes continuar; si no, revisa el comprobante.`;
}
