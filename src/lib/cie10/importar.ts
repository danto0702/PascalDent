import { enLotes } from "@/lib/pacientes/importar/filas";
import { normalizarEncabezado } from "@/lib/pacientes/importar/encabezados";

/**
 * Carga del catálogo CIE-10 desde la Tabla de Referencia del SISPRO (supabase/data/cie10_sispro.csv).
 * Columnas exactas: codigo, nombre, descripcion, habilitado, aplica_sexo, edad_min, edad_max, capitulo, es_odontologico.
 * No trae ningún código de ejemplo: solo interpreta lo que cargue el super administrador.
 */

export const COLUMNAS_CIE10 = ["codigo", "nombre", "descripcion", "habilitado", "aplica_sexo", "edad_min", "edad_max", "capitulo", "es_odontologico"] as const;
export type CampoCie10 = (typeof COLUMNAS_CIE10)[number];
export const OBLIGATORIAS_CIE10: readonly CampoCie10[] = ["codigo", "nombre"];
export const TAMANO_LOTE_CIE10 = 500;
export { enLotes };

export interface FilaCie10 {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  habilitado: boolean;
  aplica_sexo: 1 | 2 | 3 | null;
  edad_min: number | null;
  edad_max: number | null;
  capitulo: string | null;
  es_odontologico: boolean;
}

export type MapeoCie10 = Record<CampoCie10, number | null>;

export function mapearEncabezadosCie10(encabezados: readonly string[]): MapeoCie10 {
  const norm = encabezados.map((h) => normalizarEncabezado(String(h ?? "")));
  const alias: Record<CampoCie10, string[]> = {
    codigo: ["codigo", "cod", "codigo cie10", "codigo cie 10"],
    nombre: ["nombre", "nombre diagnostico", "diagnostico"],
    descripcion: ["descripcion", "grupo", "descripcion grupo"],
    habilitado: ["habilitado", "activo", "vigente"],
    aplica_sexo: ["aplica sexo", "sexo", "aplica a sexo"],
    edad_min: ["edad min", "edad minima", "edad inicial"],
    edad_max: ["edad max", "edad maxima", "edad final"],
    capitulo: ["capitulo", "nombre capitulo"],
    es_odontologico: ["es odontologico", "odontologico"],
  };
  const m = {} as MapeoCie10;
  for (const c of COLUMNAS_CIE10) {
    const i = norm.findIndex((h) => alias[c].includes(h));
    m[c] = i >= 0 ? i : null;
  }
  return m;
}

export function camposCie10Faltantes(m: MapeoCie10): CampoCie10[] {
  return OBLIGATORIAS_CIE10.filter((c) => m[c] === null);
}

const SI = new Set(["true", "1", "si", "sí", "s", "yes", "verdadero"]);
const NO = new Set(["false", "0", "no", "n", "falso"]);

function booleano(v: string, porDefecto: boolean): boolean | null {
  const x = v.trim().toLowerCase();
  if (!x) return porDefecto;
  if (SI.has(x)) return true;
  if (NO.has(x)) return false;
  return null;
}

function entero(v: string, min: number, max: number): number | null | "mal" {
  const x = v.trim();
  if (!x) return null;
  if (!/^\d+$/.test(x)) return "mal";
  const n = Number(x);
  return n >= min && n <= max ? n : "mal";
}

/** Código CIE-10 sin punto y en mayúsculas (K02.1 → K021). */
export function normalizarCodigoCie10(v: string): string | null {
  const c = v.trim().toUpperCase().replace(/\./g, "");
  return /^[A-Z][0-9]{2}[0-9A-Z]{0,2}$/.test(c) ? c : null;
}

export interface ResultadoCie10 {
  validas: Array<{ fila: number; datos: FilaCie10 }>;
  errores: Array<{ fila: number; mensajes: string[] }>;
  repetidas: Array<{ fila: number; codigo: string; filaOriginal: number }>;
}

/** Interpreta las filas de datos (sin encabezado). El número de fila es el del archivo (encabezado = 1). */
export function parsearFilasCie10(filas: readonly string[][], m: MapeoCie10): ResultadoCie10 {
  const res: ResultadoCie10 = { validas: [], errores: [], repetidas: [] };
  const vistos = new Map<string, number>();
  const cel = (f: string[], c: CampoCie10) => (m[c] === null ? "" : String(f[m[c] as number] ?? "").replace(/\u00a0/g, " ").trim());
  filas.forEach((f, idx) => {
    const fila = idx + 2;
    if (f.every((x) => !String(x ?? "").trim())) return;
    const mensajes: string[] = [];
    const codigo = normalizarCodigoCie10(cel(f, "codigo"));
    if (!codigo) mensajes.push("Código CIE-10 no válido (letra y 2 a 4 caracteres, por ejemplo K021).");
    const nombre = cel(f, "nombre");
    if (!nombre || nombre.length > 1000) mensajes.push("El nombre es obligatorio (máximo 1000 caracteres).");
    const habilitado = booleano(cel(f, "habilitado"), true);
    if (habilitado === null) mensajes.push("«habilitado» debe ser True o False.");
    const odonto = booleano(cel(f, "es_odontologico"), false);
    if (odonto === null) mensajes.push("«es_odontologico» debe ser True o False.");
    const sexo = entero(cel(f, "aplica_sexo"), 1, 3);
    if (sexo === "mal") mensajes.push("«aplica_sexo» debe ser 1, 2 o 3.");
    const emin = entero(cel(f, "edad_min"), 0, 999);
    const emax = entero(cel(f, "edad_max"), 0, 999);
    if (emin === "mal" || emax === "mal") mensajes.push("Las edades deben ser números entre 0 y 999.");
    if (mensajes.length || !codigo) {
      res.errores.push({ fila, mensajes });
      return;
    }
    const previa = vistos.get(codigo);
    if (previa !== undefined) {
      res.repetidas.push({ fila, codigo, filaOriginal: previa });
      return;
    }
    vistos.set(codigo, fila);
    res.validas.push({
      fila,
      datos: {
        codigo, nombre, descripcion: cel(f, "descripcion").slice(0, 1000) || null, habilitado: habilitado as boolean,
        aplica_sexo: sexo === null || sexo === "mal" ? null : (sexo as 1 | 2 | 3), edad_min: emin === "mal" ? null : emin, edad_max: emax === "mal" ? null : emax,
        capitulo: cel(f, "capitulo").slice(0, 300) || null, es_odontologico: odonto as boolean,
      },
    });
  });
  return res;
}

const texto = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const numero = (v: unknown, min: number, max: number): number | null | undefined =>
  v === null || v === undefined ? null : typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : undefined;

/** Valida un lote que llega al servidor (nunca se confía en el navegador). */
export function validarLoteCie10(filas: unknown): FilaCie10[] | null {
  if (!Array.isArray(filas) || filas.length === 0 || filas.length > TAMANO_LOTE_CIE10) return null;
  const out: FilaCie10[] = [];
  for (const f of filas) {
    if (!f || typeof f !== "object") return null;
    const r = f as Record<string, unknown>;
    const codigo = typeof r.codigo === "string" ? normalizarCodigoCie10(r.codigo) : null;
    const nombre = typeof r.nombre === "string" ? r.nombre.trim() : "";
    const sexo = numero(r.aplica_sexo, 1, 3);
    const emin = numero(r.edad_min, 0, 999);
    const emax = numero(r.edad_max, 0, 999);
    if (!codigo || !nombre || nombre.length > 1000 || sexo === undefined || emin === undefined || emax === undefined) return null;
    out.push({
      codigo, nombre, descripcion: texto(r.descripcion, 1000), habilitado: r.habilitado !== false, aplica_sexo: sexo as FilaCie10["aplica_sexo"],
      edad_min: emin, edad_max: emax, capitulo: texto(r.capitulo, 300), es_odontologico: r.es_odontologico === true,
    });
  }
  return out;
}
