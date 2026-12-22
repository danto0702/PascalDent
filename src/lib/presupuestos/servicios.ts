import { MAX_PESOS, parsearPesos } from "./dinero";
import type { Servicio } from "./tipos";

/** Categorías sugeridas (solo ayuda para escribir; la clínica puede usar las suyas). No llevan precios. */
export const CATEGORIAS_SUGERIDAS = ["Diagnóstico", "Prevención", "Operatoria", "Endodoncia", "Cirugía", "Periodoncia", "Prótesis", "Ortodoncia", "Estética", "Otros"] as const;

export interface ServicioEntrada {
  nombre: string;
  cups_codigo: string | null;
  categoria: string | null;
  precio_base: number;
  duracion_min: number | null;
  activo: boolean;
}

export type ValidacionServicio = { ok: true; datos: ServicioEntrada } | { ok: false; error: string };

const CUPS = /^[0-9A-Z]{6}$/;

/** Validación de un servicio (formulario o fila importada). La base vuelve a validar todo. */
export function validarServicio(x: { nombre?: unknown; cups_codigo?: unknown; categoria?: unknown; precio?: unknown; duracion_min?: unknown; activo?: unknown }): ValidacionServicio {
  const nombre = String(x.nombre ?? "").replace(/\s+/g, " ").trim();
  if (nombre.length < 2) return { ok: false, error: "Escribe el nombre del servicio (mínimo 2 letras)." };
  if (nombre.length > 160) return { ok: false, error: "El nombre del servicio es muy largo (máximo 160 caracteres)." };
  const cupsTxt = String(x.cups_codigo ?? "").trim().toUpperCase();
  if (cupsTxt && !CUPS.test(cupsTxt)) return { ok: false, error: "El código CUPS debe tener 6 caracteres (números o letras)." };
  const categoria = String(x.categoria ?? "").replace(/\s+/g, " ").trim();
  if (categoria.length > 60) return { ok: false, error: "La categoría es muy larga (máximo 60 caracteres)." };
  const precio = parsearPesos(x.precio as string | number | null);
  if (precio === null) return { ok: false, error: `El precio debe ser un valor en pesos, sin decimales, de $ 0 a $ ${MAX_PESOS.toLocaleString("es-CO")}.` };
  let duracion: number | null = null;
  const durTxt = String(x.duracion_min ?? "").trim();
  if (durTxt) {
    const d = Number(durTxt);
    if (!Number.isInteger(d) || d < 5 || d > 600) return { ok: false, error: "La duración va de 5 a 600 minutos." };
    duracion = d;
  }
  return { ok: true, datos: { nombre, cups_codigo: cupsTxt || null, categoria: categoria || null, precio_base: precio, duracion_min: duracion, activo: x.activo === undefined ? true : x.activo === true } };
}

// ───────── Importar / exportar (CSV o XLSX) ─────────

export const ENCABEZADOS_SERVICIOS = ["Servicio", "Código CUPS", "Categoría", "Precio (COP)", "Duración (min)", "Activo"] as const;

const quitarTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const norm = (t: string) => quitarTildes(t).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const ALIAS: Record<keyof ReturnType<typeof columnasVacias>, string[]> = {
  nombre: ["servicio", "nombre", "nombre del servicio", "procedimiento", "tratamiento"],
  cups_codigo: ["codigo cups", "cups", "codigo"],
  categoria: ["categoria", "grupo", "especialidad"],
  precio: ["precio cop", "precio", "valor", "tarifa", "precio base", "precio cop pesos"],
  duracion_min: ["duracion min", "duracion", "minutos", "duracion minutos"],
  activo: ["activo", "estado", "vigente"],
};
function columnasVacias() { return { nombre: -1, cups_codigo: -1, categoria: -1, precio: -1, duracion_min: -1, activo: -1 }; }

export interface FilaServicioImportada extends ServicioEntrada { fila: number }
export interface ResultadoImportacion {
  validas: FilaServicioImportada[];
  errores: Array<{ fila: number; mensaje: string }>;
  /** Error que impide leer el archivo (por ejemplo, no hay columnas Servicio y Precio). */
  fatal?: string;
}

function siNo(v: string): boolean | null {
  const t = norm(v);
  if (!t) return true; // vacío = activo
  if (["si", "s", "1", "true", "activo", "x", "yes"].includes(t)) return true;
  if (["no", "n", "0", "false", "inactivo"].includes(t)) return false;
  return null;
}

export const MAX_FILAS_SERVICIOS = 2000;

/** Convierte las filas de un CSV/XLSX (primera fila = encabezados) en servicios validados. */
export function leerServiciosDeFilas(filas: ReadonlyArray<ReadonlyArray<string>>): ResultadoImportacion {
  if (!filas.length) return { validas: [], errores: [], fatal: "El archivo está vacío." };
  const enc = filas[0].map((h) => norm(String(h ?? "")));
  const col = columnasVacias();
  for (const k of Object.keys(col) as Array<keyof typeof col>) col[k] = enc.findIndex((h) => ALIAS[k].includes(h));
  if (col.nombre < 0 || col.precio < 0) return { validas: [], errores: [], fatal: "No encontramos las columnas «Servicio» y «Precio (COP)». Usa el archivo de ejemplo que puedes descargar aquí." };
  const datos = filas.slice(1).map((f, i) => ({ f, n: i + 2 })).filter(({ f }) => f.some((c) => String(c ?? "").trim() !== ""));
  if (!datos.length) return { validas: [], errores: [], fatal: "El archivo no tiene servicios debajo de los encabezados." };
  if (datos.length > MAX_FILAS_SERVICIOS) return { validas: [], errores: [], fatal: `El archivo tiene más de ${MAX_FILAS_SERVICIOS.toLocaleString("es-CO")} servicios. Divídelo en partes.` };
  const validas: FilaServicioImportada[] = [];
  const errores: Array<{ fila: number; mensaje: string }> = [];
  const vistos = new Map<string, number>();
  const celda = (f: ReadonlyArray<string>, c: number) => (c >= 0 ? String(f[c] ?? "") : "");
  for (const { f, n } of datos) {
    const activo = siNo(celda(f, col.activo));
    if (activo === null) { errores.push({ fila: n, mensaje: "La columna Activo debe decir Sí o No." }); continue; }
    const v = validarServicio({ nombre: celda(f, col.nombre), cups_codigo: celda(f, col.cups_codigo), categoria: celda(f, col.categoria), precio: celda(f, col.precio), duracion_min: celda(f, col.duracion_min), activo });
    if (!v.ok) { errores.push({ fila: n, mensaje: v.error }); continue; }
    const clave = norm(v.datos.nombre);
    const antes = vistos.get(clave);
    if (antes) { errores.push({ fila: n, mensaje: `Repite el servicio de la fila ${antes}.` }); continue; }
    vistos.set(clave, n);
    validas.push({ ...v.datos, fila: n });
  }
  return { validas, errores };
}

/** Filas para exportar el catálogo (CSV o XLSX), con los mismos encabezados que se importan. */
export function serviciosAFilas(servicios: readonly Servicio[]): Array<Array<string | number>> {
  return [
    [...ENCABEZADOS_SERVICIOS],
    ...servicios.map((s) => [s.nombre, s.cups_codigo ?? "", s.categoria ?? "", s.precio_base, s.duracion_min ?? "", s.activo ? "Sí" : "No"]),
  ];
}

/** Archivo de ejemplo: solo los encabezados (no trae servicios ni precios inventados). */
export function plantillaServicios(): Array<Array<string | number>> {
  return [[...ENCABEZADOS_SERVICIOS]];
}

/** Instrucciones de la hoja «Instrucciones» del archivo de ejemplo. */
export const INSTRUCCIONES_SERVICIOS: ReadonlyArray<ReadonlyArray<string>> = [
  ["Columna", "Obligatoria", "Cómo llenarla"],
  ["Servicio", "Sí", "Nombre como lo quieres ver en el presupuesto. Si ya existe un servicio con ese nombre, se actualiza."],
  ["Código CUPS", "No", "6 caracteres del catálogo CUPS vigente. Déjalo vacío si no aplica."],
  ["Categoría", "No", "Por ejemplo Operatoria, Cirugía o Prevención."],
  ["Precio (COP)", "Sí", "Pesos enteros, sin decimales. Puedes escribir 80000 o 80.000."],
  ["Duración (min)", "No", "Entre 5 y 600 minutos."],
  ["Activo", "No", "Sí o No. Si lo dejas vacío, queda activo."],
];

/** Búsqueda en la lista: todas las palabras (sin tildes ni mayúsculas) en nombre, categoría o código CUPS. */
export function filtrarServicios<T extends { nombre: string; categoria: string | null; cups_codigo: string | null }>(lista: readonly T[], q: string): T[] {
  const terminos = norm(q).split(" ").filter(Boolean);
  if (!terminos.length) return [...lista];
  return lista.filter((s) => {
    const h = norm(`${s.nombre} ${s.categoria ?? ""} ${s.cups_codigo ?? ""}`);
    return terminos.every((t) => h.includes(t));
  });
}
