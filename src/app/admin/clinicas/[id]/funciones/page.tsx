import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FeatureMatrix } from "@/components/admin/feature-matrix";
import { Badge } from "@/components/ui/badge";
import { MODE_LABEL } from "@/lib/admin-schemas";
import { loadClinicFeatureInput } from "@/lib/admin-data.server";
import { requirePlatformAdmin } from "@/lib/auth.server";

export const metadata = { title: "Funciones de la clínica" };

export default async function FuncionesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requirePlatformAdmin();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await loadClinicFeatureInput(supabase, id);
  if (!data) notFound();
  const { clinic, plan, input } = data;
  return (
    <div>
      <Link href="/admin/clinicas" className="enlace inline-flex min-h-11 items-center gap-1.5"><ArrowLeft aria-hidden="true" className="size-4" />Clínicas</Link>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="text-3xl font-bold text-marino-900">Funciones · {clinic.name}</h1>
        <Badge tone="neutro">Plan {plan.name}</Badge>
        <Badge tone="neutro">Modo {MODE_LABEL[clinic.ui_mode_code as keyof typeof MODE_LABEL] ?? clinic.ui_mode_code}</Badge>
        <Link href={`/admin/clinicas/${clinic.id}`} className="enlace ml-auto flex min-h-11 items-center">Editar plan, modo y estado</Link>
      </div>
      <div className="mt-4"><FeatureMatrix clinicId={clinic.id} input={input} /></div>
    </div>
  );
}
