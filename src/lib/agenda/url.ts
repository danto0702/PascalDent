import type { ModoColumnas, VistaAgenda } from "./data.shared";

export interface EstadoUrl {
  fecha: string;
  vista: VistaAgenda;
  modo: ModoColumnas;
  col: string | null;
}

/** Enlace de /agenda con los cambios aplicados; omite lo que vale el valor por defecto para mantenerlo corto. */
export function hrefAgenda(actual: EstadoUrl, cambios: Partial<EstadoUrl>, hoy: string): string {
  const e = { ...actual, ...cambios };
  const p = new URLSearchParams();
  if (e.fecha !== hoy) p.set("fecha", e.fecha);
  if (e.vista !== "dia") p.set("vista", e.vista);
  if (e.modo !== "profesional") p.set("modo", e.modo);
  if (e.col) p.set("col", e.col);
  const q = p.toString();
  return q ? `/agenda?${q}` : "/agenda";
}
