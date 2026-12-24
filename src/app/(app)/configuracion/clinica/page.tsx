import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MembreteForm } from "@/components/membrete/membrete-form";
import { EstadoMarca } from "@/components/shell/estado-marca";
import { getSessionState } from "@/lib/auth.server";
import { cargarFilaMembrete, cargarLogo } from "@/lib/membrete/data.server";
import { nitLegible } from "@/lib/membrete/membrete";

export const metadata = { title: "Datos y logotipo" };

export default async function ClinicaPage() {
  const s = await getSessionState();
  if (!s) redirect("/login");
  const clinicId = s.profile?.clinic_id;
  if (!clinicId || !["owner", "admin"].includes(s.profile?.roleCode ?? "")) {
    return <EstadoMarca compacto titulo="Solo para el dueño o un administrador" href="/configuracion" accion="Volver a Configuración">Los datos y el logotipo los cambia el dueño o un administrador de la clínica.</EstadoMarca>;
  }
  const d = await cargarFilaMembrete(s.supabase, clinicId);
  // La primera vez se propone el NIT y la razón social que ya estén en RIPS.
  const rips = d.fila ? null : (await s.supabase.from("clinic_rips_settings").select("nit, razon_social").maybeSingle()).data;
  const nit = d.fila ? d.fila.nit : ((rips?.nit as string | null | undefined) ?? null);
  return (
    <main className="mx-auto grid max-w-6xl grid-cols-1 gap-5 p-4 lg:p-8">
      <Link href="/configuracion" className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Configuración</Link>
      <MembreteForm
        logoInicial={await cargarLogo(s.supabase, d.fila?.logo_path)}
        inicial={{
          nombre: d.clinica, razon_social: d.fila?.razon_social ?? (rips?.razon_social as string | null | undefined) ?? "", nit: nit ? nitLegible(nit) : "", direccion: d.direccion ?? "", ciudad: d.fila?.ciudad ?? "",
          telefono: d.telefono ?? "", correo: d.fila?.correo ?? "", web: d.fila?.web ?? "", pie: d.fila?.pie ?? "",
        }}
      />
    </main>
  );
}
