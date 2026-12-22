import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { NuevoRips } from "@/components/rips/nuevo-rips";
import { SoloAdminRips } from "@/components/rips/solo-admin";
import { Alert } from "@/components/ui/alert";
import { fechaColombia } from "@/lib/rips/documento";
import { cargarListas, contextoRips } from "@/lib/rips/data.server";

export const metadata = { title: "Nuevo RIPS" };

export default async function NuevoRipsPage() {
  const ctx = await contextoRips();
  if (!ctx) redirect("/inicio");
  if (!ctx.admin) return <SoloAdminRips />;
  const [listas, sedes, convenios, ajustes] = await Promise.all([
    cargarListas(ctx.supabase, ["coberturaPlan", "modalidadPago"]),
    ctx.supabase.from("branches").select("id, name").eq("clinic_id", ctx.clinicId).order("name"),
    // Con el módulo de convenios apagado la RLS devuelve la lista vacía.
    ctx.supabase.from("agreements").select("id, nombre, cobertura_plan, modalidad_pago").eq("activo", true).order("nombre"),
    ctx.supabase.from("clinic_rips_settings").select("factura_electronica").maybeSingle(),
  ]);
  if (ajustes.data?.factura_electronica === false) redirect("/rips");
  return (
    <main className="mx-auto grid max-w-3xl gap-5 p-4 lg:p-8">
      <Link href="/rips" className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />RIPS</Link>
      <h1 className="text-2xl font-bold text-marino-900">Nuevo RIPS</h1>
      {sedes.error || !sedes.data?.length ? <Alert tone="peligro">No encontramos las sedes de la clínica.</Alert> : (
        <NuevoRips
          hoy={fechaColombia(new Date())}
          sedes={sedes.data as Array<{ id: string; name: string }>}
          convenios={(convenios.data ?? []) as Array<{ id: string; nombre: string; cobertura_plan: string | null; modalidad_pago: string | null }>}
          coberturas={listas.coberturaPlan.opciones}
          modalidades={listas.modalidadPago.opciones}
        />
      )}
    </main>
  );
}
