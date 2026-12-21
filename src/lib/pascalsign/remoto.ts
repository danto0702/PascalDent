import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import "server-only";
import { sha256Bytes, type CampoFirma } from "./pdf";

/**
 * Firma a distancia con PascalSign (Edge Function pascalpdf-firma, proyecto Supabase de CuentaFacil).
 * El PDF viaja CIFRADO (AES-256-GCM, formato iv(12) || cifrado || etiqueta(16), igual que el navegador de PascalSign): la clave solo
 * la conocen PascalDent (guardada cifrada con PASCALSIGN_CLAVE_LOCAL) y el enlace que recibe el paciente (después del «#»).
 *
 * Configuración (solo variables de entorno del servidor; nada va en el código):
 *   PASCALSIGN_API_URL     URL de la función pascalpdf-firma.
 *   PASCALSIGN_INTEGRACION_KEY llave de integración de PascalDent en PascalSign (cupo propio, sin cuenta de usuario). PascalSign solo guarda su
 *                          huella SHA-256 (secreto PASCALPDF_INTEGRACION_PASCALDENT_HASH). Viaja solo en el encabezado de «crear».
 *   PASCALSIGN_CLAVE_LOCAL cadena aleatoria de 32+ caracteres para cifrar en la base la clave y el token de cada envío.
 *   PASCALSIGN_SITIO       (opcional) sitio de la página de firma; por defecto https://pascalia.lat.
 */

export interface ConfigPascalSign {
  apiUrl: string;
  integracionKey: string;
  claveLocal: string;
  sitio: string;
}

export function configPascalSign(env: Record<string, string | undefined> = process.env): ConfigPascalSign | null {
  const apiUrl = (env.PASCALSIGN_API_URL ?? "").trim();
  const integracionKey = (env.PASCALSIGN_INTEGRACION_KEY ?? "").trim();
  const claveLocal = (env.PASCALSIGN_CLAVE_LOCAL ?? "").trim();
  const sitio = (env.PASCALSIGN_SITIO ?? "https://pascalia.lat").trim().replace(/\/+$/, "");
  if (!/^https:\/\/[^\s]+$/.test(apiUrl) || integracionKey.length < 32 || claveLocal.length < 32 || !/^https:\/\/[^\s/]+$/.test(sitio)) return null;
  return { apiUrl, integracionKey, claveLocal, sitio };
}

/** La firma a distancia está activa solo si el servicio está configurado. */
export function firmaRemotaDisponible(): boolean {
  return configPascalSign() !== null;
}

export class ErrorPascalSign extends Error {
  constructor(mensaje: string, readonly estado = 502, readonly codigo?: string) {
    super(mensaje);
  }
}

const b64url = (b: Uint8Array) => Buffer.from(b).toString("base64url");

// ───────── Cifrado del documento (compatible con PascalSign) ─────────

export function cifrarDocumento(bytes: Uint8Array): { paquete: Uint8Array; clave: string } {
  const clave = randomBytes(32);
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", clave, iv);
  const ct = Buffer.concat([c.update(bytes), c.final(), c.getAuthTag()]);
  return { paquete: new Uint8Array(Buffer.concat([iv, ct])), clave: b64url(clave) };
}

export function descifrarDocumento(paquete: Uint8Array, claveB64: string): Uint8Array {
  const clave = Buffer.from(claveB64, "base64url");
  if (clave.length !== 32 || paquete.length < 12 + 16) throw new ErrorPascalSign("El documento firmado no se pudo descifrar.");
  const iv = paquete.subarray(0, 12);
  const etiqueta = paquete.subarray(paquete.length - 16);
  const ct = paquete.subarray(12, paquete.length - 16);
  const d = createDecipheriv("aes-256-gcm", clave, iv);
  d.setAuthTag(Buffer.from(etiqueta));
  try {
    return new Uint8Array(Buffer.concat([d.update(ct), d.final()]));
  } catch {
    throw new ErrorPascalSign("El documento firmado no se pudo descifrar (clave o archivo no coinciden).");
  }
}

// ───────── Secretos del envío, cifrados para guardarlos en la base ─────────

const llaveLocal = (secreto: string) => createHash("sha256").update(`pascaldent-pascalsign|${secreto}`).digest();

export function sellar(texto: string, secreto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", llaveLocal(secreto), iv);
  return `v1.${b64url(Buffer.concat([iv, c.update(texto, "utf8"), c.final(), c.getAuthTag()]))}`;
}

export function abrir(sellado: string, secreto: string): string {
  if (!sellado.startsWith("v1.")) throw new ErrorPascalSign("No se pudo leer el secreto del envío.");
  const b = Buffer.from(sellado.slice(3), "base64url");
  if (b.length < 12 + 16) throw new ErrorPascalSign("No se pudo leer el secreto del envío.");
  const d = createDecipheriv("aes-256-gcm", llaveLocal(secreto), b.subarray(0, 12));
  d.setAuthTag(b.subarray(b.length - 16));
  try {
    return Buffer.concat([d.update(b.subarray(12, b.length - 16)), d.final()]).toString("utf8");
  } catch {
    throw new ErrorPascalSign("No se pudo leer el secreto del envío (¿cambió PASCALSIGN_CLAVE_LOCAL?).");
  }
}

// ───────── Llamadas a la API ─────────

type Fetch = typeof fetch;

async function llamar(cfg: ConfigPascalSign, cuerpo: Record<string, unknown>, f: Fetch, conLlave = false): Promise<Record<string, unknown>> {
  let r: Response;
  try {
    r = await f(cfg.apiUrl, { method: "POST", headers: { "Content-Type": "application/json", ...(conLlave ? { "x-pascalpdf-integracion": cfg.integracionKey } : {}) }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(20_000), cache: "no-store" });
  } catch {
    throw new ErrorPascalSign("No pudimos comunicarnos con PascalSign. Revisa la conexión e inténtalo de nuevo.", 503);
  }
  let j: { ok?: boolean; error?: string; codigo?: string } & Record<string, unknown> = {};
  try { j = await r.json(); } catch { /* respuesta sin JSON */ }
  if (!r.ok || j.ok === false) {
    if (j.codigo === "cupo_agotado") throw new ErrorPascalSign("Se agotó el cupo mensual de firmas a distancia de PascalDent. Firma en la tableta de la clínica o pide ampliar el cupo al administrador de la plataforma; se renueva el primer día del mes.", 402, j.codigo);
    if (j.codigo === "cupo_clinica_agotado") throw new ErrorPascalSign("Esta clínica alcanzó su cupo mensual de firmas a distancia. Firma en la tableta de la clínica o pide ampliar el cupo al administrador de la plataforma; se renueva el primer día del mes.", 402, j.codigo);
    if (j.codigo === "integracion_inactiva") throw new ErrorPascalSign("La integración de PascalDent con PascalSign está desactivada. Avisa al administrador de la plataforma.", 403, j.codigo);
    if (r.status === 401 || r.status === 403) throw new ErrorPascalSign("PascalSign rechazó las credenciales de PascalDent. Avisa al administrador de la plataforma.", 502);
    if (r.status === 402) throw new ErrorPascalSign(`PascalSign: ${j.error ?? "se agotó el cupo de firmas a distancia."}`, 402);
    throw new ErrorPascalSign(typeof j.error === "string" && j.error ? `PascalSign: ${j.error}` : "PascalSign no pudo procesar la solicitud.", r.status >= 500 ? 502 : r.status);
  }
  return j;
}

export interface EnvioCreado {
  pascalsignId: string;
  tokenSeguimiento: string;
  clave: string;
  venceEn: string;
  /** Enlace que se comparte con el paciente (lleva la clave después del «#»). */
  enlaceFirma: string;
  /** Cupo mensual de PascalDent tras este envío (si PascalSign lo informa). */
  cupo: { restante: number; cupoMensual: number } | null;
}

export interface DatosEnvio {
  pdf: Uint8Array;
  nombreDocumento: string;
  remitenteNombre: string;
  firmanteNombre: string;
  firmanteCorreo: string;
  mensaje?: string;
  campos: CampoFirma[];
  /** Clínica (clinic_id): PascalSign la usa como sub-inquilino para contar el cupo por clínica. */
  clinicId: string;
}

export function enlaceDeFirma(cfg: ConfigPascalSign, id: string, clave: string): string {
  return `${cfg.sitio}/PascalPDF_Studio/firmar/#s=${id}.${clave}`;
}

export async function crearEnvio(cfg: ConfigPascalSign, d: DatosEnvio, f: Fetch = fetch): Promise<EnvioCreado> {
  const { paquete, clave } = cifrarDocumento(d.pdf);
  const r = await llamar(cfg, {
    accion: "crear", tenant_id: d.clinicId, remitente_nombre: d.remitenteNombre, firmante_nombre: d.firmanteNombre, firmante_correo: d.firmanteCorreo.toLowerCase(),
    documento_nombre: d.nombreDocumento, documento_tipo: "Autorización", documento_hash: sha256Bytes(d.pdf), mensaje: d.mensaje ?? "", campos: d.campos,
  }, f, true);
  const id = String(r.id ?? "");
  const tokenSeguimiento = String(r.token_remitente ?? "");
  const subida = String(r.subida ?? "");
  if (!id || !tokenSeguimiento || !/^https:\/\//.test(subida)) throw new ErrorPascalSign("PascalSign respondió algo inesperado.");
  let up: Response;
  try {
    up = await f(subida, { method: "PUT", headers: { "Content-Type": "application/octet-stream", "x-upsert": "true" }, body: Buffer.from(paquete), signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new ErrorPascalSign("No se pudo subir el documento cifrado a PascalSign. Inténtalo de nuevo.", 503);
  }
  if (!up.ok) throw new ErrorPascalSign("No se pudo subir el documento cifrado a PascalSign. Inténtalo de nuevo.", 502);
  const c = r.cupo as { restante?: unknown; cupo_mensual?: unknown } | undefined;
  const cupo = c && Number.isFinite(Number(c.restante)) && Number.isFinite(Number(c.cupo_mensual)) ? { restante: Number(c.restante), cupoMensual: Number(c.cupo_mensual) } : null;
  return { pascalsignId: id, tokenSeguimiento, clave, venceEn: String(r.vence_en ?? ""), enlaceFirma: enlaceDeFirma(cfg, id, clave), cupo };
}

export interface EstadoEnvio {
  estado: "pendiente" | "firmada" | "vencida" | "cancelada";
  verificadoEn: string | null;
  firmadoEn: string | null;
  firmadoHash: string | null;
  firmanteCorreo: string | null;
  descarga: string | null;
}

export async function estadoEnvio(cfg: ConfigPascalSign, id: string, tokenSeguimiento: string, f: Fetch = fetch): Promise<EstadoEnvio> {
  const r = await llamar(cfg, { accion: "estado", id, token_remitente: tokenSeguimiento }, f);
  const estado = String(r.estado);
  if (!["pendiente", "firmada", "vencida", "cancelada"].includes(estado)) throw new ErrorPascalSign("PascalSign respondió un estado desconocido.");
  return {
    estado: estado as EstadoEnvio["estado"], verificadoEn: (r.verificado_en as string | null) ?? null, firmadoEn: (r.firmado_en as string | null) ?? null,
    firmadoHash: (r.firmado_hash as string | null) ?? null, firmanteCorreo: (r.firmante_correo as string | null) ?? null, descarga: (r.descarga as string | null) ?? null,
  };
}

/** Baja el PDF firmado, lo descifra y comprueba que su SHA-256 sea el que PascalSign registró. */
export async function traerFirmado(est: EstadoEnvio, clave: string, f: Fetch = fetch): Promise<{ bytes: Uint8Array; sha256: string }> {
  if (est.estado !== "firmada" || !est.descarga || !est.firmadoHash) throw new ErrorPascalSign("El documento firmado ya no está disponible en PascalSign (se borra a los 7 días de firmarse).", 410);
  let r: Response;
  try { r = await f(est.descarga, { signal: AbortSignal.timeout(30_000), cache: "no-store" }); } catch { throw new ErrorPascalSign("No pudimos descargar el documento firmado. Inténtalo de nuevo.", 503); }
  if (!r.ok) throw new ErrorPascalSign("No pudimos descargar el documento firmado. Inténtalo de nuevo.", 502);
  const bytes = descifrarDocumento(new Uint8Array(await r.arrayBuffer()), clave);
  const sha256 = sha256Bytes(bytes);
  if (sha256 !== est.firmadoHash) throw new ErrorPascalSign("El documento descargado no coincide con la huella que registró PascalSign. No se importó.", 502);
  return { bytes, sha256 };
}

export async function cancelarEnvio(cfg: ConfigPascalSign, id: string, tokenSeguimiento: string, f: Fetch = fetch): Promise<void> {
  await llamar(cfg, { accion: "cancelar", id, token_remitente: tokenSeguimiento }, f);
}
