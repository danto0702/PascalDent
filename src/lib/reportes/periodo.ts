import { sumarDias } from "@/lib/inicio/resumen";

export interface Periodo { desde: string; hasta: string }
export type Atajo = "hoy" | "este_mes" | "mes_pasado";

export const ATAJOS: ReadonlyArray<{ id: Atajo; etiqueta: string }> = [
  { id: "hoy", etiqueta: "Hoy" }, { id: "este_mes", etiqueta: "Este mes" }, { id: "mes_pasado", etiqueta: "Mes pasado" },
];

/** Fechas de un atajo, contadas desde «hoy» en Colombia (AAAA-MM-DD). */
export function periodoDe(atajo: Atajo, hoy: string): Periodo {
  if (atajo === "hoy") return { desde: hoy, hasta: hoy };
  const inicioMes = `${hoy.slice(0, 7)}-01`;
  if (atajo === "este_mes") return { desde: inicioMes, hasta: hoy };
  const fin = sumarDias(inicioMes, -1);
  return { desde: `${fin.slice(0, 7)}-01`, hasta: fin };
}

/** Mismas reglas que la base: las dos fechas, en orden y de hasta un año. Devuelve el problema o null. */
export function errorPeriodo({ desde, hasta }: Periodo): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) return "Elige las dos fechas.";
  if (hasta < desde) return "La fecha «Hasta» no puede ser anterior a «Desde».";
  if (hasta > sumarDias(desde, 366)) return "El reporte admite hasta un año por vez.";
  return null;
}
