import { decodificarTexto, leerXlsx, MAX_BYTES_ARCHIVO, MAX_FILAS, parsearCsv } from "@/lib/pacientes/importar/archivo";
import { normalizarEncabezado } from "@/lib/pacientes/importar/encabezados";
import { LARGO_MINIMO_CODIGO, tablaRipsDe, type TablaRips } from "./tablas";

/** Lectura de los archivos oficiales «TablaReferencia_*» del SISPRO (.xlsx o .csv). No trae ni completa ningún código. */

export const TAMANO_LOTE_RIPS = 500;

export interface FilaRef {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  activo: boolean;
  /** Columnas Extra_* tal cual vienen (la clave es el encabezado del archivo). */
  extra: Record<string, string>;
}

export interface ArchivoRef {
  archivo: string;
  tabla: TablaRips;
  filas: FilaRef[];
  /** Con errores no se puede guardar: las filas malas quedarían fuera y sus códigos se desactivarían. */
  errores: string[];
  avisos: string[];
}

export type ResultadoArchivoRef = ({ ok: true } & ArchivoRef) | { ok: false; archivo: string; error: string };

export interface MatrizRef {
  filas: string[][];
  /** Posiciones «fila:columna» guardadas como número en el .xlsx. */
  numericas: ReadonlySet<string>;
}

/** «2344c927-TablaReferencia_Municipio__1 (2).xlsx» → «Municipio». */
export function tablaDelNombre(archivo: string): string | null {
  const m = /TablaReferencia[_ -]+(.+?)(?:__?\d+)?(?:\s*\(\d+\))?\.(?:xlsx|csv|txt)$/i.exec(archivo);
  return m ? m[1].trim() : null;
}

const SI = new Set(["si", "s", "true", "1", "verdadero", "yes"]);
const NO = new Set(["no", "n", "false", "0", "falso"]);

export function interpretarTabla(archivo: string, { filas, numericas }: MatrizRef): ResultadoArchivoRef {
  const falla = (error: string): ResultadoArchivoRef => ({ ok: false, archivo, error });
  if (filas.length < 2) return falla("El archivo no tiene datos. La primera fila debe tener los encabezados.");
  const encabezados = filas[0].map((h) => String(h ?? "").trim());
  const norm = encabezados.map((h) => normalizarEncabezado(h));
  const col = (nombre: string) => norm.indexOf(nombre);
  const iTabla = col("tabla"), iCodigo = col("codigo"), iNombre = col("nombre"), iDesc = col("descripcion"), iHab = col("habilitado");
  if (iCodigo < 0 || iNombre < 0) return falla("No reconocemos este archivo: le faltan las columnas «Codigo» y «Nombre» de las tablas de referencia del SISPRO.");

  const datos = filas.map((f, i) => ({ f, i })).slice(1).filter(({ f }) => f.some((x) => String(x ?? "").trim()));
  if (!datos.length) return falla("El archivo no tiene datos debajo de los encabezados.");
  const declaradas = iTabla < 0 ? [] : [...new Set(datos.map(({ f }) => String(f[iTabla] ?? "").trim()).filter(Boolean))];
  if (declaradas.length > 1) return falla("El archivo mezcla varias tablas en la columna «Tabla». Sube un archivo por tabla.");
  const nombreTabla = declaradas[0] ?? tablaDelNombre(archivo);
  if (!nombreTabla) return falla("No sabemos a qué tabla pertenece: no trae la columna «Tabla» y el nombre no es «TablaReferencia_…».");
  const tabla = tablaRipsDe(nombreTabla);
  if (!tabla) {
    return falla(nombreTabla.toUpperCase() === "CIE10"
      ? "Esta es la tabla CIE10: se carga en «Catálogo CIE-10», no aquí."
      : `La tabla «${nombreTabla}» no es una de las que usa RIPS en PascalDent.`);
  }

  const extras = encabezados.map((h, i) => ({ h, i })).filter(({ h }) => /^extra_/i.test(h));
  const salida: FilaRef[] = [];
  const errores: string[] = [];
  const vistos = new Set<string>();
  let repetidos = 0, numeros = 0, cortos = 0;
  const minimo = LARGO_MINIMO_CODIGO[tabla];
  for (const { f, i } of datos) {
    const cel = (c: number) => (c < 0 ? "" : String(f[c] ?? "").replace(/\u00a0/g, " ").trim());
    const codigo = cel(iCodigo), nombre = cel(iNombre), hab = cel(iHab).toLowerCase();
    const problemas: string[] = [];
    if (!codigo || codigo.length > 40) problemas.push("código vacío o demasiado largo");
    if (!nombre || nombre.length > 1000) problemas.push("nombre vacío o demasiado largo");
    if (hab && !SI.has(hab) && !NO.has(hab)) problemas.push("«Habilitado» debe ser SI o NO");
    if (problemas.length) { errores.push(`Fila ${i + 1}: ${problemas.join(", ")}.`); continue; }
    if (vistos.has(codigo)) { repetidos++; continue; }
    vistos.add(codigo);
    if (numericas.has(`${i}:${iCodigo}`)) numeros++;
    if (minimo && codigo.length < minimo) cortos++;
    const extra: Record<string, string> = {};
    for (const e of extras) { const v = cel(e.i); if (v) extra[e.h.slice(0, 80)] = v.slice(0, 1000); }
    salida.push({ codigo, nombre, descripcion: cel(iDesc).slice(0, 2000) || null, activo: !NO.has(hab), extra });
  }

  const avisos: string[] = [];
  if (numeros) avisos.push(`${numeros} códigos vienen guardados como número: Excel pudo quitarles los ceros a la izquierda. No se corrigen solos; compara con el archivo original del SISPRO.`);
  if (cortos) avisos.push(`${cortos} códigos tienen menos de ${minimo} caracteres, que es lo que pide el Documento Técnico: pudieron perder ceros a la izquierda. No se corrigen solos.`);
  if (repetidos) avisos.push(`${repetidos} códigos repetidos en el archivo: se toma la primera vez que aparece cada uno.`);
  if (!salida.length && !errores.length) return falla("El archivo no tiene códigos.");
  return { ok: true, archivo, tabla, filas: salida, errores, avisos };
}

/** Lee un archivo del navegador y lo interpreta. Nunca lanza: el fallo vuelve como mensaje. */
export async function leerArchivoRef(archivo: File): Promise<ResultadoArchivoRef> {
  const falla = (error: string): ResultadoArchivoRef => ({ ok: false, archivo: archivo.name, error });
  if (archivo.size > MAX_BYTES_ARCHIVO) return falla("El archivo pesa más de 10 MB.");
  const nombre = archivo.name.toLowerCase();
  if (!/\.(xlsx|csv|txt)$/.test(nombre)) return falla("Formato no admitido. Sube el archivo .xlsx o .csv del SISPRO.");
  try {
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    const numericas = new Set<string>();
    const filas = nombre.endsWith(".xlsx") ? leerXlsx(bytes, numericas) : parsearCsv(decodificarTexto(bytes));
    if (filas.length > MAX_FILAS + 1) return falla(`El archivo tiene más de ${MAX_FILAS.toLocaleString("es-CO")} filas.`);
    return interpretarTabla(archivo.name, { filas, numericas });
  } catch (e) {
    return falla(e instanceof Error ? e.message : "No pudimos leer el archivo.");
  }
}

/** Valida un lote que llega al servidor (nunca se confía en el navegador). */
export function validarLoteRef(filas: unknown): FilaRef[] | null {
  if (!Array.isArray(filas) || filas.length === 0 || filas.length > TAMANO_LOTE_RIPS) return null;
  const out: FilaRef[] = [];
  for (const x of filas) {
    if (!x || typeof x !== "object") return null;
    const r = x as Record<string, unknown>;
    const codigo = typeof r.codigo === "string" ? r.codigo.trim() : "";
    const nombre = typeof r.nombre === "string" ? r.nombre.trim() : "";
    if (!codigo || codigo.length > 40 || !nombre || nombre.length > 1000) return null;
    const extra: Record<string, string> = {};
    if (r.extra && typeof r.extra === "object" && !Array.isArray(r.extra)) {
      for (const [k, v] of Object.entries(r.extra).slice(0, 40)) if (/^extra_/i.test(k) && typeof v === "string") extra[k.slice(0, 80)] = v.slice(0, 1000);
    }
    out.push({ codigo, nombre, descripcion: typeof r.descripcion === "string" && r.descripcion.trim() ? r.descripcion.trim().slice(0, 2000) : null, activo: r.activo !== false, extra });
  }
  return out;
}
