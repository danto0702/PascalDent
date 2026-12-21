import { createHash } from "node:crypto";
export { rellenarPlantilla, type DatosPlantilla } from "./plantilla";

/**
 * Consentimientos informados con firma en pantalla. Este módulo usa node:crypto: solo se importa desde el servidor
 * (acciones y páginas de impresión). La firma viaja como PNG; la base calcula y guarda el hash del documento.
 */

export const MAX_BYTES_FIRMA = 400 * 1024;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function sha256Hex(datos: Uint8Array | string): string {
  return createHash("sha256").update(typeof datos === "string" ? Buffer.from(datos, "utf8") : datos).digest("hex");
}

/**
 * Misma fórmula que la función SQL pascaldent.consent_hash: el hash de la base se puede recalcular afuera
 * (p. ej. al imprimir) para comprobar que ni el texto ni las firmas cambiaron.
 */
export function hashDocumento(p: { texto: string; firmaPacienteSha256: string; firmaProfesionalSha256?: string | null; firmanteNombre: string; firmanteDocumento: string; firmadoEn: string | Date }): string {
  const instante = (typeof p.firmadoEn === "string" ? new Date(p.firmadoEn) : p.firmadoEn).toISOString();
  return sha256Hex([p.texto, p.firmaPacienteSha256, p.firmaProfesionalSha256 ?? "", p.firmanteNombre, p.firmanteDocumento, instante].join("\n---\n"));
}

export type ResultadoFirma = { ok: true; bytes: Uint8Array; sha256: string } | { ok: false; error: string };

/** Valida el PNG que envía el lienzo (data URL): formato, tamaño y que no sea un lienzo en blanco. */
export function leerFirmaPng(dataUrl: unknown, etiqueta = "La firma"): ResultadoFirma {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/png;base64,")) return { ok: false, error: `${etiqueta} no es válida. Firma de nuevo.` };
  const b64 = dataUrl.slice("data:image/png;base64,".length);
  if (b64.length > MAX_BYTES_FIRMA * 1.4) return { ok: false, error: `${etiqueta} es demasiado grande. Bórrala y firma de nuevo.` };
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(Buffer.from(b64, "base64"));
  } catch {
    return { ok: false, error: `${etiqueta} no es válida. Firma de nuevo.` };
  }
  if (bytes.length < 200 || bytes.length > MAX_BYTES_FIRMA || PNG_MAGIC.some((b, i) => bytes[i] !== b)) return { ok: false, error: `${etiqueta} no es válida. Firma de nuevo.` };
  return { ok: true, bytes, sha256: sha256Hex(bytes) };
}

export interface DatosFirmante {
  tipo: "paciente" | "representante";
  nombre: string;
  documento: string;
  parentesco?: string | null;
}

export type ResultadoFirmante = { ok: true; datos: { tipo: "paciente" | "representante"; nombre: string; documento: string; parentesco: string | null } } | { ok: false; error: string };

export function validarFirmante(f: DatosFirmante): ResultadoFirmante {
  const nombre = (f.nombre ?? "").trim();
  const documento = (f.documento ?? "").trim();
  const parentesco = (f.parentesco ?? "").trim();
  if (f.tipo !== "paciente" && f.tipo !== "representante") return { ok: false, error: "Indica quién firma." };
  if (nombre.length < 3 || nombre.length > 200) return { ok: false, error: "Escribe el nombre completo de quien firma." };
  if (documento.length < 3 || documento.length > 40) return { ok: false, error: "Escribe el número de documento de quien firma." };
  if (f.tipo === "representante" && !parentesco) return { ok: false, error: "Indica el parentesco o la calidad con que firma (madre, padre, tutor…)." };
  if (parentesco.length > 100) return { ok: false, error: "El parentesco admite hasta 100 caracteres." };
  return { ok: true, datos: { tipo: f.tipo, nombre, documento, parentesco: f.tipo === "representante" ? parentesco : null } };
}

export function validarPlantilla(p: { titulo: string; cuerpo: string }): string | null {
  const titulo = (p.titulo ?? "").trim();
  const cuerpo = (p.cuerpo ?? "").trim();
  if (titulo.length < 3 || titulo.length > 200) return "El título debe tener entre 3 y 200 caracteres.";
  if (cuerpo.length < 20) return "El texto es muy corto: escribe el consentimiento completo.";
  if (cuerpo.length > 20000) return "El texto admite hasta 20000 caracteres.";
  return null;
}
