import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FichaPaciente } from "@/components/pacientes/ficha-paciente";
import { contextoHistoria } from "@/lib/historia/data.server";
import { contextoFirmaRecepcion } from "@/lib/historia/recepcion.server";
import { cargarCuenta, contextoCobros } from "@/lib/cobros/data.server";
import { contextoPresupuestos } from "@/lib/presupuestos/data.server";
import { proximasCitasDePaciente } from "@/lib/agenda/data.server";
import { cargarListas, puedeLlenarRipsPaciente } from "@/lib/rips/data.server";
import { buscadorMunicipio } from "@/lib/pacientes/municipios.server";
import { cargarConfigCampos, contextoPacientes, obtenerPaciente } from "@/lib/pacientes/data.server";

export const metadata = { title: "Ficha del paciente" };

export default async function FichaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pestana?: string; plan?: string }> }) {
  const { id } = await params;
  const { pestana, plan } = await searchParams;
  const ctx = await contextoPacientes();
  if (!ctx) redirect("/login");
  const paciente = await obtenerPaciente(ctx.supabase, id);
  if (!paciente) notFound();
  const [config, proximas, hist] = await Promise.all([cargarConfigCampos(ctx.supabase), proximasCitasDePaciente(ctx, id), contextoHistoria()]);
  const [pre, cob, llenaRips, firma] = await Promise.all([contextoPresupuestos(), contextoCobros(), puedeLlenarRipsPaciente(ctx.supabase), contextoFirmaRecepcion()]);
  const rips = llenaRips ? await cargarListas(ctx.supabase, ["RIPSTipoUsuarioVersion2", "Pais"]) : null;
  const municipios = await buscadorMunicipio(ctx.supabase, paciente.municipio_codigo);
  const cuenta = cob?.acceso.puedeVer ? await cargarCuenta(cob, id) : null;
  return (
    <main className="mx-auto grid max-w-6xl grid-cols-1 gap-5 p-4 lg:p-8">
      <Link href="/pacientes" className="inline-flex min-h-11 items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Pacientes</Link>
      <FichaPaciente rips={rips} municipios={municipios} paciente={paciente} config={config} modo={ctx.modo} proximas={proximas} historia={hist?.acceso.puedeLeer === true} firmaRecepcion={firma !== null} presupuestos={pre?.acceso.puedeLeer === true} cuenta={cob?.acceso.puedeVer === true} saldo={cuenta ? { debe: cuenta.debe, favor: cuenta.saldo_favor } : null} pestanaInicial={pestana} planInicial={plan && /^[0-9a-f-]{36}$/i.test(plan) ? plan : undefined} />
    </main>
  );
}
