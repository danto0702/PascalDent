import type { SupabaseClient as Cliente } from "@supabase/supabase-js";
import { BUCKET_IMAGENES, ladoMaximo, MAX_BYTES_IMAGEN, medida, MIME, reconocer, rutaMini, TIPOS_IMAGEN, traeExif, type Extension, type TipoImagen } from "./imagenes";

type SupabaseClient = Pick<Cliente, "storage">;

/** Archivo elegido, ya comprobado: se pudo abrir y tiene su miniatura (los PDF no llevan). */
export interface Elegido { id: string; nombre: string; archivo: File; extension: Extension | null; mini: Blob | null; vista: string | null }

async function dibujar(archivo: Blob, lado: number, calidad: number): Promise<Blob> {
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const m = medida(img.naturalWidth, img.naturalHeight, lado);
    const c = document.createElement("canvas");
    c.width = m.w;
    c.height = m.h;
    const x = c.getContext("2d");
    if (!x) throw new Error("sin lienzo");
    // Un PNG con transparencia quedaría negro al pasarlo a JPG.
    x.fillStyle = "#fff";
    x.fillRect(0, 0, m.w, m.h);
    x.imageSmoothingQuality = "high";
    x.drawImage(img, 0, 0, m.w, m.h);
    const b = await new Promise<Blob | null>((si) => c.toBlob(si, "image/jpeg", calidad));
    c.width = c.height = 0; // Safari no suelta la memoria del lienzo hasta mucho después.
    if (!b) throw new Error("sin imagen");
    return b;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function elegir(archivo: File): Promise<Elegido | { error: string }> {
  const extension = reconocer(new Uint8Array(await archivo.slice(0, 16).arrayBuffer()));
  const base = { id: crypto.randomUUID(), nombre: archivo.name || "Imagen", archivo, extension };
  if (extension === "pdf") return archivo.size > MAX_BYTES_IMAGEN ? { error: `«${base.nombre}» pesa más de 10 MB. Guárdalo más liviano o por partes.` } : { ...base, mini: null, vista: null };
  try {
    const mini = await dibujar(archivo, 480, 0.8);
    return { ...base, mini, vista: URL.createObjectURL(mini) };
  } catch {
    return { error: `No pudimos abrir «${base.nombre}». Usa JPG, PNG o PDF.` };
  }
}

/**
 * Deja el archivo listo para guardar. Las radiografías que salen del equipo se guardan tal cual, sin perder calidad.
 * Las fotos, y todo JPG con datos EXIF, se vuelven a guardar: pesan menos y ya no llevan el lugar donde se tomaron.
 */
async function preparar(e: Elegido, tipo: TipoImagen): Promise<{ datos: Blob; extension: Extension }> {
  if (e.extension === "pdf") return { datos: e.archivo, extension: "pdf" };
  const foto = TIPOS_IMAGEN[tipo].grupo === "fotos";
  if (!foto && e.archivo.size <= MAX_BYTES_IMAGEN) {
    if (e.extension === "png") return { datos: e.archivo, extension: "png" };
    if (e.extension === "jpg" && !traeExif(new Uint8Array(await e.archivo.slice(0, 262_144).arrayBuffer()))) return { datos: e.archivo, extension: "jpg" };
  }
  let datos = await dibujar(e.archivo, ladoMaximo(tipo), foto ? 0.88 : 0.95);
  if (datos.size > MAX_BYTES_IMAGEN) datos = await dibujar(e.archivo, ladoMaximo(tipo), 0.8);
  return { datos, extension: "jpg" };
}

const MS_SUBIDA = 120_000;
/** Sube directo al almacenamiento privado. Si al reintentar el archivo ya estaba, se da por subido: nadie más pudo ponerlo ahí. */
async function poner(supabase: SupabaseClient, ruta: string, datos: Blob, tipo: string) {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, no) => { reloj = setTimeout(() => no(new Error("tiempo")), MS_SUBIDA); });
  try {
    const { error } = await Promise.race([supabase.storage.from(BUCKET_IMAGENES).upload(ruta, datos, { contentType: tipo, cacheControl: "3600", upsert: false }), limite]);
    if (error && !/already exists|duplicate/i.test(error.message) && String((error as { statusCode?: string }).statusCode) !== "409") throw error;
  } finally {
    clearTimeout(reloj);
  }
}

export async function subir(supabase: SupabaseClient, carpeta: string, e: Elegido, tipo: TipoImagen): Promise<Extension> {
  const { datos, extension } = await preparar(e, tipo);
  const ruta = `${carpeta}/${e.id}.${extension}`;
  if (e.mini) await poner(supabase, rutaMini(ruta), e.mini, MIME.jpg);
  await poner(supabase, ruta, datos.type === MIME[extension] ? datos : new Blob([datos], { type: MIME[extension] }), MIME[extension]);
  return extension;
}
