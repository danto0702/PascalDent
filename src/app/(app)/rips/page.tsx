import { redirect } from "next/navigation";
import { ListaRips } from "@/components/rips/lista-rips";
import { SoloAdminRips } from "@/components/rips/solo-admin";
import { EstadoMarca } from "@/components/shell/estado-marca";
import { contextoRips } from "@/lib/rips/data.server";
import type { Preparacion } from "@/lib/rips/datos";
import type { DocumentoFila } from "@/lib/rips/documentos";

export const metadata = { title: "RIPS" };

const CAMPOS = "id, numero, estado, convenio_nombre, num_factura, fecha_factura, total_factura, radicado_en, limite_radicacion, dias_restantes";

export default async function RipsPage() {
  const ctx = await contextoRips();
  if (!ctx) redirect("/inicio");
  if (!ctx.admin) return <SoloAdminRips />;
  const [docs, falta, ajustes] = await Promise.all([
    ctx.supabase.from("rips_documents").select(CAMPOS).order("created_at", { ascending: false }).limit(200),
    ctx.supabase.rpc("rips_readiness"),
    ctx.supabase.from("clinic_rips_settings").select("factura_electronica").maybeSingle(),
  ]);
  if (ajustes.data?.factura_electronica === false) {
    return (
      <EstadoMarca compacto titulo="Todavía no disponible" href="/configuracion/rips" accion="Revisar en Configuración">
        Por ahora solo se generan RIPS con factura electrónica. Los RIPS sin factura llegarán después.
      </EstadoMarca>
    );
  }
  const f = falta.data as Preparacion | null;
  return (
    <ListaRips
      documentos={(docs.data ?? []) as unknown as DocumentoFila[]}
      faltaConfig={!!f && (f.tablas_faltantes.length > 0 || f.clinica_faltantes.length > 0 || f.sedes_sin_codigo.length > 0)}
      error={!!docs.error}
    />
  );
}
