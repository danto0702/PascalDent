import { nombreMedio } from "./recibo";
import type { FilaRecaudo, MedioPago } from "./tipos";

export interface TotalRecaudo { clave: string; etiqueta: string; ingresos: number; egresos: number; neto: number }

function acumular(filas: readonly FilaRecaudo[], clave: (f: FilaRecaudo) => string, etiqueta: (f: FilaRecaudo) => string): TotalRecaudo[] {
  const mapa = new Map<string, TotalRecaudo>();
  for (const f of filas) {
    const k = clave(f);
    const t = mapa.get(k) ?? { clave: k, etiqueta: etiqueta(f), ingresos: 0, egresos: 0, neto: 0 };
    if (f.tipo === "ingreso") t.ingresos += f.monto; else t.egresos += f.monto;
    t.neto = t.ingresos - t.egresos;
    mapa.set(k, t);
  }
  return [...mapa.values()];
}

/** Día en Colombia (AAAA-MM-DD) de un instante. */
export function diaCo(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
}

export function totalesPorMedio(filas: readonly FilaRecaudo[], medios: readonly Pick<MedioPago, "code" | "nombre">[]): TotalRecaudo[] {
  return acumular(filas, (f) => f.medio, (f) => nombreMedio(f.medio, medios)).sort((a, b) => b.neto - a.neto);
}
export function totalesPorUsuario(filas: readonly FilaRecaudo[]): TotalRecaudo[] {
  return acumular(filas, (f) => f.usuario_id ?? "sin", (f) => f.usuario ?? "Sin nombre").sort((a, b) => b.neto - a.neto);
}
export function totalesPorDia(filas: readonly FilaRecaudo[]): TotalRecaudo[] {
  return acumular(filas, (f) => diaCo(f.fecha), (f) => diaCo(f.fecha)).sort((a, b) => a.clave.localeCompare(b.clave));
}
export function totalGeneral(filas: readonly FilaRecaudo[]): { ingresos: number; egresos: number; neto: number } {
  const ingresos = filas.filter((f) => f.tipo === "ingreso").reduce((s, f) => s + f.monto, 0);
  const egresos = filas.filter((f) => f.tipo === "egreso").reduce((s, f) => s + f.monto, 0);
  return { ingresos, egresos, neto: ingresos - egresos };
}

const ORIGEN: Record<FilaRecaudo["origen"], string> = { pago: "Abono", manual: "Movimiento manual", anulacion: "Anulación de abono", devolucion: "Devolución de saldo" };
export const etiquetaOrigen = (o: FilaRecaudo["origen"]): string => ORIGEN[o];

/** Una celda de CSV: comillas dobles escapadas y, contra la inyección de fórmulas en Excel, un apóstrofo delante de = + - @. */
export function celdaCsv(v: string | number | null | undefined): string {
  let t = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(t) && typeof v !== "number") t = `'${t}`;
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** CSV para Excel en español (separador «;», BOM de UTF-8 y valores en pesos enteros sin separador de miles). */
export function filasACsv(filas: readonly FilaRecaudo[], medios: readonly Pick<MedioPago, "code" | "nombre">[]): string {
  const cab = ["Fecha", "Hora", "Tipo", "Concepto", "Medio", "Valor", "Referencia", "Recibo", "Paciente", "Usuario", "Motivo"];
  const lineas = filas.map((f) => [
    diaCo(f.fecha), new Date(f.fecha).toLocaleTimeString("es-CO", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hour12: false }),
    f.tipo === "ingreso" ? "Ingreso" : "Egreso", etiquetaOrigen(f.origen), nombreMedio(f.medio, medios), f.tipo === "ingreso" ? f.monto : -f.monto,
    f.referencia, f.recibo, f.paciente, f.usuario, f.motivo,
  ].map(celdaCsv).join(";"));
  return "\ufeff" + [cab.join(";"), ...lineas].join("\r\n");
}
