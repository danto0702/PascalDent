import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FormularioPaciente } from "@/components/pacientes/formulario-paciente";
import { buscadorMunicipio } from "@/lib/pacientes/municipios.server";
import { cargarConfigCampos, contextoPacientes } from "@/lib/pacientes/data.server";
import { cargarListas, puedeLlenarRipsPaciente } from "@/lib/rips/data.server";

export const metadata = { title: "Nuevo paciente" };

export default async function NuevoPacientePage() {
  const ctx = await contextoPacientes();
  if (!ctx) redirect("/login");
  const [config, llenaRips] = await Promise.all([cargarConfigCampos(ctx.supabase), puedeLlenarRipsPaciente(ctx.supabase)]);
  const rips = llenaRips ? await cargarListas(ctx.supabase, ["RIPSTipoUsuarioVersion2", "Pais"]) : null;
  const municipios = await buscadorMunicipio(ctx.supabase);
  return (
    <main className="mx-auto grid max-w-3xl gap-5 p-4 lg:p-8">
      <Link href="/pacientes" className="inline-flex min-h-11 items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Pacientes</Link>
      <h1 className="text-2xl font-bold text-marino-900">Nuevo paciente</h1>
      <FormularioPaciente config={config} modo={ctx.modo} rips={rips} municipios={municipios} />
    </main>
  );
}
