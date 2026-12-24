import { ArrowLeft, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClinicForm } from "@/components/admin/clinic-form";
import { loadPlans } from "@/lib/admin-data.server";
import { requirePlatformAdmin } from "@/lib/auth.server";

export const metadata = { title: "Editar clínica" };

export default async function EditarClinica({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requirePlatformAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [{ data: clinic }, plans] = await Promise.all([supabase.from("clinics").select("id, name, slug, plan_id, ui_mode_code, status, nivel").eq("id", id).maybeSingle(), loadPlans(supabase)]);
  if (!clinic) notFound();
  return (
    <div className="max-w-2xl">
      <Link href="/admin/clinicas" className="enlace inline-flex min-h-11 items-center gap-1.5"><ArrowLeft aria-hidden="true" className="size-4" />Clínicas</Link>
      <h1 className="mt-1 text-3xl font-bold text-marino-900">{clinic.name}</h1>
      <p className="mt-1 mb-6 text-tinta-suave">Identificador: {clinic.slug}</p>
      <ClinicForm variant="editar" plans={plans.filter((p) => p.en_venta || p.id === clinic.plan_id).map((p) => ({ id: p.id, name: p.en_venta ? p.name : `${p.name} (ya no se ofrece)` }))} initial={{ id: clinic.id, name: clinic.name, slug: clinic.slug, planId: clinic.plan_id, mode: clinic.ui_mode_code, status: clinic.status, nivel: clinic.nivel }} />
      <Link href={`/admin/clinicas/${clinic.id}/funciones`} className="mt-8 inline-flex min-h-12 items-center gap-2 rounded-lg border border-marino-900 bg-superficie px-5 text-base font-semibold text-marino-900 hover:bg-marino-50">
        <SlidersHorizontal aria-hidden="true" className="size-5" />Funciones de esta clínica
      </Link>
    </div>
  );
}
