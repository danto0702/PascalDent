import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ConveniosView } from "@/components/presupuestos/convenios-view";
import { EstadoMarca } from "@/components/shell/estado-marca";
import { cargarListas, contextoRips } from "@/lib/rips/data.server";
import { cargarConvenios, cargarServicios, contextoPresupuestos } from "@/lib/presupuestos/data.server";

export const metadata = { title: "Convenios" };

export default async function ConveniosPage() {
  const ctx = await contextoPresupuestos();
  if (!ctx) redirect("/login");
  if (!ctx.acceso.puedeCatalogo || !ctx.acceso.convenios) {
    return <EstadoMarca compacto titulo="Solo para el dueño o un administrador" href="/configuracion" accion="Volver a Configuración">Los convenios los cambia el dueño o un administrador de la clínica.</EstadoMarca>;
  }
  const [conv, servicios, ctxRips] = await Promise.all([cargarConvenios(ctx), cargarServicios(ctx), contextoRips()]);
  const rips = ctxRips ? await cargarListas(ctxRips.supabase, ["coberturaPlan", "modalidadPago"]) : null;
  return (
    <main className="mx-auto grid max-w-5xl gap-5 p-4 lg:p-8">
      <Link href="/configuracion" className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Configuración</Link>
      <ConveniosView inicial={conv.convenios} preciosIniciales={conv.precios} servicios={servicios} rips={rips} />
    </main>
  );
}
