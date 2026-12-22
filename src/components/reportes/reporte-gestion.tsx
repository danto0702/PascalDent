"use client";

import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { cargarGestion } from "@/app/(app)/reportes/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";
import { descargarArchivo } from "@/lib/descargar";
import { formatoCop } from "@/lib/presupuestos/dinero";
import { decimal, gestionACsv } from "@/lib/reportes/csv";
import type { Periodo } from "@/lib/reportes/periodo";
import type { DatosGestion, ReporteGestion } from "@/lib/reportes/tipos";
import { conRespuesta, SIN_CARGA } from "@/lib/respuesta";

interface Columna { titulo: string; texto?: boolean }
interface Renglon { clave: string; celdas: React.ReactNode[]; barra?: number }

function Barra({ valor, tope }: { valor: number; tope: number }) {
  return (
    <span aria-hidden="true" className="mt-1 block h-2 overflow-hidden rounded-full bg-superficie-2">
      <span className="block h-full rounded-full bg-marino-600" style={{ width: `${tope > 0 ? (valor / tope) * 100 : 0}%` }} />
    </span>
  );
}

/** Tabla en computador; en el celular cada fila es una ficha con sus rótulos (sin desplazarse de lado). */
function Tabla({ titulo, columnas, renglones }: { titulo: string; columnas: Columna[]; renglones: Renglon[] }) {
  const tope = Math.max(0, ...renglones.map((r) => r.barra ?? 0));
  return (
    <>
      <div className="hidden rounded-lg border border-linea bg-superficie px-4 md:block">
        <table className="w-full border-collapse text-base">
          <caption className="sr-only">{titulo}</caption>
          <thead>
            <tr className="border-b border-linea-fuerte text-sm text-tinta-suave">
              {columnas.map((c) => <th key={c.titulo} scope="col" className={cn("px-2 py-2 font-semibold first:pl-0 last:pr-0", c.texto ? "text-left" : "text-right")}>{c.titulo}</th>)}
            </tr>
          </thead>
          <tbody>
            {renglones.map((r) => (
              <tr key={r.clave} className="border-b border-linea last:border-b-0">
                {r.celdas.map((v, i) => i === 0 ? (
                  <th key={i} scope="row" className="w-2/5 py-2.5 pr-2 text-left font-semibold">{v}{r.barra === undefined ? null : <Barra valor={r.barra} tope={tope} />}</th>
                ) : (
                  <td key={i} className={cn("datos px-2 py-2.5 last:pr-0", columnas[i].texto ? "text-left" : "text-right")}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul aria-label={titulo} className="divide-y divide-linea rounded-lg border border-linea bg-superficie px-4 md:hidden">
        {renglones.map((r) => (
          <li key={r.clave} className="py-3">
            <p className="text-lg font-bold text-marino-900">{r.celdas[0]}</p>
            {r.barra === undefined ? null : <Barra valor={r.barra} tope={tope} />}
            <dl className="mt-1">
              {r.celdas.slice(1).map((v, i) => (
                <div key={columnas[i + 1].titulo} className="flex justify-between gap-3 text-base">
                  <dt className="text-tinta-suave">{columnas[i + 1].titulo}</dt>
                  <dd className="datos text-right font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}

const VACIO: Record<ReporteGestion, string> = {
  produccion: "No hay tratamientos marcados como realizados en estas fechas.",
  servicios: "No hay servicios realizados en estas fechas.",
  citas: "No hay citas en estas fechas.",
  presupuestos: "No se crearon presupuestos en estas fechas.",
};

const NOTA: Record<ReporteGestion, string> = {
  produccion: "Cuenta los tratamientos marcados como realizados en estas fechas, con el precio acordado en el presupuesto (no es el dinero recibido). Se asignan al profesional que los marcó; si los marcó otra persona, al profesional del presupuesto.",
  servicios: "Cuenta lo marcado como realizado en estas fechas, con el precio acordado en el presupuesto (no es el dinero recibido).",
  citas: "La inasistencia se calcula sobre las citas que ya pasaron y no se cancelaron ni reprogramaron.",
  presupuestos: "Presupuestos creados en estas fechas y cómo van hoy. Las versiones de un mismo presupuesto cuentan una sola vez. La aceptación se calcula sobre los presentados.",
};

function Contenido({ d }: { d: DatosGestion }) {
  if (d.tipo === "presupuestos") {
    const r = d.resumen;
    const pasos: Array<[string, number]> = [["Creados", r.creados], ["Presentados", r.presentados], ["Aceptados", r.aceptados], ["Rechazados", r.rechazados]];
    return (
      <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
        <table className="w-full self-start rounded-lg border border-linea bg-superficie text-base">
          <caption className="sr-only">Presupuestos por situación</caption>
          <thead className="sr-only"><tr><th scope="col">Situación</th><th scope="col">Cantidad</th></tr></thead>
          <tbody>
            {pasos.map(([nombre, n]) => (
              <tr key={nombre} className="border-b border-linea last:border-b-0">
                <th scope="row" className="px-4 py-3 text-left font-semibold">{nombre}<Barra valor={n} tope={r.creados} /></th>
                <td className="datos w-20 px-4 py-3 text-right text-2xl font-bold text-marino-900">{n}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="divide-y divide-linea self-start rounded-lg border border-linea-fuerte bg-superficie">
          <div className="px-4 py-3"><dt className="text-base font-semibold text-tinta-suave">Valor aceptado</dt><dd className="datos text-2xl font-bold text-marino-900">{formatoCop(r.valor_aceptado)}</dd></div>
          <div className="px-4 py-3"><dt className="text-base font-semibold text-tinta-suave">Tasa de aceptación</dt><dd className="datos text-2xl font-bold text-marino-900">{r.tasa_aceptacion === null ? "Sin datos" : `${decimal(r.tasa_aceptacion)} %`}</dd></div>
        </dl>
      </div>
    );
  }
  if (d.tipo === "produccion") {
    return <Tabla titulo="Producción por profesional" columnas={[{ titulo: "Profesional", texto: true }, { titulo: "Realizados" }, { titulo: "Valor" }]}
      renglones={d.filas.map((f) => ({ clave: f.professional_id ?? "sin", barra: f.valor, celdas: [f.profesional, f.items, formatoCop(f.valor)] }))} />;
  }
  if (d.tipo === "servicios") {
    return <Tabla titulo="Servicios realizados" columnas={[{ titulo: "Servicio", texto: true }, { titulo: "CUPS", texto: true }, { titulo: "Cantidad" }, { titulo: "Valor" }]}
      renglones={d.filas.map((f) => ({ clave: `${f.service_id}-${f.cups ?? ""}`, barra: f.valor, celdas: [f.servicio, f.cups ?? "—", f.cantidad, formatoCop(f.valor)] }))} />;
  }
  return <Tabla titulo="Citas por profesional" columnas={[{ titulo: "Profesional", texto: true }, { titulo: "Citas" }, { titulo: "Atendidas" }, { titulo: "Canceladas" }, { titulo: "No asistió" }, { titulo: "Inasistencia" }]}
    renglones={d.filas.map((f) => ({ clave: f.professional_id, celdas: [f.profesional, f.total, f.atendidas, f.canceladas, f.no_asistio, f.pct_inasistencia === null ? "Sin datos" : `${decimal(f.pct_inasistencia)} %`] }))} />;
}

/** Un reporte de gestión para el período elegido: lo carga solo y permite descargarlo. */
export function ReporteGestionView({ tipo, periodo }: { tipo: ReporteGestion; periodo: Periodo }) {
  const [estado, setEstado] = useState<{ datos: DatosGestion } | { error: string } | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vivo = true;
    void conRespuesta(cargarGestion(tipo, periodo.desde, periodo.hasta), 25_000, SIN_CARGA).then((r) => {
      if (vivo) setEstado(r.ok ? { datos: r.datos } : { error: r.error });
    });
    return () => { vivo = false; };
  }, [tipo, periodo, intento]);

  if (!estado) return <p role="status" className="flex items-center gap-2 text-base text-tinta-suave"><Spinner label="Cargando" />Cargando el reporte…</p>;
  if ("error" in estado) {
    return (
      <div className="grid justify-items-start gap-3">
        <Alert tone="peligro">{estado.error}</Alert>
        <Button variant="secundario" onClick={() => { setEstado(null); setIntento(intento + 1); }}>Intentar de nuevo</Button>
      </div>
    );
  }
  const d = estado.datos;
  const vacio = d.tipo === "presupuestos" ? d.resumen.creados === 0 : d.filas.length === 0;
  return (
    <div className="grid gap-4">
      <p className="max-w-3xl text-base text-tinta-suave">{NOTA[tipo]}</p>
      {vacio ? <p className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-5 text-base text-tinta-suave">{VACIO[tipo]}</p> : (
        <>
          <Contenido d={d} />
          <div>
            <Button variant="secundario" onClick={() => descargarArchivo(gestionACsv(d), `${tipo}-${periodo.desde}-a-${periodo.hasta}.csv`, "text/csv;charset=utf-8")}>
              <Download aria-hidden="true" className="size-5" />Descargar para Excel (CSV)
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
