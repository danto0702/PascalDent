import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DetalleRips, type OpcionesLinea } from "@/components/rips/detalle-rips";
import { SoloAdminRips } from "@/components/rips/solo-admin";
import { Alert } from "@/components/ui/alert";
import { contextoRips } from "@/lib/rips/data.server";
import type { Opcion } from "@/lib/rips/datos";
import { esUuid } from "@/lib/rips/documentos";
import { cargarDocumento } from "@/lib/rips/documentos.server";
import { agrupar } from "@/lib/rips/generar";
import { CODIGO, sirvePara, type UsoLista } from "@/lib/rips/referencias";
import type { TablaRips } from "@/lib/rips/tablas";
import { validarRips } from "@/lib/rips/validar";

export const metadata = { title: "RIPS" };

export default async function DetalleRipsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await contextoRips();
  if (!ctx) redirect("/inicio");
  if (!ctx.admin) return <SoloAdminRips />;
  if (!esUuid(id)) notFound();
  const volver = <Link href="/rips" className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-marino-800 hover:underline"><ArrowLeft aria-hidden="true" className="size-5" />RIPS</Link>;
  let cargado;
  try {
    cargado = await cargarDocumento(ctx.supabase, ctx.clinicId, id);
  } catch {
    return <main className="mx-auto grid max-w-3xl gap-4 p-4">{volver}<Alert tone="peligro">No pudimos cargar este RIPS. Actualiza la página.</Alert></main>;
  }
  if (!cargado) notFound();
  const { fila, doc, diagnosticos } = cargado;
  const sedes = await ctx.supabase.from("branches").select("id, name").eq("clinic_id", ctx.clinicId).order("name");

  const opciones = (t: TablaRips, uso?: UsoLista): Opcion[] =>
    [...doc.refs[t].valores].filter(([, v]) => v.activo && (!uso || sirvePara(v.extra, uso))).map(([codigo, v]) => ({ codigo, nombre: v.nombre })).sort((a, b) => a.codigo.localeCompare(b.codigo));
  const listas: OpcionesLinea = {
    coberturas: opciones("coberturaPlan"), modalidadesPago: opciones("modalidadPago"), tiposUsuario: opciones("RIPSTipoUsuarioVersion2"),
    conceptos: opciones("conceptoRecaudo").filter((o) => o.codigo !== CODIGO.anticipo), modalidad: opciones("ModalidadAtencion"),
    grupo: opciones("GrupoServicios"), servicio: opciones("Servicios"),
    finalidadConsulta: opciones("RIPSFinalidadConsultaVersion2", "consulta"), finalidadProcedimiento: opciones("RIPSFinalidadConsultaVersion2", "procedimiento"),
    causa: opciones("RIPSCausaExternaVersion2", "consulta"), via: opciones("ViaIngresoUsuario", "procedimiento"), tipoDx: opciones("RIPSTipoDiagnosticoPrincipalVersion2"),
  };
  return (
    <main className="mx-auto grid max-w-6xl gap-5 p-4 lg:p-8">
      {volver}
      <DetalleRips
        key={fila.revision}
        fila={fila}
        grupos={agrupar(doc)}
        hallazgos={fila.estado === "borrador" ? validarRips(doc) : []}
        listas={listas}
        diagnosticos={diagnosticos}
        sedes={(sedes.data ?? []) as Array<{ id: string; name: string }>}
      />
    </main>
  );
}
