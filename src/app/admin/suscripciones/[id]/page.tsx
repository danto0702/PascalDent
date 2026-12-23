import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AjusteForm, AnularPago, PagoForm } from "@/components/suscripciones/formularios";
import { PagosSus, ResumenSus } from "@/components/suscripciones/vista";
import { Alert } from "@/components/ui/alert";
import { fechaEnZona } from "@/lib/agenda/tiempo";
import { STATUS_LABEL } from "@/lib/admin-schemas";
import { requirePlatformAdmin } from "@/lib/auth.server";
import { COLUMNAS_PAGO, type PagoSuscripcion, type Suscripcion } from "@/lib/suscripciones";

export const metadata = { title: "Suscripción" };

export default async function SuscripcionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requirePlatformAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [{ data, error }, { data: filas }] = await Promise.all([
    supabase.rpc("subscriptions_overview", { p_clinic: id }),
    supabase.from("subscription_payments").select(COLUMNAS_PAGO).eq("clinic_id", id).order("created_at", { ascending: false }).limit(60),
  ]);
  if (error) return <Alert tone="peligro">No pudimos cargar la suscripción. Actualiza la página.</Alert>;
  const s = ((data ?? []) as Suscripcion[])[0];
  if (!s) notFound();
  const pagos = (filas ?? []) as PagoSuscripcion[];
  const hoy = fechaEnZona(new Date(), "America/Bogota");
  const caja = "rounded-lg border border-linea bg-superficie p-5";
  const titulo = "mb-4 text-xl font-bold text-marino-900";
  return (
    <div className="grid max-w-3xl gap-6">
      <header>
        <Link href="/admin/suscripciones" className="enlace inline-flex min-h-11 items-center gap-1.5"><ArrowLeft aria-hidden="true" className="size-4" />Cobros</Link>
        <h1 className="mt-1 text-3xl font-bold text-marino-900">{s.clinica}</h1>
        <p className="mt-1 text-base text-tinta-suave">Clínica {STATUS_LABEL[s.estado_clinica].toLowerCase()}. <Link href={`/admin/clinicas/${id}`} className="enlace inline-flex min-h-11 items-center">Cambiar plan o suspender</Link></p>
      </header>
      {s.estado === "vencida" && s.estado_clinica === "activa" ? <Alert tone="aviso" title="Está en solo consulta">Puede ver e imprimir todo, pero no guardar cambios. Al registrar un pago vigente vuelve a trabajar normal de inmediato.</Alert> : null}
      <ResumenSus s={s} />
      <section className={caja}><h2 className={titulo}>Registrar un pago</h2><PagoForm s={s} hoy={hoy} /></section>
      <section className={caja}>
        <h2 className="text-xl font-bold text-marino-900">Dar prueba o cambiar la fecha</h2>
        <p className="mt-1 mb-4 text-base text-tinta-suave">Cambia el vencimiento sin registrar dinero.</p>
        <AjusteForm s={s} hoy={hoy} />
      </section>
      <section><h2 className={titulo}>Pagos</h2><PagosSus pagos={pagos} accion={(p) => (!p.anulado_at && p.hasta === s.vence ? <AnularPago clinicId={id} pagoId={p.id} /> : null)} /></section>
    </div>
  );
}
