import { NextResponse } from "next/server";
import { sha256Hex } from "@/lib/historia/consentimiento";
import { contextoPresupuestos } from "@/lib/presupuestos/data.server";

const UUID = /^[0-9a-f-]{36}$/i;
const SIN_CACHE = { "Cache-Control": "private, no-store" };

/** Entrega el PDF firmado de un presupuesto aceptado: lo baja del bucket privado con la sesión del usuario y comprueba su huella SHA-256. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; planId: string }> }) {
  const { id, planId } = await params;
  if (!UUID.test(id) || !UUID.test(planId)) return new NextResponse("No encontrado", { status: 404, headers: SIN_CACHE });
  const ctx = await contextoPresupuestos();
  if (!ctx) return new NextResponse("Tu sesión terminó. Vuelve a entrar.", { status: 401, headers: SIN_CACHE });
  if (!ctx.acceso.puedeLeer) return new NextResponse("No encontrado", { status: 404, headers: SIN_CACHE });
  const { data: plan } = await ctx.supabase.from("treatment_plans").select("id, numero, version").eq("id", planId).eq("patient_id", id).maybeSingle();
  if (!plan) return new NextResponse("No encontrado", { status: 404, headers: SIN_CACHE });
  const { data: a } = await ctx.supabase.from("treatment_plan_acceptances").select("pdf_path, pdf_sha256").eq("plan_id", planId).maybeSingle();
  if (!a?.pdf_path || !a.pdf_sha256) return new NextResponse("Este presupuesto no tiene PDF firmado.", { status: 404, headers: SIN_CACHE });
  const { data, error } = await ctx.supabase.storage.from("pascaldent-presupuestos").download(a.pdf_path as string);
  if (error || !data) return new NextResponse("No pudimos leer el PDF firmado.", { status: 502, headers: SIN_CACHE });
  const bytes = new Uint8Array(await data.arrayBuffer());
  if (sha256Hex(bytes) !== a.pdf_sha256) return new NextResponse("El PDF no coincide con la huella guardada al firmar. No se entrega.", { status: 409, headers: SIN_CACHE });
  const nombre = `presupuesto-${Number(plan.numero)}-v${Number(plan.version)}-firmado.pdf`;
  return new NextResponse(Buffer.from(bytes), { status: 200, headers: { ...SIN_CACHE, "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nombre}"`, "X-Content-Type-Options": "nosniff" } });
}
