import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BotonImprimir } from "@/components/historia/boton-imprimir";
import { HistoriaImpresion } from "@/components/historia/historia-impresion";
import { cargarHistoria, contextoHistoria } from "@/lib/historia/data.server";
import { fechaHora } from "@/lib/historia/formato";
import { cargarImagenes } from "@/lib/historia/imagenes.server";
import { cargarMembrete } from "@/lib/membrete/data.server";
import { obtenerPaciente } from "@/lib/pacientes/data.server";

export const metadata = { title: "Imprimir historia clínica" };

export default async function ImprimirHistoriaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await contextoHistoria();
  if (!ctx) redirect("/login");
  if (!ctx.acceso.puedeLeer) notFound();
  const paciente = await obtenerPaciente(ctx.supabase, id);
  if (!paciente) notFound();
  // Imprimir también es abrir la historia: queda en la auditoría de lectura.
  const { error } = await ctx.supabase.rpc("log_record_access", { p_patient: id });
  if (error) notFound();
  const [datos, imagenes, clinica, perfil] = await Promise.all([
    cargarHistoria(ctx, id),
    cargarImagenes(ctx, id),
    cargarMembrete(ctx.supabase, ctx.clinicId),
    ctx.supabase.from("profiles").select("full_name").eq("user_id", ctx.userId).maybeSingle(),
  ]);
  return (
    <main className="p-4 lg:p-8 print:p-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center gap-3 print:hidden">
        <Link href={`/pacientes/${id}`} className="inline-flex min-h-11 items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Volver a la ficha</Link>
        <div className="ml-auto"><BotonImprimir /></div>
      </div>
      <HistoriaImpresion clinica={clinica} paciente={paciente} datos={datos} imagenes={imagenes} impresoPor={(perfil.data?.full_name as string | null) ?? "Usuario"} impresoEn={fechaHora(new Date().toISOString())} />
    </main>
  );
}
