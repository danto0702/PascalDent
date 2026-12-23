import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { InstruccionesForm } from "@/components/suscripciones/formularios";
import { EstadoSus } from "@/components/suscripciones/vista";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { fechaLarga } from "@/lib/agenda/tiempo";
import { formatCop, STATUS_LABEL } from "@/lib/admin-schemas";
import { requirePlatformAdmin } from "@/lib/auth.server";
import type { Suscripcion } from "@/lib/suscripciones";

export const metadata = { title: "Cobros de suscripciones" };

export default async function SuscripcionesPage() {
  const { supabase } = await requirePlatformAdmin();
  const [{ data, error }, { data: ajustes }] = await Promise.all([supabase.rpc("subscriptions_overview"), supabase.from("platform_settings").select("instrucciones_pago").maybeSingle()]);
  // Llegan por fecha de vencimiento: arriba lo más urgente.
  const lista = (data ?? []) as Suscripcion[];
  const cobrables = lista.filter((s) => s.estado_clinica === "activa");
  const mensual = cobrables.reduce((t, s) => t + (s.valor_mes ?? 0), 0);
  const pendientes = cobrables.filter((s) => s.estado === "en_gracia" || s.estado === "vencida").length;
  return (
    <div className="max-w-4xl">
      <h1 className="text-3xl font-bold text-marino-900">Cobros de suscripciones</h1>
      <p className="mt-1 text-base text-tinta-suave" data-datos="">
        {cobrables.length} {cobrables.length === 1 ? "clínica activa" : "clínicas activas"} por {formatCop(mensual)} al mes. {pendientes ? `${pendientes} con pago pendiente.` : "Ninguna con pago pendiente."}
      </p>
      {error ? <Alert tone="peligro" className="mt-5">No pudimos cargar las suscripciones. Actualiza la página.</Alert> : null}
      <ul className="mt-6 grid gap-3">
        {lista.map((s) => (
          <li key={s.clinic_id}>
            <Link href={`/admin/suscripciones/${s.clinic_id}`} className="flex items-center gap-3 rounded-lg border border-linea-fuerte bg-superficie p-4 no-underline hover:border-marino-400 hover:bg-marino-50">
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2"><span className="text-lg font-bold text-marino-900">{s.clinica}</span><EstadoSus s={s} />{s.estado_clinica !== "activa" ? <Badge>{STATUS_LABEL[s.estado_clinica]}</Badge> : null}</span>
                <span className="mt-1 block text-base text-tinta" data-datos="">Plan {s.plan} · {s.profesionales} {s.profesionales === 1 ? "profesional" : "profesionales"} · {formatCop(s.valor_mes)} al mes</span>
                <span className="block text-base text-tinta-suave">{s.vence ? `Vence el ${fechaLarga(s.vence, true)}` : "Registra un pago o pon una fecha para empezar"}</span>
              </span>
              <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-marino-700" />
            </Link>
          </li>
        ))}
      </ul>
      <section className="mt-8 rounded-lg border border-linea bg-superficie p-5">
        <h2 className="text-xl font-bold text-marino-900">Instrucciones de pago</h2>
        <p className="mt-1 mb-4 text-base text-tinta-suave">Las ve el dueño o administrador de cada clínica en «Configuración», «Mi suscripción».</p>
        <InstruccionesForm texto={ajustes?.instrucciones_pago ?? ""} />
      </section>
    </div>
  );
}
