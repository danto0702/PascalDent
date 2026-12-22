import { parsearPesos, parsearPorcentajeCentesimas } from "./dinero";

export interface ConvenioEntrada {
  nombre: string;
  entidad: string | null;
  nit: string | null;
  /** Porcentaje con hasta 2 decimales (por ejemplo 12.5). */
  descuento_pct: number;
  vigencia_desde: string | null;
  vigencia_hasta: string | null;
  activo: boolean;
}

export type ValidacionConvenio = { ok: true; datos: ConvenioEntrada } | { ok: false; error: string };

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** NIT colombiano: 6 a 12 dígitos con dígito de verificación opcional (900123456-7). Puntos y espacios se ignoran. */
export function normalizarNit(t: string): string | null {
  const limpio = t.replace(/[.\s]/g, "");
  return /^[0-9]{6,12}(-[0-9])?$/.test(limpio) ? limpio : null;
}

export function validarConvenio(x: { nombre?: unknown; entidad?: unknown; nit?: unknown; descuento?: unknown; vigencia_desde?: unknown; vigencia_hasta?: unknown; activo?: unknown }): ValidacionConvenio {
  const nombre = String(x.nombre ?? "").replace(/\s+/g, " ").trim();
  if (nombre.length < 2 || nombre.length > 120) return { ok: false, error: "Escribe el nombre del convenio (de 2 a 120 letras)." };
  const entidad = String(x.entidad ?? "").replace(/\s+/g, " ").trim();
  if (entidad.length > 160) return { ok: false, error: "La entidad admite hasta 160 caracteres." };
  const nitTxt = String(x.nit ?? "").trim();
  const nit = nitTxt ? normalizarNit(nitTxt) : null;
  if (nitTxt && !nit) return { ok: false, error: "El NIT debe tener de 6 a 12 números, con el dígito de verificación después de un guion (900123456-7)." };
  const cent = x.descuento === "" || x.descuento === undefined || x.descuento === null ? 0 : parsearPorcentajeCentesimas(x.descuento as string | number);
  if (cent === null) return { ok: false, error: "El descuento general va de 0 a 100 %, con hasta 2 decimales." };
  const desde = String(x.vigencia_desde ?? "").trim();
  const hasta = String(x.vigencia_hasta ?? "").trim();
  if ((desde && !FECHA.test(desde)) || (hasta && !FECHA.test(hasta))) return { ok: false, error: "Las fechas de vigencia no son válidas." };
  if (desde && hasta && hasta < desde) return { ok: false, error: "La vigencia termina antes de empezar." };
  return { ok: true, datos: { nombre, entidad: entidad || null, nit, descuento_pct: cent / 100, vigencia_desde: desde || null, vigencia_hasta: hasta || null, activo: x.activo === undefined ? true : x.activo === true } };
}

export function validarPrecioConvenio(precio: unknown): number | null {
  return parsearPesos(precio as string | number | null);
}

/** Estado de vigencia de un convenio en una fecha (AAAA-MM-DD). */
export function vigenciaConvenio(c: { activo: boolean; vigencia_desde: string | null; vigencia_hasta: string | null }, hoy: string): "vigente" | "inactivo" | "por_empezar" | "vencido" {
  if (!c.activo) return "inactivo";
  if (c.vigencia_desde && c.vigencia_desde > hoy) return "por_empezar";
  if (c.vigencia_hasta && c.vigencia_hasta < hoy) return "vencido";
  return "vigente";
}
