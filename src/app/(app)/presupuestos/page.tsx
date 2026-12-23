import Link from "next/link";
import { redirect } from "next/navigation";
import { EstadoMarca } from "@/components/shell/estado-marca";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { cargarPlanesClinica, contextoPresupuestos } from "@/lib/presupuestos/data.server";
import { formatoCop } from "@/lib/presupuestos/dinero";
import { ESTADO_PLAN_LABEL, ESTADO_PLAN_TONO, ESTADOS_PLAN } from "@/lib/presupuestos/estados";
import { fechaLargaIso, tituloPlan } from "@/lib/presupuestos/resumen";

export const metadata = { title: "Presupuestos" };

export default async function PresupuestosPage({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const { estado: pedido } = await searchParams;
  const ctx = await contextoPresupuestos();
  if (!ctx) redirect("/login");
  if (!ctx.acceso.puedeLeer) {
    return <EstadoMarca compacto titulo="Sin acceso a los presupuestos" href="/pacientes" accion="Ir a Pacientes">Tu rol no consulta presupuestos.</EstadoMarca>;
  }
  const estado = ESTADOS_PLAN.find((e) => e === pedido) ?? null;
  const planes = await cargarPlanesClinica(ctx, estado);
  const filtros: Array<{ clave: string | null; texto: string }> = [{ clave: null, texto: "Todos" }, ...ESTADOS_PLAN.map((e) => ({ clave: e as string | null, texto: ESTADO_PLAN_LABEL[e] }))];
  return (
    <main className="mx-auto grid max-w-5xl gap-5 p-4 lg:p-8">
      <header>
        <h1 className="text-2xl font-bold text-marino-900">Presupuestos</h1>
        <p className="mt-1 text-base text-tinta-suave">Todos los presupuestos de la clínica. Para crear uno nuevo, abre la ficha del paciente y entra a la pestaña Presupuestos.</p>
      </header>
      <nav aria-label="Filtrar por estado" className="flex flex-wrap gap-2">
        {filtros.map((f) => {
          const activo = (f.clave ?? null) === estado;
          return (
            <Link key={f.texto} href={f.clave ? `/presupuestos?estado=${f.clave}` : "/presupuestos"} aria-current={activo ? "page" : undefined}
              className={cn("inline-flex min-h-11 items-center rounded-lg border px-4 text-base font-semibold no-underline", activo ? "border-marino-900 bg-marino-900 text-white" : "border-linea-fuerte bg-superficie text-marino-900 hover:bg-marino-50")}>
              {f.texto}
            </Link>
          );
        })}
      </nav>
      {planes.length ? (
        <ul className="grid gap-3" aria-label="Presupuestos">
          {planes.map((p) => (
            <li key={p.id}>
              <Link href={`/pacientes/${p.patient_id}?pestana=presupuestos&plan=${p.id}`} className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-linea bg-superficie p-4 no-underline hover:border-marino-400 hover:bg-marino-50">
                <span className="min-w-52 flex-1">
                  <span className="block text-lg font-bold text-marino-900">{p.paciente}</span>
                  <span className="datos block text-sm text-tinta-suave">{tituloPlan(p)} · {fechaLargaIso(p.created_at)} · vigente hasta {fechaLargaIso(p.vigencia_hasta)}</span>
                </span>
                <Badge tone={ESTADO_PLAN_TONO[p.estado]}>{ESTADO_PLAN_LABEL[p.estado]}</Badge>
                <span className="datos min-w-32 text-right text-xl font-bold whitespace-nowrap text-marino-900">{formatoCop(p.total)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-6 text-base text-tinta-suave">{estado ? `No hay presupuestos en estado «${ESTADO_PLAN_LABEL[estado]}».` : "Aún no hay presupuestos. Se crean desde la ficha de cada paciente."}</p>
      )}
    </main>
  );
}
