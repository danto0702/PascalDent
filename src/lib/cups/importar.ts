import { celdaATexto, enLotes } from "@/lib/pacientes/importar/filas";
import { normalizarEncabezado } from "@/lib/pacientes/importar/encabezados";

/**
 * Carga del catálogo CUPS desde el archivo oficial (.csv, .xlsx) o la resolución en PDF (ver pdf.ts).
 * Reutiliza la lectura de archivos y la normalización de encabezados de la importación de pacientes.
 * No trae ningún código de ejemplo: solo interpreta lo que cargue el super administrador.
 * Formato: codigo, descripcion, capitulo, grupo, subgrupo, categoria, es_odontologico, notas.
 */

export type CampoCups = "codigo" | "descripcion" | "capitulo" | "grupo" | "subgrupo" | "categoria" | "es_odontologico" | "notas";

export interface ColumnaCups {
  campo: CampoCups;
  etiqueta: string;
  obligatorio: boolean;
  alias: readonly string[];
}

export const COLUMNAS_CUPS: readonly ColumnaCups[] = [
  { campo: "codigo", etiqueta: "Código CUPS", obligatorio: true, alias: ["codigo", "codigo cups", "cups", "cod cups", "cod", "codigo del procedimiento", "codigo procedimiento"] },
  { campo: "descripcion", etiqueta: "Descripción", obligatorio: true, alias: ["descripcion", "nombre", "nombre del procedimiento", "procedimiento", "descripcion del procedimiento", "descripcion cups"] },
  { campo: "capitulo", etiqueta: "Capítulo o sección", obligatorio: false, alias: ["capitulo", "seccion", "capitulo seccion", "capitulo o seccion", "nombre capitulo", "nombre seccion"] },
  { campo: "grupo", etiqueta: "Grupo", obligatorio: false, alias: ["grupo", "nombre grupo"] },
  { campo: "subgrupo", etiqueta: "Subgrupo", obligatorio: false, alias: ["subgrupo", "sub grupo", "nombre subgrupo"] },
  { campo: "categoria", etiqueta: "Categoría", obligatorio: false, alias: ["categoria", "nombre categoria"] },
  { campo: "es_odontologico", etiqueta: "Es odontológico", obligatorio: false, alias: ["es odontologico", "odontologico", "odontologia"] },
  { campo: "notas", etiqueta: "Notas", obligatorio: false, alias: ["notas", "nota", "observaciones", "observacion", "aclaraciones"] },
];

export type MapeoCups = Partial<Record<CampoCups, number | null>>;

export function mapearEncabezadosCups(encabezados: readonly string[]): MapeoCups {
  const norm = encabezados.map((h) => normalizarEncabezado(String(h ?? "")));
  const mapeo: MapeoCups = Object.fromEntries(COLUMNAS_CUPS.map((c) => [c.campo, null]));
  const usadas = new Set<number>();
  for (const c of COLUMNAS_CUPS) {
    const i = norm.findIndex((h, idx) => !usadas.has(idx) && h !== "" && c.alias.includes(h));
    if (i >= 0) {
      mapeo[c.campo] = i;
      usadas.add(i);
    }
  }
  // Coincidencia parcial por palabras completas para lo que no calzó exacto («subgrupo» no cuenta como «grupo»).
  for (const c of COLUMNAS_CUPS) {
    if (mapeo[c.campo] !== null) continue;
    const i = norm.findIndex((h, idx) => !usadas.has(idx) && h !== "" && c.alias.some((a) => a.length >= 4 && ` ${h} `.includes(` ${a} `)));
    if (i >= 0) {
      mapeo[c.campo] = i;
      usadas.add(i);
    }
  }
  return mapeo;
}

export function camposCupsFaltantes(mapeo: MapeoCups): CampoCups[] {
  return COLUMNAS_CUPS.filter((c) => c.obligatorio && (mapeo[c.campo] === null || mapeo[c.campo] === undefined)).map((c) => c.campo);
}

export interface FilaCups {
  codigo: string;
  descripcion: string;
  capitulo: string | null;
  grupo: string | null;
  subgrupo: string | null;
  categoria: string | null;
  es_odontologico: boolean;
  notas: string | null;
}

export interface OpcionesCups {
  /** Si no hay columna «es odontológico», se marca así lo que contenga este texto (sin tildes) en capítulo, grupo o descripción. */
  textoOdontologico: string;
}

export interface ResultadoCups {
  validas: Array<{ fila: number; datos: FilaCups }>;
  errores: Array<{ fila: number; mensajes: string[] }>;
  repetidas: Array<{ fila: number; codigo: string; filaOriginal: number }>;
  /** Códigos a los que se les completaron ceros a la izquierda (Excel los pierde en columnas numéricas). */
  conCerosCompletados: number;
  vacias: number;
}

const normalizar = normalizarEncabezado;

/** Código de 6 caracteres en mayúsculas; completa ceros si Excel los quitó (solo dígitos, 4 o 5). */
export function normalizarCodigoCups(crudo: string): { codigo: string; completado: boolean } | null {
  const s = crudo.replace(/[\s.\-]/g, "").toUpperCase();
  if (/^\d{4,5}$/.test(s)) return { codigo: s.padStart(6, "0"), completado: true };
  if (/^[0-9A-Z]{6}$/.test(s)) return { codigo: s, completado: false };
  return null;
}

export function parsearBooleano(v: string, porDefecto: boolean): boolean {
  const n = normalizar(v);
  if (["si", "s", "1", "true", "verdadero", "x"].includes(n)) return true;
  if (["no", "n", "0", "false", "falso"].includes(n)) return false;
  return porDefecto;
}

const corto = (s: string, max: number) => (s ? s.slice(0, max) : null);

export function parsearFilasCups(datos: readonly string[][], mapeo: MapeoCups, opciones: OpcionesCups): ResultadoCups {
  const res: ResultadoCups = { validas: [], errores: [], repetidas: [], conCerosCompletados: 0, vacias: 0 };
  const vistos = new Map<string, number>();
  const aguja = normalizar(opciones.textoOdontologico);
  const celda = (fila: readonly string[], c: CampoCups) => {
    const i = mapeo[c];
    return i === null || i === undefined ? "" : celdaATexto(fila[i]);
  };
  datos.forEach((fila, idx) => {
    const nFila = idx + 2;
    if (fila.every((c) => celdaATexto(c) === "")) {
      res.vacias++;
      return;
    }
    const mensajes: string[] = [];
    const cod = normalizarCodigoCups(celda(fila, "codigo"));
    if (!cod) mensajes.push(`Código no válido: «${celda(fila, "codigo")}». Debe tener 6 caracteres.`);
    const descripcion = celda(fila, "descripcion").replace(/\s+/g, " ");
    if (!descripcion) mensajes.push("Falta la descripción.");
    else if (descripcion.length > 1000) mensajes.push("La descripción supera 1000 caracteres.");
    if (mensajes.length || !cod) {
      res.errores.push({ fila: nFila, mensajes });
      return;
    }
    const previa = vistos.get(cod.codigo);
    if (previa !== undefined) {
      res.repetidas.push({ fila: nFila, codigo: cod.codigo, filaOriginal: previa });
      return;
    }
    vistos.set(cod.codigo, nFila);
    if (cod.completado) res.conCerosCompletados++;
    const capitulo = celda(fila, "capitulo");
    const grupo = celda(fila, "grupo");
    const colOdonto = mapeo.es_odontologico;
    const porTexto = aguja !== "" && [capitulo, grupo, descripcion].some((t) => normalizar(t).includes(aguja));
    res.validas.push({
      fila: nFila,
      datos: {
        codigo: cod.codigo,
        descripcion,
        capitulo: corto(capitulo, 300),
        grupo: corto(grupo, 300),
        subgrupo: corto(celda(fila, "subgrupo"), 300),
        categoria: corto(celda(fila, "categoria"), 300),
        es_odontologico: colOdonto !== null && colOdonto !== undefined ? parsearBooleano(celda(fila, "es_odontologico"), false) : porTexto,
        notas: corto(celda(fila, "notas"), 2000),
      },
    });
  });
  return res;
}

export const TAMANO_LOTE_CUPS = 500;
export { enLotes };

const texto = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** Valida un lote que llega al servidor (nunca se confía en el navegador). */
export function validarLoteCups(filas: unknown): FilaCups[] | null {
  if (!Array.isArray(filas) || filas.length === 0 || filas.length > TAMANO_LOTE_CUPS) return null;
  const out: FilaCups[] = [];
  for (const f of filas) {
    if (!f || typeof f !== "object") return null;
    const r = f as Record<string, unknown>;
    const cod = typeof r.codigo === "string" ? normalizarCodigoCups(r.codigo) : null;
    const descripcion = typeof r.descripcion === "string" ? r.descripcion.trim() : "";
    if (!cod || cod.completado || !descripcion || descripcion.length > 1000) return null;
    out.push({
      codigo: cod.codigo,
      descripcion,
      capitulo: texto(r.capitulo, 300),
      grupo: texto(r.grupo, 300),
      subgrupo: texto(r.subgrupo, 300),
      categoria: texto(r.categoria, 300),
      es_odontologico: r.es_odontologico === true,
      notas: texto(r.notas, 2000),
    });
  }
  return out;
}

/** Fecha ISO aaaa-mm-dd válida (vigencia de la resolución). */
export function fechaIsoValida(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && d.getUTCFullYear() >= 1990 && d.getUTCFullYear() <= 2100 ? v : null;
}

/** Resolución y fecha de vigencia que traiga el archivo (columnas «version» y «vigencia_desde»), para prellenar el formulario. */
export function metadatosDelArchivo(matriz: readonly string[][]): { resolucion: string; vigencia: string } {
  const norm = (matriz[0] ?? []).map((h) => normalizarEncabezado(String(h ?? "")));
  const iVer = norm.findIndex((h) => ["version", "version resolucion", "resolucion"].includes(h));
  const iVig = norm.findIndex((h) => ["vigencia desde", "vigencia", "fecha vigencia"].includes(h));
  const primero = (i: number) => (i < 0 ? "" : (matriz.slice(1).map((f) => celdaATexto(f[i])).find((v) => v) ?? ""));
  return { resolucion: primero(iVer).slice(0, 200), vigencia: fechaIsoValida(primero(iVig)) ?? "" };
}
