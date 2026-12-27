import { redirect } from "next/navigation";
import { Bienvenida } from "@/components/inicio/bienvenida";
import { InicioView } from "@/components/inicio/inicio-view";
import { Alert } from "@/components/ui/alert";
import { getSessionState } from "@/lib/auth.server";
import { nombreCorto, saludo, type Resumen } from "@/lib/inicio/resumen";

export const dynamic = "force-dynamic";
export const metadata = { title: "Inicio" };

export default async function InicioPage({ searchParams }: { searchParams: Promise<{ bienvenida?: string | string[] }> }) {
  const s = await getSessionState();
  if (!s) redirect("/login");
  if (!s.profile?.clinic_id) {
    // El super administrador sin clínica tiene su consola; una cuenta sin clínica no tiene qué resumir.
    if (s.profile?.is_platform_admin) redirect("/admin");
    return <main className="mx-auto max-w-3xl p-4 lg:p-8"><Alert tone="aviso" title="Tu cuenta no tiene clínica">Pídele al administrador de la plataforma que la asigne a tu clínica.</Alert></main>;
  }
  const [{ data, error }, membrete] = await Promise.all([
    s.supabase.rpc("home_summary"),
    ["owner", "admin"].includes(s.profile.roleCode ?? "") ? s.supabase.from("clinic_letterhead").select("clinic_id", { count: "exact", head: true }) : null,
  ]);
  const resumen = data as Resumen | null;
  if (resumen?.pasos && membrete && membrete.count !== null) resumen.pasos.membrete = membrete.count > 0;
  const ahora = new Date();
  const hora = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Bogota", hour: "2-digit", hourCycle: "h23" }).format(ahora));
  const nombre = nombreCorto(s.profile.full_name);
  const fecha = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", weekday: "long", day: "numeric", month: "long" }).format(ahora);
  return (
    <main className="mx-auto grid max-w-6xl gap-6 p-4 lg:p-8">
      <Bienvenida usuario={s.user.id} nombre={nombre} pedida={(await searchParams).bienvenida === "1"} />
      <header>
        <h1 className="text-2xl font-bold text-marino-900 sm:text-3xl">{nombre ? `${saludo(hora)}, ${nombre}` : saludo(hora)}</h1>
        <p className="mt-1 text-base text-tinta-suave first-letter:uppercase">{fecha}</p>
      </header>
      {error || !resumen ? <Alert tone="peligro">No pudimos cargar el resumen de hoy. Intenta de nuevo actualizando la página.</Alert> : <InicioView resumen={resumen} />}
    </main>
  );
}
