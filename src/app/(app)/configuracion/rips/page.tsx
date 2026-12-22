import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DocumentosProfesionales, FacturadorForm, SedesForm } from "@/components/rips/config-rips";
import { LoQueFalta } from "@/components/rips/lo-que-falta";
import { EstadoMarca } from "@/components/shell/estado-marca";
import { Alert } from "@/components/ui/alert";
import { cargarListas, contextoRips } from "@/lib/rips/data.server";
import { CAMPOS_POR_DEFECTO, type DatosFacturador, type Preparacion } from "@/lib/rips/datos";

export const metadata = { title: "RIPS" };

export default async function ConfigRipsPage() {
  const ctx = await contextoRips();
  if (!ctx) redirect("/configuracion");
  if (!ctx.admin) {
    return <EstadoMarca compacto titulo="Solo para el dueño o un administrador" href="/configuracion" accion="Volver a Configuración">Los datos para RIPS los cambia el dueño o un administrador de la clínica.</EstadoMarca>;
  }
  const [falta, datos, listas, sedes, profesionales, agenda, plataforma] = await Promise.all([
    ctx.supabase.rpc("rips_readiness"),
    ctx.supabase.from("clinic_rips_settings").select("*").maybeSingle(),
    cargarListas(ctx.supabase, CAMPOS_POR_DEFECTO.map((c) => c.tabla)),
    ctx.supabase.from("branches").select("id, name, codigo_habilitacion").eq("clinic_id", ctx.clinicId).order("name"),
    ctx.supabase.from("professionals").select("id, nombre, tipo_documento, numero_documento").eq("activo", true).order("nombre"),
    ctx.supabase.rpc("feature_enabled", { clinic: ctx.clinicId, user: ctx.userId, code: "agenda" }),
    ctx.supabase.rpc("is_platform_admin"),
  ]);
  return (
    <main className="mx-auto grid max-w-3xl gap-5 p-4 lg:p-8">
      <Link href="/configuracion" className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />Configuración</Link>
      <header>
        <h1 className="text-2xl font-bold text-marino-900">RIPS</h1>
        <p className="mt-1 text-base text-tinta-suave">Los datos que pide el Ministerio de Salud. Nada de esto impide trabajar en el resto del programa.</p>
      </header>
      {falta.error ? <Alert tone="peligro">No pudimos revisar lo que falta. Actualiza la página.</Alert> : <LoQueFalta falta={falta.data as Preparacion} plataforma={plataforma.data === true} />}
      {datos.error ? <Alert tone="peligro">No pudimos cargar los datos de la clínica. Actualiza la página antes de cambiarlos.</Alert> : <FacturadorForm inicial={(datos.data as DatosFacturador | null) ?? null} listas={listas} />}
      <SedesForm sedes={(sedes.data ?? []) as Array<{ id: string; name: string; codigo_habilitacion: string | null }>} />
      <DocumentosProfesionales
        profesionales={(profesionales.data ?? []) as Array<{ id: string; nombre: string; tipo_documento: string | null; numero_documento: string | null }>}
        agenda={agenda.data === true}
      />
    </main>
  );
}
