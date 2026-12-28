import "server-only";
import type { ContextoHistoria } from "./data.server";
import { BUCKET_IMAGENES, rutaMini, type ImagenHistoria } from "./imagenes";

/** Imágenes de un paciente, de la más reciente a la más antigua, con enlaces privados de una hora. */
export async function cargarImagenes(ctx: ContextoHistoria, patientId: string): Promise<ImagenHistoria[]> {
  if (!ctx.modulos.imagenes) return [];
  const [im, an] = await Promise.all([
    ctx.supabase.from("clinical_images").select("id, tipo, fecha, diente, descripcion, extension, path, created_by, created_at").eq("patient_id", patientId).order("fecha", { ascending: false }).order("created_at", { ascending: false }).limit(500),
    ctx.supabase.from("clinical_image_voids").select("image_id, motivo, created_by, created_at").eq("patient_id", patientId).limit(500),
  ]);
  if (im.error || an.error) throw new Error("imágenes");
  const filas = im.data, anuladas = an.data;
  if (!filas.length) return [];
  const personas = [...new Set([...filas, ...anuladas].map((x) => x.created_by as string | null).filter((x): x is string => !!x))];
  const rutas = filas.flatMap((x) => (x.extension === "pdf" ? [] : [x.path as string, rutaMini(x.path as string)]));
  const [perfiles, firmados] = await Promise.all([
    personas.length ? ctx.supabase.from("profiles").select("user_id, full_name").in("user_id", personas) : { data: [] },
    rutas.length ? ctx.supabase.storage.from(BUCKET_IMAGENES).createSignedUrls(rutas, 3600) : { data: [] },
  ]);
  const nombres = new Map((perfiles.data ?? []).map((p) => [p.user_id as string, (p.full_name as string | null) ?? "Usuario"]));
  const autor = (id: unknown) => (id ? (nombres.get(id as string) ?? "Usuario") : null);
  const urls = new Map((firmados.data ?? []).map((x) => [x.path, x.error ? null : x.signedUrl]));
  return filas.map((x) => {
    const a = anuladas.find((v) => v.image_id === x.id);
    const url = urls.get(x.path as string) ?? null;
    return { id: x.id, tipo: x.tipo, fecha: x.fecha, diente: x.diente, descripcion: x.descripcion, extension: x.extension, path: x.path, created_at: x.created_at, autor: autor(x.created_by),
      anulacion: a ? { motivo: a.motivo as string, created_at: a.created_at as string, autor: autor(a.created_by) } : null, url, mini: urls.get(rutaMini(x.path as string)) ?? url } as ImagenHistoria;
  });
}
