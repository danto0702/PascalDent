"use client";

import { useRef, useState } from "react";
import { ReporteRecaudo } from "@/components/cobros/reporte-recaudo";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/cn";
import type { MedioPago } from "@/lib/cobros/tipos";
import { fechaLargaIso } from "@/lib/presupuestos/resumen";
import { ATAJOS, errorPeriodo, periodoDe, type Periodo } from "@/lib/reportes/periodo";
import type { ReporteGestion } from "@/lib/reportes/tipos";
import { ReporteGestionView } from "./reporte-gestion";

export type PestanaReporte = "recaudo" | ReporteGestion;
const NOMBRE: Record<PestanaReporte, string> = { recaudo: "Recaudo", produccion: "Producción", servicios: "Servicios", citas: "Citas", presupuestos: "Presupuestos" };

/** /reportes: un solo selector de fechas para todos los reportes, con atajos. */
export function ReportesView({ pestanas, medios, usuarios, hoy }: { pestanas: PestanaReporte[]; medios: MedioPago[]; usuarios: Array<{ id: string; nombre: string }>; hoy: string }) {
  const [periodo, setPeriodo] = useState<Periodo>(() => periodoDe("este_mes", hoy));
  const [borrador, setBorrador] = useState<Periodo>(periodo);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<PestanaReporte>(pestanas[0]);
  const refs = useRef<Partial<Record<PestanaReporte, HTMLButtonElement | null>>>({});

  function aplicar(p: Periodo) {
    setBorrador(p);
    const mal = errorPeriodo(p);
    setError(mal);
    if (!mal) setPeriodo({ ...p });
  }
  function teclas(e: React.KeyboardEvent, i: number) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const j = (i + (e.key === "ArrowRight" ? 1 : pestanas.length - 1)) % pestanas.length;
    setTab(pestanas[j]);
    refs.current[pestanas[j]]?.focus();
  }

  return (
    <div className="grid min-w-0 gap-5">
      <form onSubmit={(e) => { e.preventDefault(); aplicar(borrador); }} noValidate aria-label="Fechas del reporte" className="grid gap-3 rounded-lg border border-linea bg-superficie p-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Atajos de fechas">
          {ATAJOS.map((a) => {
            const p = periodoDe(a.id, hoy);
            const activo = p.desde === periodo.desde && p.hasta === periodo.hasta;
            return (
              <button key={a.id} type="button" aria-pressed={activo} onClick={() => aplicar(p)}
                className={cn("min-h-11 rounded-lg border px-4 text-base font-semibold", activo ? "border-marino-900 bg-marino-900 text-white" : "border-linea-fuerte bg-superficie text-marino-900 hover:bg-marino-50")}>
                {a.etiqueta}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,14rem)_auto] sm:justify-start">
          <div className="min-w-0"><Label htmlFor="rep-d">Desde</Label><Input id="rep-d" type="date" value={borrador.desde} onChange={(e) => setBorrador({ ...borrador, desde: e.target.value })} /></div>
          <div className="min-w-0"><Label htmlFor="rep-h">Hasta</Label><Input id="rep-h" type="date" value={borrador.hasta} onChange={(e) => setBorrador({ ...borrador, hasta: e.target.value })} /></div>
          <Button type="submit">Ver estas fechas</Button>
        </div>
        {error ? <Alert tone="peligro">{error}</Alert> : null}
        <p className="datos text-sm text-tinta-suave" aria-live="polite">Mostrando del {fechaLargaIso(periodo.desde)} al {fechaLargaIso(periodo.hasta)}.</p>
      </form>

      {pestanas.length > 1 ? (
        <div role="tablist" aria-label="Reportes" className="flex flex-wrap gap-1 border-b border-linea-fuerte">
          {pestanas.map((p, i) => (
            <button key={p} ref={(el) => void (refs.current[p] = el)} type="button" role="tab" id={`rep-tab-${p}`} aria-selected={tab === p} aria-controls="rep-panel" tabIndex={tab === p ? 0 : -1}
              onClick={() => setTab(p)} onKeyDown={(e) => teclas(e, i)}
              className={cn("-mb-px min-h-12 rounded-t-lg border-b-4 px-3 text-base font-semibold sm:px-5", tab === p ? "border-amarillo-400 bg-superficie text-marino-900" : "border-transparent text-tinta-suave hover:bg-marino-50 hover:text-marino-900")}>
              {NOMBRE[p]}
            </button>
          ))}
        </div>
      ) : null}

      <div id="rep-panel" role={pestanas.length > 1 ? "tabpanel" : undefined} aria-labelledby={pestanas.length > 1 ? `rep-tab-${tab}` : undefined} className="min-w-0">
        {tab === "recaudo"
          ? <ReporteRecaudo medios={medios} usuarios={usuarios} periodo={periodo} />
          : <ReporteGestionView key={`${tab}-${periodo.desde}-${periodo.hasta}`} tipo={tab} periodo={periodo} />}
      </div>
    </div>
  );
}
