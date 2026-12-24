import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FirmasView, type TarjetaFirma } from "@/components/firmas/firmas-view";
import { EstadoMarca } from "@/components/shell/estado-marca";
import { contextoPresupuestos } from "@/lib/presupuestos/data.server";
import { bajarFirma, cargarFirmas } from "@/lib/presupuestos/firmas.server";

export const metadata = { title: "Firma para presupuestos" };

export default async function FirmasPage() {
  const ctx = await contextoPresupuestos();
  if (!ctx) redirect("/login");
  const admin = ctx.rol === "owner" || ctx.rol === "admin";
  const { data } = await ctx.supabase.from("professionals").select("id, nombre, especialidad, registro_profesional, profile_id").eq("activo", true).order("nombre");
  const todos = (data ?? []) as Array<{ id: string; nombre: string; especialidad: string | null; registro_profesional: string | null; profile_id: string | null }>;
  const visibles = admin ? todos : todos.filter((p) => p.profile_id === ctx.userId);
  if (!ctx.acceso.puedeLeer || (!admin && !visibles.length)) {
    return <EstadoMarca compacto titulo="Aquí guardan su firma los profesionales" href="/configuracion" accion="Volver a Configuración">Tu usuario no está unido a un profesional de la agenda. Si atiendes pacientes, pídele al administrador que lo una en Configuración, Agenda.</EstadoMarca>;
  }
  const [{ modo, firmas }, clinica] = await Promise.all([cargarFirmas(ctx), ctx.supabase.from("clinics").select("name").eq("id", ctx.clinicId).maybeSingle()]);
  const imagen = async (prof: string | null) => {
    const f = await bajarFirma(ctx, firmas.find((x) => x.professional_id === prof && !x.retirada_en) ?? null);
    return f ? { nombre: f.nombre, cargo: f.cargo ?? "", url: f.dataUrl } : null;
  };
  const tarjetas: TarjetaFirma[] = await Promise.all([
    ...(admin ? [(async () => ({ id: null, titulo: "Firma de la clínica", nombre: (clinica.data?.name as string | undefined) ?? "", cargo: "Administración", editable: true, propia: false, firma: await imagen(null) }))()] : []),
    ...visibles.map(async (p) => ({
      id: p.id, titulo: p.nombre, nombre: p.nombre, cargo: [p.especialidad || "Odontología", p.registro_profesional && `Registro ${p.registro_profesional}`].filter(Boolean).join(" · "),
      editable: p.profile_id === ctx.userId || (p.profile_id === null && admin), propia: p.profile_id === ctx.userId, firma: await imagen(p.id),
    })),
  ]);
  return (
    <main className="mx-auto grid max-w-3xl grid-cols-1 gap-5 p-4 lg:p-8">
      <Link href="/configuracion" className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Configuración</Link>
      <FirmasView modo={modo} admin={admin} tarjetas={tarjetas} />
    </main>
  );
}
