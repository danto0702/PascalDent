import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ServiciosView } from "@/components/presupuestos/servicios-view";
import { EstadoMarca } from "@/components/shell/estado-marca";
import { contextoPresupuestos, cargarServicios } from "@/lib/presupuestos/data.server";

export const metadata = { title: "Servicios y precios" };

export default async function ServiciosPage() {
  const ctx = await contextoPresupuestos();
  if (!ctx) redirect("/login");
  if (!ctx.acceso.puedeCatalogo) {
    return <EstadoMarca compacto titulo="Solo para el dueño o un administrador" href="/configuracion" accion="Volver a Configuración">Los servicios y los precios los cambia el dueño o un administrador de la clínica.</EstadoMarca>;
  }
  const [servicios, { count }] = await Promise.all([cargarServicios(ctx), ctx.supabase.from("cups_catalog").select("codigo", { count: "exact", head: true }).limit(1)]);
  return (
    <main className="mx-auto grid max-w-5xl gap-5 p-4 lg:p-8">
      <Link href="/configuracion" className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Configuración</Link>
      <ServiciosView inicial={servicios} cupsConDatos={(count ?? 0) > 0} />
    </main>
  );
}
