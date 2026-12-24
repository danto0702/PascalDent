import { ArrowLeft, FileText } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LinkButton } from "@/components/ui/link-button";
import { BotonImprimir } from "@/components/historia/boton-imprimir";
import { ConsentimientoImpresion, type ConsentimientoCompleto } from "@/components/historia/consentimiento-impresion";
import { hashDocumento, sha256Hex } from "@/lib/historia/consentimiento";
import { cargarHistoria, contextoHistoria, type ContextoHistoria } from "@/lib/historia/data.server";
import { fechaHora } from "@/lib/historia/formato";
import { cargarMembrete } from "@/lib/membrete/data.server";
import { obtenerPaciente } from "@/lib/pacientes/data.server";

export const metadata = { title: "Consentimiento informado" };

const UUID = /^[0-9a-f-]{36}$/i;

/** Baja la firma del bucket privado con la sesión del usuario (la RLS del bucket decide) y la devuelve en data URL con su sha256. */
async function descargarFirma(ctx: ContextoHistoria, ruta: string | null): Promise<{ url: string; sha256: string } | null> {
  if (!ruta) return null;
  const { data, error } = await ctx.supabase.storage.from("pascaldent-firmas").download(ruta);
  if (error || !data) return null;
  const bytes = new Uint8Array(await data.arrayBuffer());
  return { url: `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`, sha256: sha256Hex(bytes) };
}

/** SHA-256 del PDF firmado que está en el bucket (null si no se pudo leer). */
async function descargarPdf(ctx: ContextoHistoria, ruta: string | null): Promise<string | null> {
  if (!ruta) return null;
  const { data, error } = await ctx.supabase.storage.from("pascaldent-firmas").download(ruta);
  if (error || !data) return null;
  return sha256Hex(new Uint8Array(await data.arrayBuffer()));
}

export default async function ImprimirConsentimientoPage({ params }: { params: Promise<{ id: string; consId: string }> }) {
  const { id, consId } = await params;
  if (!UUID.test(consId)) notFound();
  const ctx = await contextoHistoria();
  if (!ctx) redirect("/login");
  if (!ctx.acceso.puedeLeer || !ctx.modulos.consentimientos) notFound();
  const paciente = await obtenerPaciente(ctx.supabase, id);
  if (!paciente) notFound();
  // Ver o imprimir un consentimiento también es abrir la historia: queda en la auditoría de lectura.
  const { error } = await ctx.supabase.rpc("log_record_access", { p_patient: id });
  if (error) notFound();

  const [fila, anul, clinica, datos] = await Promise.all([
    ctx.supabase.from("patient_consents").select("*").eq("id", consId).eq("patient_id", id).maybeSingle(),
    ctx.supabase.from("consent_voids").select("motivo, created_at, created_by").eq("consent_id", consId).maybeSingle(),
    cargarMembrete(ctx.supabase, ctx.clinicId),
    cargarHistoria(ctx, id),
  ]);
  const c = fila.data as (ConsentimientoCompleto & { firma_paciente_path: string | null; firma_profesional_path: string | null }) | null;
  if (!c) notFound();
  const anulacion = datos.consentimientos.find((x) => x.id === consId)?.anulacion ?? (anul.data ? { motivo: anul.data.motivo as string, created_at: anul.data.created_at as string, autor: null } : null);

  const [fp, fprof, pdf] = await Promise.all([descargarFirma(ctx, c.firma_paciente_path), descargarFirma(ctx, c.firma_profesional_path), descargarPdf(ctx, c.pdf_path)]);
  const recalculado = hashDocumento({
    texto: c.texto_snapshot, firmaPacienteSha256: c.firma_paciente_sha256 ?? c.pdf_sha256 ?? "", firmaProfesionalSha256: c.firma_profesional_sha256,
    firmanteNombre: c.firmante_nombre, firmanteDocumento: c.firmante_documento, firmadoEn: c.firmado_en,
  });
  const pngOk = !c.firma_paciente_path || (!!fp && fp.sha256 === c.firma_paciente_sha256 && (!c.firma_profesional_path || (!!fprof && fprof.sha256 === c.firma_profesional_sha256)));
  const pdfOk = !c.pdf_path || (!!pdf && pdf === c.pdf_sha256);
  const firmasOk = pngOk && pdfOk;

  return (
    <main className="p-4 lg:p-8 print:p-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center gap-3 print:hidden">
        <Link href={`/pacientes/${id}`} className="inline-flex min-h-11 items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Volver a la ficha</Link>
        <div className="ml-auto flex flex-wrap gap-2">
          {c.pdf_path ? <LinkButton href={`/pacientes/${id}/consentimientos/${consId}/pdf`} target="_blank" variant="secundario"><FileText aria-hidden="true" className="size-5" />Abrir el PDF firmado</LinkButton> : null}
          <BotonImprimir />
        </div>
      </div>
      <ConsentimientoImpresion
        clinica={clinica} paciente={paciente} c={{ ...c, anulacion }} firmaPaciente={fp?.url ?? null} firmaProfesional={fprof?.url ?? null}
        verificacion={{ hashOk: recalculado === c.documento_hash, firmasOk }} impresoEn={fechaHora(new Date().toISOString())}
      />
    </main>
  );
}
