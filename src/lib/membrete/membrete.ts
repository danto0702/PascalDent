/** Membrete de la clínica: lo que encabeza y cierra cada documento. */
export interface Membrete {
  clinica: string;
  razonSocial: string | null;
  /** Sin dígito de verificación. */
  nit: string | null;
  direccion: string | null;
  ciudad: string | null;
  telefono: string | null;
  correo: string | null;
  web: string | null;
  /** Frase al final de los documentos. */
  pie: string | null;
  /** Imagen PNG incrustada (data URL): se imprime sin depender de un enlace que vence. */
  logo: string | null;
}

export const MAX_BYTES_LOGO = 1024 * 1024;
export const BUCKET_MARCA = "pascaldent-marca";

/** Dígito de verificación del NIT (módulo 11 de la DIAN). */
export function digitoVerificacion(nit: string): number {
  const pesos = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53];
  const r = [...nit].reverse().reduce((t, c, i) => t + Number(c) * pesos[i], 0) % 11;
  return r > 1 ? 11 - r : r;
}

export function nitLegible(nit: string): string {
  return `${nit.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${digitoVerificacion(nit)}`;
}

/** Acepta «900.123.456-8» o «900123456». Si trae el dígito, tiene que ser el correcto. */
export function leerNit(texto: string): { ok: true; nit: string | null } | { ok: false; error: string } {
  const t = texto.replace(/[.\s]/g, "");
  if (!t) return { ok: true, nit: null };
  const m = /^(\d{4,12})(?:-(\d))?$/.exec(t);
  if (!m) return { ok: false, error: "Escribe solo números. Si pones el dígito de verificación, sepáralo con un guion: 900123456-8." };
  if (m[2] !== undefined && Number(m[2]) !== digitoVerificacion(m[1])) return { ok: false, error: "El dígito de verificación no corresponde a ese NIT. Revisa los números en tu RUT." };
  return { ok: true, nit: m[1] };
}

/** Líneas bajo el nombre: quién es, dónde queda y cómo contactarla. Solo las que tienen datos. */
export function lineasMembrete(m: Membrete): string[] {
  const unir = (x: Array<string | null | false>) => x.filter(Boolean).join(" · ");
  const distinta = m.razonSocial && m.razonSocial.trim().toLowerCase() !== m.clinica.trim().toLowerCase() ? m.razonSocial : null;
  return [
    unir([distinta, m.nit && `NIT ${nitLegible(m.nit)}`]),
    unir([m.direccion && m.ciudad ? `${m.direccion}, ${m.ciudad}` : (m.direccion ?? m.ciudad), m.telefono && `Tel. ${m.telefono}`]),
    unir([m.correo, m.web]),
  ].filter(Boolean);
}

export interface EntradaMembrete { nombre: string; razon_social: string; nit: string; direccion: string; ciudad: string; telefono: string; correo: string; web: string; pie: string }
type Campo = keyof EntradaMembrete;
const LIMITE: Record<Campo, number> = { nombre: 80, razon_social: 200, nit: 20, direccion: 160, ciudad: 80, telefono: 60, correo: 120, web: 120, pie: 240 };
export const CAMPOS_MEMBRETE = Object.keys(LIMITE) as Campo[];

export function validarMembrete(e: Partial<Record<Campo, unknown>>): { ok: true; datos: EntradaMembrete } | { ok: false; errores: Partial<Record<Campo, string>> } {
  const errores: Partial<Record<Campo, string>> = {};
  const datos = {} as EntradaMembrete;
  for (const c of CAMPOS_MEMBRETE) {
    datos[c] = typeof e[c] === "string" ? (e[c] as string).trim().replace(/\s+/g, " ") : "";
    if (datos[c].length > LIMITE[c]) errores[c] = `Es muy largo: máximo ${LIMITE[c]} letras.`;
  }
  if (datos.nombre.length < 2) errores.nombre = "Escribe el nombre de la clínica.";
  const nit = leerNit(datos.nit);
  if (nit.ok) datos.nit = nit.nit ?? ""; else errores.nit = nit.error;
  if (datos.correo && !/^[^\s@]{1,64}@[^\s@]+\.[a-z]{2,24}$/i.test(datos.correo)) errores.correo = "Revisa el correo: debe verse como nombre@tuclinica.com.";
  datos.web = datos.web.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  if (datos.web && !/^[^\s.]+(\.[^\s.]+)+$/.test(datos.web)) errores.web = "Revisa la página o red: debe verse como tuclinica.com o instagram.com/tuclinica.";
  return Object.keys(errores).length ? { ok: false, errores } : { ok: true, datos };
}

/** El navegador siempre entrega PNG; aquí se comprueba por sus bytes y sus medidas, no por el nombre del archivo. */
export function validarLogo(b: Uint8Array): { ok: true } | { ok: false; error: string } {
  const firma = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 60 || firma.some((x, i) => b[i] !== x)) return { ok: false, error: "No pudimos leer esa imagen. Prueba con otra en PNG o JPG." };
  if (b.length > MAX_BYTES_LOGO) return { ok: false, error: "El logotipo pesa demasiado. Prueba con una imagen más sencilla." };
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const w = v.getUint32(16), h = v.getUint32(20);
  if (w < 1 || h < 1 || w > 2000 || h > 2000) return { ok: false, error: "Las medidas del logotipo no son válidas. Prueba con otra imagen." };
  return { ok: true };
}

/** Recorte del margen vacío (transparente o blanco) de una imagen RGBA. null = no queda nada visible sobre papel blanco. */
export function recorteUtil(px: Uint8ClampedArray, w: number, h: number): { x: number; y: number; w: number; h: number } | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (px[i + 3] < 24 || (px[i] > 244 && px[i + 1] > 244 && px[i + 2] > 244)) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
