import { notFound, redirect } from "next/navigation";
import { ReporteRecaudo } from "@/components/cobros/reporte-recaudo";
import { EstadoMarca } from "@/components/shell/estado-marca";
import { cargarMedios, cargarUsuariosClinica, contextoCobros } from "@/lib/cobros/data.server";

export const metadata = { title: "Reportes" };

export default async function ReportesPage() {
  const ctx = await contextoCobros();
  if (!ctx) redirect("/login");
  if (!ctx.acceso.puedeReporte) {
    if (ctx.rol === "recepcion" || ctx.rol === "profesional" || ctx.rol === "asistente") {
      return <EstadoMarca compacto titulo="Los reportes son de la administración" href="/" accion="Volver al inicio">El reporte de recaudo lo ven el dueño, los administradores y caja.</EstadoMarca>;
    }
    notFound();
  }
  const [medios, usuarios] = await Promise.all([cargarMedios(ctx), cargarUsuariosClinica(ctx)]);
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  return (
    <main className="mx-auto grid max-w-6xl gap-5 p-4 lg:p-8">
      <header>
        <h1 className="text-3xl font-bold text-marino-900">Reportes</h1>
        <p className="mt-1 text-base text-tinta-suave">Recaudo por fechas, medio de pago y usuario.</p>
      </header>
      <ReporteRecaudo medios={medios} usuarios={usuarios} desdeInicial={`${hoy.slice(0, 8)}01`} hastaInicial={hoy} />
    </main>
  );
}
