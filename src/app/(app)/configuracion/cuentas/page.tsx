import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CuentasView } from "@/components/cobros/cuentas-view";
import { EstadoMarca } from "@/components/shell/estado-marca";
import { cargarCuentasConQr, contextoCobros } from "@/lib/cobros/data.server";

export const metadata = { title: "Cuentas y QR" };

export default async function CuentasPage() {
  const ctx = await contextoCobros();
  if (!ctx) redirect("/login");
  if (!ctx.acceso.puedeConfigurarCuentas) {
    return <EstadoMarca compacto titulo="Solo para el dueño o un administrador" href="/configuracion" accion="Volver a Configuración">Las cuentas y los QR de cobro los cambia el dueño o un administrador de la clínica.</EstadoMarca>;
  }
  const cuentas = await cargarCuentasConQr(ctx);
  return (
    <main className="mx-auto grid max-w-4xl gap-5 p-4 lg:p-8">
      <Link href="/configuracion" className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Configuración</Link>
      <CuentasView inicial={cuentas} />
    </main>
  );
}
