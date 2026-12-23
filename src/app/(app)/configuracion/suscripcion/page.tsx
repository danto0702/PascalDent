import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PagosSus, ResumenSus } from "@/components/suscripciones/vista";
import { Alert } from "@/components/ui/alert";
import { getSessionState } from "@/lib/auth.server";
import { avisoSuscripcion, COLUMNAS_PAGO, type PagoSuscripcion, type Suscripcion } from "@/lib/suscripciones";

export const metadata = { title: "Mi suscripción" };

export default async function MiSuscripcionPage() {
  const sesion = await getSessionState();
  if (!sesion) redirect("/login");
  const [{ data, error }, { data: filas }] = await Promise.all([
    sesion.supabase.rpc("my_subscription"),
    sesion.supabase.from("subscription_payments").select(COLUMNAS_PAGO).eq("clinic_id", sesion.profile?.clinic_id ?? "00000000-0000-0000-0000-000000000000").order("created_at", { ascending: false }).limit(60),
  ]);
  const s = data as (Suscripcion & { instrucciones_pago: string | null }) | null;
  const aviso = avisoSuscripcion(s);
  return (
    <main className="mx-auto grid max-w-3xl gap-6 p-4 lg:p-8">
      <header>
        <Link href="/configuracion" className="enlace inline-flex min-h-11 items-center gap-1.5"><ArrowLeft aria-hidden="true" className="size-4" />Configuración</Link>
        <h1 className="mt-1 text-2xl font-bold text-marino-900">Mi suscripción</h1>
      </header>
      {error ? <Alert tone="peligro">No pudimos cargar tu suscripción. Actualiza la página.</Alert> : null}
      {!s && !error ? <p className="rounded-lg border border-linea bg-superficie p-5 text-base text-tinta-suave">Solo el dueño o un administrador de la clínica ve la suscripción.</p> : null}
      {s ? (
        <>
          {aviso ? <Alert tone={aviso.tono} title={aviso.titulo} /> : null}
          <ResumenSus s={s} />
          {s.instrucciones_pago ? (
            <section className="rounded-lg border border-linea bg-superficie p-5"><h2 className="mb-2 text-xl font-bold text-marino-900">Cómo pagar</h2><p className="text-base break-words whitespace-pre-line">{s.instrucciones_pago}</p></section>
          ) : null}
          <section><h2 className="mb-4 text-xl font-bold text-marino-900">Pagos</h2><PagosSus pagos={(filas ?? []) as PagoSuscripcion[]} /></section>
        </>
      ) : null}
    </main>
  );
}
