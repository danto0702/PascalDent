import { CalendarDays, ChevronRight } from "lucide-react";
import Link from "next/link";
import { contextoAgenda, esAdminDeClinica } from "@/lib/agenda/data.server";

export const metadata = { title: "Configuración" };

export default async function ConfiguracionPage() {
  const ctx = await contextoAgenda();
  const esAdmin = ctx ? await esAdminDeClinica(ctx.supabase) : false;
  const agenda = ctx
    ? ((await ctx.supabase.rpc("feature_enabled", { clinic: ctx.clinicId, user: ctx.userId, code: "agenda" })).data === true)
    : false;
  return (
    <main className="mx-auto grid max-w-3xl gap-5 p-4 lg:p-8">
      <header>
        <h1 className="text-2xl font-bold text-marino-900">Configuración</h1>
        <p className="mt-1 text-base text-tinta-suave">Ajusta cómo trabaja tu clínica. Cada módulo se configura por separado.</p>
      </header>
      {agenda && esAdmin ? (
        <Link href="/configuracion/agenda" className="flex min-h-20 items-center gap-4 rounded-lg border border-linea-fuerte bg-superficie p-4 no-underline shadow-sm hover:border-marino-400 hover:bg-marino-50">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-marino-900 text-amarillo-400"><CalendarDays aria-hidden="true" className="size-6" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-bold text-marino-900">Agenda</span>
            <span className="block text-base text-tinta-suave">Duración de las citas, horarios, motivos, profesionales, sobrecupo y mensaje de WhatsApp.</span>
          </span>
          <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-marino-700" />
        </Link>
      ) : (
        <p className="rounded-lg border border-linea bg-superficie p-5 text-base text-tinta-suave">
          {ctx ? "Por ahora no hay opciones de configuración disponibles para tu usuario. Si necesitas cambiar algo, pídeselo al dueño o a un administrador de la clínica." : "Entra con tu usuario para ver la configuración de tu clínica."}
        </p>
      )}
    </main>
  );
}
