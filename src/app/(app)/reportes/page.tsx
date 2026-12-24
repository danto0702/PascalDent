import { notFound, redirect } from "next/navigation";
import { ReportesView, type PestanaReporte } from "@/components/reportes/reportes-view";
import { EstadoMarca } from "@/components/shell/estado-marca";
import { cargarMedios, cargarUsuariosClinica, contextoCobros } from "@/lib/cobros/data.server";

export const metadata = { title: "Reportes" };

export default async function ReportesPage() {
  const ctx = await contextoCobros();
  if (!ctx) redirect("/login");
  if (!ctx.acceso.puedeReporte) {
    if (ctx.rol === "recepcion" || ctx.rol === "profesional" || ctx.rol === "asistente" || ctx.rol === "auxiliar") {
      return <EstadoMarca compacto titulo="Los reportes son de la administración" href="/inicio" accion="Volver al inicio">El reporte de recaudo lo ven el dueño, los administradores y caja.</EstadoMarca>;
    }
    notFound();
  }
  // Caja ve solo el recaudo. Los reportes de gestión son del dueño y los administradores, y cada uno pide su módulo.
  const admin = ctx.rol === "owner" || ctx.rol === "admin";
  const activa = async (code: string) => (await ctx.supabase.rpc("feature_enabled", { clinic: ctx.clinicId, user: ctx.userId, code })).data === true;
  const [medios, usuarios, presupuestos, agenda] = await Promise.all([cargarMedios(ctx), cargarUsuariosClinica(ctx), admin ? activa("presupuestos") : false, admin ? activa("agenda") : false]);
  const pestanas: PestanaReporte[] = ["recaudo", ...(presupuestos ? ["produccion", "servicios"] as const : []), ...(agenda ? ["citas"] as const : []), ...(presupuestos ? ["presupuestos"] as const : [])];
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
  return (
    <main className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-5 p-4 lg:p-8">
      <header>
        <h1 className="text-3xl font-bold text-marino-900">Reportes</h1>
        <p className="mt-1 text-base text-tinta-suave">{pestanas.length > 1 ? "Elige las fechas y el reporte que quieres ver." : "Recaudo por fechas, medio de pago y usuario."}</p>
      </header>
      <ReportesView pestanas={pestanas} medios={medios} usuarios={usuarios} hoy={hoy} />
    </main>
  );
}
