import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FichaPaciente } from "@/components/pacientes/ficha-paciente";
import { cargarConfigCampos, contextoPacientes, obtenerPaciente } from "@/lib/pacientes/data.server";

export const metadata = { title: "Ficha del paciente" };

export default async function FichaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await contextoPacientes();
  if (!ctx) redirect("/login");
  const paciente = await obtenerPaciente(ctx.supabase, id);
  if (!paciente) notFound();
  const config = await cargarConfigCampos(ctx.supabase);
  return (
    <main className="mx-auto grid max-w-4xl gap-5 p-4 lg:p-8">
      <Link href="/pacientes" className="inline-flex min-h-11 items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Pacientes</Link>
      <FichaPaciente paciente={paciente} config={config} modo={ctx.modo} />
    </main>
  );
}
