import { NextResponse } from "next/server";
import { nombreArchivo } from "@/lib/descarga/zip";
import { contextoHistoria } from "@/lib/historia/data.server";
import { BUCKET_IMAGENES, MIME, tituloImagen, type Extension } from "@/lib/historia/imagenes";

const UUID = /^[0-9a-f-]{36}$/i;
const SIN_CACHE = { "Cache-Control": "private, no-store" };
const no = (texto: string, status: number) => new NextResponse(texto, { status, headers: { ...SIN_CACHE, "Content-Type": "text/plain; charset=utf-8" } });

/** Abre (PDF) o descarga una imagen de la historia. La baja con la sesión de la persona y deja constancia de la lectura. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string; imgId: string }> }) {
  const { id, imgId } = await params;
  if (!UUID.test(id) || !UUID.test(imgId)) return no("No encontrado", 404);
  const ctx = await contextoHistoria();
  if (!ctx) return no("Tu sesión terminó. Vuelve a entrar.", 401);
  if (!ctx.modulos.imagenes) return no("No encontrado", 404);
  const { data: x } = await ctx.supabase.from("clinical_images").select("path, extension, tipo, diente, fecha").eq("id", imgId).eq("patient_id", id).maybeSingle();
  if (!x) return no("No encontrado", 404);
  const { error: audit } = await ctx.supabase.rpc("log_record_access", { p_patient: id });
  if (audit) return no("No encontrado", 404);
  const { data, error } = await ctx.supabase.storage.from(BUCKET_IMAGENES).download(x.path as string);
  if (error || !data) return no("No pudimos leer el archivo. Intenta de nuevo.", 502);
  const nombre = nombreArchivo(`${x.fecha} ${tituloImagen({ tipo: x.tipo as string, diente: x.diente as number | null }).replace(" · ", " ")}`, 80);
  const modo = new URL(req.url).searchParams.has("descargar") ? "attachment" : "inline";
  return new NextResponse(data.stream(), { status: 200, headers: { ...SIN_CACHE, "Content-Type": MIME[x.extension as Extension], "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `${modo}; filename="imagen.${x.extension}"; filename*=UTF-8''${encodeURIComponent(`${nombre}.${x.extension}`)}` } });
}
