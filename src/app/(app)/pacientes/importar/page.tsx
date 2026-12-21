import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ImportarPacientes } from "@/components/pacientes/importar-pacientes";
import { cargarConfigCampos, contextoPacientes } from "@/lib/pacientes/data.server";

export const metadata = { title: "Importar pacientes" };

export default async function ImportarPage() {
  const ctx = await contextoPacientes();
  if (!ctx) redirect("/login");
  const config = await cargarConfigCampos(ctx.supabase);
  return (
    <main className="mx-auto grid max-w-5xl gap-5 p-4 lg:p-8">
      <Link href="/pacientes" className="inline-flex min-h-11 items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Pacientes</Link>
      <h1 className="text-2xl font-bold text-marino-900">Importar pacientes desde Excel</h1>
      <ImportarPacientes config={config} />
    </main>
  );
}
