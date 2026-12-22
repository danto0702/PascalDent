/**
 * Lectura de las tablas de referencia ya cargadas (rips_ref_values y sus columnas Extra_*). Aquí no se inventa ningún código:
 * las pocas constantes son los códigos que las reglas del Documento Técnico 1 nombran por su significado.
 */
import { TABLAS_RIPS, type TablaRips } from "./tablas";

export interface ValorRef { nombre: string; activo: boolean; extra: Record<string, string> }
export interface TablaCargada { cargada: boolean; valores: Map<string, ValorRef> }
export type Referencias = Record<TablaRips, TablaCargada>;

export function referenciasVacias(): Referencias {
  return Object.fromEntries(TABLAS_RIPS.map((t) => [t, { cargada: false, valores: new Map() }])) as unknown as Referencias;
}

/** Columna extra: el encabezado llega como «Extra_III» o «Extra_I:Nombre». "" si viene vacía. */
export function extraCol(extra: Record<string, string> | null | undefined, columna: string): string {
  for (const [k, v] of Object.entries(extra ?? {})) if (k === columna || k.startsWith(`${columna}:`)) return String(v).trim();
  return "";
}

/** Lista separada por comas de una columna extra. */
export const extraLista = (extra: Record<string, string> | null | undefined, columna: string): string[] =>
  extraCol(extra, columna).split(",").map((x) => x.trim()).filter(Boolean);

/** Columnas SI/NO/NA de finalidad, causa, vía y modalidad. */
export type UsoLista = "consulta" | "procedimiento";
export const COLUMNA_USO: Record<UsoLista, string> = { consulta: "Extra_I", procedimiento: "Extra_II" };

/** Se ofrece un código si la columna dice SI o viene vacía (la tabla no lo distingue). */
export function sirvePara(extra: Record<string, string> | null | undefined, uso: UsoLista): boolean {
  const v = extraCol(extra, COLUMNA_USO[uso]).toUpperCase();
  return v === "" || v === "SI";
}

/** Fecha «dd/mm/aaaa» de una columna extra como «aaaa-mm-dd»; null si no es una fecha. */
export function fechaExtra(v: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v.trim());
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

/** Códigos con significado fijo en las reglas (nombres tal como están en las tablas oficiales). */
export const CODIGO = {
  colombia: "170",
  modalidadEvento: "04",
  copago: "01",
  cuotaModeradora: "02",
  pagoCompartidoVoluntario: "03",
  anticipo: "04",
  noAplicaRecaudo: "05",
  contributivo: ["01", "02", "03"],
  subsidiado: ["04"],
  victimaTransito: ["10", "14"],
} as const;

export const normalizarNombre = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
