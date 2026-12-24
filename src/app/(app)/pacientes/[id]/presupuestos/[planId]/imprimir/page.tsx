import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BotonImprimir } from "@/components/historia/boton-imprimir";
import { PlanImpresion } from "@/components/presupuestos/plan-impresion";
import { fechaHora } from "@/lib/historia/formato";
import { cargarMembrete } from "@/lib/membrete/data.server";
import { obtenerPaciente } from "@/lib/pacientes/data.server";
import { cargarPlan, contextoPresupuestos } from "@/lib/presupuestos/data.server";
import { elegirFirma, esModoFirma, type ModoFirma } from "@/lib/presupuestos/firmas";
import { bajarFirma, cargarFirmas } from "@/lib/presupuestos/firmas.server";

export const metadata = { title: "Imprimir presupuesto" };

export default async function ImprimirPresupuestoPage({ params, searchParams }: { params: Promise<{ id: string; planId: string }>; searchParams: Promise<{ firma?: string }> }) {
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
  // La clínica elige qué firma sale; al imprimir uno sin aceptar se puede cambiar solo para esa vez.
  const { modo, firmas } = await cargarFirmas(ctx);
  const pedido = (await searchParams).firma;
  const usado = !plan.aceptacion && esModoFirma(pedido) ? pedido : modo;
  const elegir = (m: ModoFirma) => elegirFirma(m, firmas, plan.professional_id, plan.aceptacion?.aceptado_en);
  const guardada = await bajarFirma(ctx, elegir(usado));
  const hay = !!elegir("profesional");
  return (
    <main className="p-4 lg:p-8 print:p-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center gap-3 print:hidden">
        <Link href={`/pacientes/${id}?pestana=presupuestos&plan=${planId}`} className="inline-flex min-h-11 items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Volver al presupuesto</Link>
        <div className="ml-auto"><BotonImprimir /></div>
      </div>
      {hay && !plan.aceptacion ? (
        <nav aria-label="Firma del presupuesto" className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center gap-2 print:hidden">
          <span className="text-base font-semibold">Firma:</span>
          {([["profesional", "Del profesional"], ["clinica", "De la clínica"], ["ninguna", "Sin firma"]] as const).filter(([m]) => m === "ninguna" || (m === "clinica" ? !!elegir(m) : firmas.some((f) => !f.retirada_en && f.professional_id === plan.professional_id && f.professional_id))).map(([m, t]) => {
            const activa = m === "ninguna" ? !guardada : !!guardada && (m === "clinica") === (guardada.professional_id === null);
            return <Link key={m} replace scroll={false} href={`?firma=${m}`} aria-current={activa ? "true" : undefined} className={`inline-flex min-h-11 items-center rounded-lg border-2 px-4 text-base font-semibold no-underline ${activa ? "border-marino-900 bg-marino-900 text-white" : "border-linea-fuerte bg-superficie text-marino-900 hover:bg-marino-50"}`}>{t}</Link>;
          })}
        </nav>
      ) : null}
      {!hay && !plan.aceptacion ? <p className="mx-auto mb-4 max-w-[210mm] text-base print:hidden"><Link href="/configuracion/firmas" className="enlace">Guarda tu firma o la de la clínica</Link> para que salga sola en los presupuestos.</p> : null}
      <PlanImpresion clinica={clinica} paciente={paciente} plan={plan} firmaDataUrl={firma} firmaClinica={guardada && { nombre: guardada.nombre, cargo: guardada.cargo, dataUrl: guardada.dataUrl }} impresoEn={fechaHora(new Date().toISOString())} />
    </main>
  );
}
