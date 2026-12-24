import { ClinicForm } from "@/components/admin/clinic-form";
import { loadPlans } from "@/lib/admin-data.server";
import { requirePlatformAdmin } from "@/lib/auth.server";

export const metadata = { title: "Nueva clínica" };

export default async function NuevaClinica() {
  const { supabase } = await requirePlatformAdmin();
  const plans = await loadPlans(supabase);
  return (
    <div className="max-w-2xl">
      <h1 className="text-3xl font-bold text-marino-900">Nueva clínica</h1>
      <p className="mt-1 mb-6 text-tinta-suave">Cuéntanos cómo es y te proponemos el modo y los usuarios. Todo se puede cambiar después.</p>
      <ClinicForm variant="crear" plans={plans.filter((p) => p.en_venta).map((p) => ({ id: p.id, name: p.name }))} />
    </div>
  );
}
