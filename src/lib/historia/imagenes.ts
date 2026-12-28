import { esDienteValido } from "./odontograma";
import type { Anulacion } from "./tipos";

/** Radiografías, fotos y documentos de la historia. Reglas puras: las usan la pantalla, las acciones y las pruebas. */
export const BUCKET_IMAGENES = "pascaldent-imagenes";
export const MAX_BYTES_IMAGEN = 10 * 1024 * 1024;
export const MAX_POR_TANDA = 10;

export type GrupoImagen = "radiografias" | "fotos" | "documentos";
export const TIPOS_IMAGEN = {
  periapical: { nombre: "Radiografía periapical", grupo: "radiografias" },
  aleta: { nombre: "Aleta de mordida", grupo: "radiografias" },
  panoramica: { nombre: "Radiografía panorámica", grupo: "radiografias" },
  cefalica: { nombre: "Radiografía de perfil (cefálica)", grupo: "radiografias" },
  tomografia: { nombre: "Tomografía", grupo: "radiografias" },
  foto_intraoral: { nombre: "Foto de la boca", grupo: "fotos" },
  foto_rostro: { nombre: "Foto del rostro", grupo: "fotos" },
  documento: { nombre: "Examen o documento", grupo: "documentos" },
  otra: { nombre: "Otra imagen", grupo: "documentos" },
} as const satisfies Record<string, { nombre: string; grupo: GrupoImagen }>;
export type TipoImagen = keyof typeof TIPOS_IMAGEN;
export const GRUPOS_IMAGEN: ReadonlyArray<{ id: GrupoImagen; nombre: string }> = [{ id: "radiografias", nombre: "Radiografías" }, { id: "fotos", nombre: "Fotos" }, { id: "documentos", nombre: "Exámenes y otros" }];

export type Extension = "jpg" | "png" | "pdf";
export const MIME: Record<Extension, string> = { jpg: "image/jpeg", png: "image/png", pdf: "application/pdf" };

export interface ImagenHistoria {
  id: string;
  tipo: TipoImagen;
  /** Cuándo se tomó (AAAA-MM-DD). */
  fecha: string;
  diente: number | null;
  descripcion: string | null;
  extension: Extension;
  path: string;
  created_at: string;
  autor: string | null;
  anulacion: Anulacion | null;
  /** Enlaces privados que vencen en una hora. */
  url: string | null;
  mini: string | null;
}

export interface DatosImagen { tipo: string; fecha: string; diente: number | null; descripcion: string }
export interface ArchivoSubido { id: string; extension: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const rutaMini = (ruta: string) => ruta.replace(/\.[a-z]+$/, "-mini.jpg");
export const nombreTipo = (t: string): string => (Object.hasOwn(TIPOS_IMAGEN, t) ? TIPOS_IMAGEN[t as TipoImagen].nombre : "Imagen");
export const tituloImagen = (i: { tipo: string; diente: number | null }) => `${nombreTipo(i.tipo)}${i.diente ? ` · diente ${i.diente}` : ""}`;

export function validarDatosImagen(d: DatosImagen, hoy: string): string | null {
  if (!Object.hasOwn(TIPOS_IMAGEN, d.tipo)) return "Elige qué es: radiografía, foto o documento.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.fecha) || Number.isNaN(Date.parse(d.fecha)) || d.fecha < "1950-01-01") return "Escribe la fecha en que se tomó.";
  if (d.fecha > hoy) return "La fecha no puede ser futura.";
  if (d.diente !== null && !esDienteValido(d.diente)) return "Ese diente no existe en la numeración FDI.";
  if (d.descripcion.trim().length > 500) return "La descripción admite hasta 500 caracteres.";
  return null;
}

export function validarArchivos(a: readonly ArchivoSubido[]): string | null {
  if (!Array.isArray(a) || !a.length) return "Elige al menos un archivo.";
  if (a.length > MAX_POR_TANDA) return `Sube hasta ${MAX_POR_TANDA} archivos a la vez.`;
  if (a.some((x) => !UUID.test(x.id) || !Object.hasOwn(MIME, x.extension))) return "Un archivo no es válido.";
  return null;
}

/** Qué es el archivo según su contenido, no según su nombre. null: hay que intentar abrirlo como imagen (por ejemplo, HEIC). */
export function reconocer(b: Uint8Array): Extension | null {
  const es = (...x: number[]) => x.every((v, i) => b[i] === v);
  if (es(0xff, 0xd8, 0xff)) return "jpg";
  if (es(0x89, 0x50, 0x4e, 0x47)) return "png";
  if (es(0x25, 0x50, 0x44, 0x46, 0x2d)) return "pdf";
  return null;
}

/** ¿El JPG trae datos EXIF (lugar, teléfono, orientación)? Esos se vuelven a guardar sin ellos. */
export function traeExif(b: Uint8Array): boolean {
  for (let i = 2; i + 9 < b.length && b[i] === 0xff; ) {
    const marca = b[i + 1];
    if (marca === 0xda) return false;
    if (marca === 0xe1) return true;
    i += 2 + b[i + 2] * 256 + b[i + 3];
  }
  return false;
}

/** Tamaño final: nunca agranda. Los teléfonos no dejan dibujar más de unos 16 millones de puntos. */
export function medida(w: number, h: number, lado: number): { w: number; h: number } {
  const k = Math.min(1, lado / Math.max(w, h), Math.sqrt(16_000_000 / (w * h)));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}
export const ladoMaximo = (tipo: TipoImagen) => (TIPOS_IMAGEN[tipo].grupo === "fotos" ? 2560 : 4096);
