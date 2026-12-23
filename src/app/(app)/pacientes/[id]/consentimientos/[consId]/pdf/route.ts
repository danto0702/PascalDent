import { NextResponse } from "next/server";
import { contextoHistoria } from "@/lib/historia/data.server";
import { contextoFirmaRecepcion } from "@/lib/historia/recepcion.server";
import { sha256Hex } from "@/lib/historia/consentimiento";

const UUID = /^[0-9a-f-]{36}$/i;
const SIN_CACHE = { "Cache-Control": "private, no-store" };

/**
 * Entrega el PDF firmado con PascalSign de un consentimiento. Baja el archivo del bucket privado con la sesión del usuario
 * (la RLS del bucket decide), comprueba que su SHA-256 sea el que se guardó al firmar y deja constancia de la lectura.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; consId: string }> }) {
  const { id, consId } = await params;
  if (!UUID.test(id) || !UUID.test(consId)) return new NextResponse("No encontrado", { status: 404, headers: SIN_CACHE });
  const historia = await contextoHistoria();
  if (!historia) return new NextResponse("Tu sesión terminó. Vuelve a entrar.", { status: 401, headers: SIN_CACHE });
  // Recepción no lee la historia: solo abre los que ella hizo firmar (la RLS filtra los demás).
  const recepcion = historia.acceso.puedeLeer && historia.modulos.consentimientos ? null : await contextoFirmaRecepcion();
  const ctx = recepcion ?? historia;
  if (!recepcion && (!historia.acceso.puedeLeer || !historia.modulos.consentimientos)) return new NextResponse("No encontrado", { status: 404, headers: SIN_CACHE });
  const { data: c } = await ctx.supabase.from("patient_consents").select("pdf_path, pdf_sha256, template_codigo").eq("id", consId).eq("patient_id", id).maybeSingle();
  if (!c?.pdf_path || !c.pdf_sha256) return new NextResponse("Este consentimiento no tiene PDF firmado.", { status: 404, headers: SIN_CACHE });
  // Abrir el PDF también es abrir la historia: queda en la auditoría de lectura.
  const { error: audit } = await (recepcion ? ctx.supabase.rpc("log_consent_access", { p_consent: consId }) : ctx.supabase.rpc("log_record_access", { p_patient: id }));
  if (audit) return new NextResponse("No encontrado", { status: 404, headers: SIN_CACHE });
  const { data, error } = await ctx.supabase.storage.from("pascaldent-firmas").download(c.pdf_path as string);
  if (error || !data) return new NextResponse("No pudimos leer el PDF firmado.", { status: 502, headers: SIN_CACHE });
  const bytes = new Uint8Array(await data.arrayBuffer());
  if (sha256Hex(bytes) !== c.pdf_sha256) return new NextResponse("El PDF no coincide con la huella guardada al firmar. No se entrega.", { status: 409, headers: SIN_CACHE });
  const nombre = `consentimiento-${String(c.template_codigo).replace(/[^a-z0-9_-]/gi, "")}-firmado.pdf`;
  return new NextResponse(Buffer.from(bytes), { status: 200, headers: { ...SIN_CACHE, "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nombre}"`, "X-Content-Type-Options": "nosniff" } });
}
