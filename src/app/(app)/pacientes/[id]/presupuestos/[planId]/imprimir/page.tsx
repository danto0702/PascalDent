import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BotonImprimir } from "@/components/historia/boton-imprimir";
import { PlanImpresion } from "@/components/presupuestos/plan-impresion";
import { fechaHora } from "@/lib/historia/formato";
import { cargarMembrete } from "@/lib/membrete/data.server";
import { obtenerPaciente } from "@/lib/pacientes/data.server";
import { cargarPlan, contextoPresupuestos } from "@/lib/presupuestos/data.server";

export const metadata = { title: "Imprimir presupuesto" };

export default async function ImprimirPresupuestoPage({ params }: { params: Promise<{ id: string; planId: string }> }) {
  const { id, planId } = await params;
  const ctx = await contextoPresupuestos();
  if (!ctx) redirect("/login");
  if (!ctx.acceso.puedeLeer) notFound();
  const paciente = await obtenerPaciente(ctx.supabase, id);
  if (!paciente) notFound();
  const [plan, clinica] = await Promise.all([cargarPlan(ctx, id, planId), cargarMembrete(ctx.supabase, ctx.clinicId)]);
  if (!plan) notFound();
  let firma: string | null = null;
  if (plan.aceptacion?.con_firma) {
    const { data: fila } = await ctx.supabase.from("treatment_plan_acceptances").select("firma_path").eq("plan_id", planId).maybeSingle();
    const ruta = fila?.firma_path as string | null | undefined;
    if (ruta) {
      const { data } = await ctx.supabase.storage.from("pascaldent-presupuestos").download(ruta);
      if (data) firma = `data:image/png;base64,${Buffer.from(await data.arrayBuffer()).toString("base64")}`;
    }
  }
  return (
    <main className="p-4 lg:p-8 print:p-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center gap-3 print:hidden">
        <Link href={`/pacientes/${id}?pestana=presupuestos&plan=${planId}`} className="inline-flex min-h-11 items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Volver al presupuesto</Link>
        <div className="ml-auto"><BotonImprimir /></div>
      </div>
      <PlanImpresion clinica={clinica} paciente={paciente} plan={plan} firmaDataUrl={firma} impresoEn={fechaHora(new Date().toISOString())} />
    </main>
  );
}
