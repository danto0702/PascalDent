import { ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import { fechaCorta, pesos } from "@/lib/rips/formato";
import { ESTADO_RIPS, textoPlazo, type DocumentoFila } from "@/lib/rips/documentos";

export function ListaRips({ documentos, faltaConfig, error }: { documentos: DocumentoFila[]; faltaConfig: boolean; error: boolean }) {
  return (
    <main className="mx-auto grid max-w-4xl gap-5 p-4 lg:p-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-marino-900">RIPS</h1>
          <p className="mt-1 text-base text-tinta-suave">Un RIPS por cada factura electrónica.</p>
        </div>
        <LinkButton href="/rips/nuevo" className="min-h-12 text-lg"><Plus aria-hidden="true" className="size-5" />Nuevo RIPS</LinkButton>
      </header>
      {faltaConfig ? (
        <Alert tone="aviso" title="Faltan datos para poder generar">
          Puedes preparar borradores, pero no generarlos.{" "}
          <Link href="/configuracion/rips" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">Revisar en Configuración → RIPS</Link>
        </Alert>
      ) : null}
      {error ? <Alert tone="peligro">No pudimos cargar los RIPS. Actualiza la página.</Alert> : documentos.length === 0 ? (
        <section className="grid gap-3 rounded-lg border border-linea bg-superficie p-6">
          <h2 className="text-xl font-bold text-marino-900">Aún no hay RIPS</h2>
          <ol className="list-decimal pl-6 text-base text-tinta">
            <li>Haz la factura electrónica en tu programa de facturación.</li>
            <li>Toca «Nuevo RIPS», escribe el número y el total de la factura y elige las atenciones.</li>
            <li>Revisa lo que falta, genera el archivo y envíalo al Ministerio.</li>
          </ol>
        </section>
      ) : (
        <ul className="grid gap-3">
          {documentos.map((d) => {
            const plazo = textoPlazo(d);
            return (
              <li key={d.id}>
                <Link href={`/rips/${d.id}`} className="flex items-center gap-3 rounded-lg border border-linea bg-superficie p-4 hover:border-marino-400">
                  <span className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[1fr_auto] sm:items-center">
                    <span className="min-w-0">
                      <span className="block truncate text-lg font-bold text-marino-900">Factura {d.num_factura}</span>
                      <span className="block text-base text-tinta-suave">{fechaCorta(d.fecha_factura)} · {d.convenio_nombre ?? "Particular"}</span>
                    </span>
                    <span className="datos text-lg font-bold text-tinta sm:text-right">{pesos(d.total_factura)}</span>
                    <span className="flex flex-wrap items-center gap-2 sm:col-span-2">
                      <Badge tone={ESTADO_RIPS[d.estado].tono}>{ESTADO_RIPS[d.estado].etiqueta}</Badge>
                      <Badge tone={plazo.tono}>{plazo.texto}</Badge>
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-marino-800" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
