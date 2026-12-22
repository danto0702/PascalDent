import { notFound, redirect } from "next/navigation";
import { CajaView } from "@/components/cobros/caja-view";
import { EstadoMarca } from "@/components/shell/estado-marca";
import {
  buscarRecibos, cargarCajaAbierta, cargarCuentasPorCobrar, cargarEncabezado, cargarHistorialCajas, cargarMedios, cargarMovimientosDia, cargarPorVerificar, cargarResumenCaja, cargarUsuariosClinica, contextoCobros,
} from "@/lib/cobros/data.server";

export const metadata = { title: "Caja" };

export default async function CajaPage({ searchParams }: { searchParams: Promise<{ pestana?: string }> }) {
  const { pestana } = await searchParams;
  const ctx = await contextoCobros();
  if (!ctx) redirect("/login");
  if (!ctx.acceso.puedeVer) notFound();
  if (!ctx.acceso.puedeCobrar) {
    return <EstadoMarca compacto titulo="Tu usuario no cobra" href="/pacientes" accion="Ir a pacientes">Puedes ver el estado de cuenta de cada paciente en su ficha. Los cobros los hacen recepción, caja o la administración.</EstadoMarca>;
  }
  const caja = await cargarCajaAbierta(ctx);
  const [medios, resumen, movimientos, historial, cuentas, recibos, usuarios, enc, pendientes] = await Promise.all([
    cargarMedios(ctx), caja ? cargarResumenCaja(ctx, caja.id) : Promise.resolve(null), cargarMovimientosDia(ctx), cargarHistorialCajas(ctx), cargarCuentasPorCobrar(ctx),
    buscarRecibos(ctx, ""), ctx.acceso.veTodasLasCajas ? cargarUsuariosClinica(ctx) : Promise.resolve([]), cargarEncabezado(ctx), cargarPorVerificar(ctx),
  ]);
  return (
    <main className="mx-auto grid max-w-6xl gap-5 p-4 lg:p-8">
      <header>
        <h1 className="text-3xl font-bold text-marino-900">Caja</h1>
        <p className="mt-1 text-base text-tinta-suave">Abre tu caja, recibe abonos desde la ficha de cada paciente, revisa lo que entró y cierra con el conteo.</p>
      </header>
      <CajaView key={pestana ?? "hoy"} pestana={pestana} datos={{ caja, resumen, movimientos, historial, cuentas, recibos, medios, usuarios: Object.fromEntries(usuarios.map((u) => [u.id, u.nombre])), clinica: enc.clinica, veTodas: ctx.acceso.veTodasLasCajas, puedeAnular: ctx.acceso.puedeAnular, pendientes, puedeVerificar: ctx.acceso.puedeVerificar }} />
    </main>
  );
}
