import { NextResponse } from "next/server";
import { getSessionState } from "@/lib/auth.server";
import { ErrorPdf, leerPdfCups, MAX_BYTES_PDF } from "@/lib/cups/pdf.server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Convierte el PDF de la resolución CUPS a filas (código + descripción). Solo el super administrador. */
export async function POST(req: Request) {
  const s = await getSessionState();
  if (!s?.profile?.is_platform_admin) return NextResponse.json({ ok: false, error: "No tienes permiso para cargar el catálogo." }, { status: 403 });
  let archivo: FormDataEntryValue | null = null;
  try {
    archivo = (await req.formData()).get("archivo");
  } catch {
    return NextResponse.json({ ok: false, error: "No pudimos recibir el archivo." }, { status: 400 });
  }
  if (!(archivo instanceof File)) return NextResponse.json({ ok: false, error: "Falta el archivo PDF." }, { status: 400 });
  if (archivo.size > MAX_BYTES_PDF) return NextResponse.json({ ok: false, error: "El PDF pesa más de 25 MB. Sube el archivo CSV." }, { status: 413 });
  try {
    const r = await leerPdfCups(new Uint8Array(await archivo.arrayBuffer()));
    return NextResponse.json({ ok: true, filas: r.filas, repetidos: r.repetidos });
  } catch (e) {
    const mensaje = e instanceof ErrorPdf ? e.message : "No pudimos procesar el PDF. Sube el archivo CSV con las columnas codigo y descripcion.";
    return NextResponse.json({ ok: false, error: mensaje }, { status: 422 });
  }
}
