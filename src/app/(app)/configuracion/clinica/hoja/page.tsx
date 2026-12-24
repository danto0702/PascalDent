import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BotonImprimir } from "@/components/historia/boton-imprimir";
import { EncabezadoMembrete, PieMembrete } from "@/components/membrete/membrete";
import { getSessionState } from "@/lib/auth.server";
import { cargarMembrete } from "@/lib/membrete/data.server";

export const metadata = { title: "Hoja con membrete" };

/** Hoja en blanco con el membrete: para cartas, certificados o lo que se escriba a mano. */
export default async function HojaPage() {
  const s = await getSessionState();
  if (!s) redirect("/login");
  const clinicId = s.profile?.clinic_id;
  if (!clinicId) redirect("/configuracion");
  const m = await cargarMembrete(s.supabase, clinicId);
  return (
    <main className="p-4 lg:p-8 print:p-0">
      <style>{"@media print { @page { size: letter; margin: 14mm; } }"}</style>
      <div className="mx-auto mb-4 flex max-w-[216mm] flex-wrap items-center gap-3 print:hidden">
        <Link href="/configuracion/clinica" className="inline-flex min-h-11 items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Datos y logotipo</Link>
        <div className="ml-auto"><BotonImprimir /></div>
      </div>
      <article aria-label="Hoja con membrete" className="mx-auto flex min-h-[245mm] max-w-[216mm] flex-col bg-superficie p-6 text-tinta print:p-0">
        <EncabezadoMembrete m={m} />
        <div className="flex-1" />
        <PieMembrete m={m} />
      </article>
    </main>
  );
}
