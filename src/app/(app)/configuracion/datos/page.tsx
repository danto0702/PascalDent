import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DescargarDatos } from "@/components/descarga/descargar-datos";
import { EstadoMarca } from "@/components/shell/estado-marca";
import { getSessionState } from "@/lib/auth.server";
import { fechaHora } from "@/lib/historia/formato";

export const metadata = { title: "Descargar mis datos" };

export default async function DatosPage() {
  const s = await getSessionState();
  if (!s) redirect("/login");
  if (!s.profile?.clinic_id || s.profile.roleCode !== "owner" || !s.user.email) {
    return <EstadoMarca compacto titulo="Solo para el dueño de la clínica" href="/configuracion" accion="Volver a Configuración">Este archivo trae todas las historias y los pagos. Por eso solo lo descarga el dueño, con su propio usuario.</EstadoMarca>;
  }
  const { data } = await s.supabase.from("audit_log").select("created_at").eq("clinic_id", s.profile.clinic_id).eq("action", "datos.descarga").order("created_at", { ascending: false }).limit(1).maybeSingle();
  return (
    <main className="mx-auto grid max-w-3xl grid-cols-1 gap-5 p-4 lg:p-8">
      <Link href="/configuracion" className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Configuración</Link>
      <header>
        <h1 className="text-2xl font-bold text-marino-900">Descargar mis datos</h1>
        <p className="mt-1 max-w-prose text-base text-tinta-suave">La información es de tu clínica. Descárgala cuando quieras, en un solo archivo que abres sin PascalDent.</p>
      </header>
      <DescargarDatos email={s.user.email} ultima={data ? fechaHora(data.created_at as string) : null} />
    </main>
  );
}
