"use client";

import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { cargarReporteAccion } from "@/app/(app)/caja/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";
import { descargarArchivo } from "@/lib/descargar";
import { nombreMedio } from "@/lib/cobros/recibo";
import { diaCo, etiquetaOrigen, filasACsv, totalesPorDia, totalesPorMedio, totalesPorUsuario, totalGeneral, type TotalRecaudo } from "@/lib/cobros/reporte";
import type { FilaRecaudo, MedioPago } from "@/lib/cobros/tipos";
import { fechaHora } from "@/lib/historia/formato";
import { formatoCop } from "@/lib/presupuestos/dinero";
import { fechaLargaIso } from "@/lib/presupuestos/resumen";
import type { Periodo } from "@/lib/reportes/periodo";
import { conRespuesta, SIN_CARGA } from "@/lib/respuesta";

function Totales({ titulo, filas, vacio }: { titulo: string; filas: TotalRecaudo[]; vacio: string }) {
  return (
    <section className="min-w-0 rounded-lg border border-linea bg-superficie p-3 sm:p-4">
      <h3 className="text-lg font-bold text-marino-900">{titulo}</h3>
      {filas.length === 0 ? <p className="mt-2 text-base text-tinta-suave">{vacio}</p> : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full border-collapse text-sm sm:text-base">
            <thead><tr className="border-b border-linea-fuerte text-left text-sm text-tinta-suave"><th scope="col" className="py-1.5 pr-2 font-semibold">{titulo.replace("Por ", "")}</th><th scope="col" className="px-2 text-right font-semibold">Entró</th><th scope="col" className="px-2 text-right font-semibold">Salió</th><th scope="col" className="pl-2 text-right font-semibold">Neto</th></tr></thead>
            <tbody>{filas.map((f) => <tr key={f.clave} className="border-b border-linea"><th scope="row" className="py-1.5 pr-2 text-left font-semibold">{f.etiqueta.match(/^\d{4}-\d{2}-\d{2}$/) ? fechaLargaIso(f.etiqueta) : f.etiqueta}</th><td className="datos px-2 text-right">{formatoCop(f.ingresos)}</td><td className="datos px-2 text-right">{f.egresos ? `− ${formatoCop(f.egresos)}` : "—"}</td><td className="datos pl-2 text-right font-bold text-marino-900">{formatoCop(f.neto)}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Reporte de recaudo: por medio y usuario para el período elegido, con totales y exportación a CSV (Excel). */
export function ReporteRecaudo({ medios, usuarios, periodo }: { medios: MedioPago[]; usuarios: Array<{ id: string; nombre: string }>; periodo: Periodo }) {
  const { desde, hasta } = periodo;
  const [medio, setMedio] = useState("");
  const [usuario, setUsuario] = useState("");
  // La clave dice a qué filtros pertenece lo cargado: si cambian, se muestra «cargando» y no cifras de otras fechas.
  const clave = [desde, hasta, medio, usuario].join("|");
  const [cargado, setCargado] = useState<{ clave: string; filas: FilaRecaudo[] | null; error: string | null } | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vivo = true;
    void conRespuesta(cargarReporteAccion({ desde, hasta, medio: medio || null, usuario: usuario || null }), 25_000, SIN_CARGA).then((r) => {
      if (vivo) setCargado({ clave, filas: r.ok ? r.filas : null, error: r.ok ? null : r.error });
    });
    return () => { vivo = false; };
  }, [clave, desde, hasta, medio, usuario, intento]);

  const vigente = cargado?.clave === clave ? cargado : null;
  const filas = vigente?.filas ?? null;
  const error = vigente?.error ?? null;
  const g = filas ? totalGeneral(filas) : null;

  return (
    <div className="grid gap-5">
      <div className="grid gap-3 sm:grid-cols-2 sm:max-w-xl">
        <div><Label htmlFor="rp-m">Medio de pago</Label><Select id="rp-m" value={medio} onChange={(e) => setMedio(e.target.value)}><option value="">Todos</option>{medios.map((m) => <option key={m.code} value={m.code}>{m.nombre}</option>)}</Select></div>
        <div><Label htmlFor="rp-u">Usuario</Label><Select id="rp-u" value={usuario} onChange={(e) => setUsuario(e.target.value)}><option value="">Todos</option>{usuarios.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</Select></div>
      </div>

      {error ? <div className="grid justify-items-start gap-3"><Alert tone="peligro">{error}</Alert><Button variant="secundario" onClick={() => { setCargado(null); setIntento(intento + 1); }}>Intentar de nuevo</Button></div> : null}
      {!vigente ? <p role="status" className="flex items-center gap-2 text-base text-tinta-suave"><Spinner label="Cargando" />Cargando el recaudo…</p> : null}
      <p className="text-base text-tinta-suave">Lo que entró y salió de las cajas: abonos, anulaciones, devoluciones y movimientos anotados a mano.</p>

      {filas && g ? (
        <>
          <dl className="grid grid-cols-2 divide-x divide-y divide-linea overflow-hidden rounded-lg border border-linea-fuerte bg-superficie lg:grid-cols-3 lg:divide-y-0">
            <div className="px-4 py-3"><dt className="text-base font-semibold text-tinta-suave">Entró</dt><dd className="datos text-2xl font-bold text-exito sm:text-3xl">{formatoCop(g.ingresos)}</dd></div>
            <div className="px-4 py-3"><dt className="text-base font-semibold text-tinta-suave">Salió (anulaciones, devoluciones, retiros)</dt><dd className="datos text-2xl font-bold text-peligro sm:text-3xl">{g.egresos ? `− ${formatoCop(g.egresos)}` : formatoCop(0)}</dd></div>
            <div className="col-span-2 bg-amarillo-50 px-4 py-3 lg:col-span-1"><dt className="text-base font-semibold text-tinta-suave">Recaudo neto</dt><dd className="datos text-2xl font-bold text-marino-900 sm:text-3xl">{formatoCop(g.neto)}</dd>{filas.some((f) => f.origen === "manual") ? <dd className="datos text-sm text-tinta-suave">Solo de pacientes (sin lo anotado a mano): {formatoCop(totalGeneral(filas.filter((f) => f.origen !== "manual")).neto)}</dd> : null}</div>
          </dl>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secundario" disabled={filas.length === 0} onClick={() => descargarArchivo(filasACsv(filas, medios), `recaudo-${desde}-a-${hasta}.csv`, "text/csv;charset=utf-8")}><Download aria-hidden="true" className="size-5" />Descargar para Excel (CSV)</Button>
            <p className="text-sm text-tinta-suave">{filas.length} {filas.length === 1 ? "movimiento" : "movimientos"}{filas.length >= 20000 ? " (el reporte muestra los primeros 20.000: acorta las fechas)" : ""}.</p>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Totales titulo="Por medio" filas={totalesPorMedio(filas, medios)} vacio="No hay movimientos en estas fechas." />
            <Totales titulo="Por usuario" filas={totalesPorUsuario(filas)} vacio="No hay movimientos en estas fechas." />
            <div className="lg:col-span-2"><Totales titulo="Por día" filas={totalesPorDia(filas)} vacio="No hay movimientos en estas fechas." /></div>
          </div>
          <section aria-labelledby="rp-det" className="grid gap-2">
            <h3 id="rp-det" className="text-lg font-bold text-marino-900">Detalle</h3>
            {filas.length === 0 ? null : (
              <ul className="divide-y divide-linea rounded-lg border border-linea bg-superficie px-4">
                {filas.slice(0, 500).map((f, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                    <span className="datos w-44 text-base text-tinta-suave">{fechaHora(f.fecha)}</span>
                    <span className="min-w-52 flex-1 text-base"><span className="font-semibold">{etiquetaOrigen(f.origen)}</span>{f.recibo ? <span className="datos"> · Recibo N.º {f.recibo}</span> : null}<span className="block text-sm text-tinta-suave">{[f.paciente, nombreMedio(f.medio, medios), f.usuario, f.motivo].filter(Boolean).join(" · ")}</span></span>
                    <span className={cn("datos w-32 text-right text-lg font-bold", f.tipo === "ingreso" ? "text-exito" : "text-peligro")}>{f.tipo === "ingreso" ? "+" : "−"} {formatoCop(f.monto)}</span>
                  </li>
                ))}
              </ul>
            )}
            {filas.length > 500 ? <p className="text-sm text-tinta-suave">En pantalla se ven los primeros 500; el archivo para Excel trae todos. Fechas: {diaCo(filas[0].fecha)} a {diaCo(filas[filas.length - 1].fecha)}.</p> : null}
          </section>
        </>
      ) : null}
    </div>
  );
}
