import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BotonImprimir } from "@/components/historia/boton-imprimir";
import { ReciboImpresion, type FormatoRecibo } from "@/components/cobros/recibo-impresion";
import { cargarRecibo, contextoCobros } from "@/lib/cobros/data.server";
import { cn } from "@/lib/cn";

export const metadata = { title: "Recibo de caja" };
const UUID = /^[0-9a-f-]{36}$/i;

export default async function ReciboPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ formato?: string }> }) {
  const { id } = await params;
  const { formato: f } = await searchParams;
  if (!UUID.test(id)) notFound();
  const ctx = await contextoCobros();
  if (!ctx) redirect("/login");
  if (!ctx.acceso.puedeVer) notFound();
  const recibo = await cargarRecibo(ctx, id);
  if (!recibo) notFound();
  const formato: FormatoRecibo = f === "tira" ? "tira" : "media";
  const pestana = (v: FormatoRecibo) => cn("inline-flex min-h-11 items-center rounded-lg border-2 px-4 text-base font-semibold no-underline", formato === v ? "border-marino-900 bg-marino-900 text-white" : "border-linea-fuerte text-marino-900 hover:bg-marino-50");
  return (
    <main className="p-4 lg:p-8 print:p-0">
      {/* El tamaño del papel depende del formato elegido: media carta (139,7 × 215,9 mm) o tira de 80 mm. */}
      <style>{formato === "tira" ? "@media print { @page { size: 80mm auto; margin: 3mm; } body { font-size: 11pt; } }" : "@media print { @page { size: 139.7mm 215.9mm; margin: 8mm; } body { font-size: 10.5pt; } }"}</style>
      <div className="mx-auto mb-4 flex max-w-3xl flex-wrap items-center gap-3 print:hidden">
        <Link href={`/pacientes/${recibo.patient_id}?pestana=cuenta`} className="inline-flex min-h-11 items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Volver a la cuenta</Link>
        <nav aria-label="Tamaño del papel" className="flex gap-2">
          <Link href={`/caja/recibos/${id}`} className={pestana("media")} aria-current={formato === "media" ? "page" : undefined}>Media carta</Link>
          <Link href={`/caja/recibos/${id}?formato=tira`} className={pestana("tira")} aria-current={formato === "tira" ? "page" : undefined}>Tira de 80 mm</Link>
        </nav>
        <div className="ml-auto"><BotonImprimir /></div>
      </div>
      <ReciboImpresion recibo={recibo} formato={formato} />
    </main>
  );
}
