import { celdaCsv } from "@/lib/cobros/reporte";
import type { DatosGestion } from "./tipos";

/** Porcentaje como se escribe en español («12,5»); vacío si no hay base para calcularlo. */
export const decimal = (n: number | null): string => (n === null ? "" : String(n).replace(".", ","));

/** Encabezados y filas de un reporte de gestión: lo mismo se ve en pantalla y se exporta. */
export function tablaDe(d: DatosGestion): { cabecera: string[]; filas: Array<Array<string | number | null>> } {
  switch (d.tipo) {
    case "produccion":
      return { cabecera: ["Profesional", "Tratamientos realizados", "Valor"], filas: d.filas.map((f) => [f.profesional, f.items, f.valor]) };
    case "servicios":
      return { cabecera: ["Servicio", "CUPS", "Cantidad", "Valor"], filas: d.filas.map((f) => [f.servicio, f.cups, f.cantidad, f.valor]) };
    case "citas":
      return {
        cabecera: ["Profesional", "Citas", "Atendidas", "Canceladas", "No asistió", "Citas pasadas sin cancelar", "Inasistencia %"],
        filas: d.filas.map((f) => [f.profesional, f.total, f.atendidas, f.canceladas, f.no_asistio, f.base_inasistencia, decimal(f.pct_inasistencia)]),
      };
    case "presupuestos": {
      const r = d.resumen;
      return {
        cabecera: ["Creados", "Presentados", "Aceptados", "Rechazados", "Valor aceptado", "Tasa de aceptación %"],
        filas: [[r.creados, r.presentados, r.aceptados, r.rechazados, r.valor_aceptado, decimal(r.tasa_aceptacion)]],
      };
    }
  }
}

/** CSV para Excel en español (separador «;» y BOM). Cada celda pasa por celdaCsv, que neutraliza las fórmulas. */
export function gestionACsv(d: DatosGestion): string {
  const { cabecera, filas } = tablaDe(d);
  return "\ufeff" + [cabecera, ...filas].map((f) => f.map(celdaCsv).join(";")).join("\r\n");
}
