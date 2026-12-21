import type { CampoPaciente, ConfigCampos } from "../constantes";
import { CAMPOS_CONFIG } from "../constantes";
import { validarPaciente, type EntradaPaciente, type PacienteGuardable } from "../esquema";
import { COLUMNAS_IMPORTACION, normalizarEncabezado, type Mapeo } from "./encabezados";

export const TAMANO_LOTE = 500;

export interface FilaValida {
  /** Número de fila en el archivo (la 1 es el encabezado). */
  fila: number;
  datos: PacienteGuardable;
}
export interface FilaConError {
  fila: number;
  mensajes: string[];
  /** Valores originales de la fila (para el informe). */
  valores: string[];
}
export interface FilaDuplicada {
  fila: number;
  filaOriginal: number;
  tipo_documento: string;
  numero_documento: string;
}
export interface ResultadoParseo {
  validas: FilaValida[];
  errores: FilaConError[];
  /** Repetidas dentro del mismo archivo: se omite la segunda y las siguientes. */
  duplicadasEnArchivo: FilaDuplicada[];
  vacias: number;
}

/** Texto de una celda: cadenas recortadas, números sin notación científica, fechas en ISO. */
export function celdaATexto(valor: unknown): string {
  if (valor === null || valor === undefined) return "";
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? "" : valor.toISOString().slice(0, 10);
  if (typeof valor === "boolean") return valor ? "sí" : "no";
  if (typeof valor === "number") return Number.isFinite(valor) ? (Number.isInteger(valor) ? valor.toLocaleString("fullwide", { useGrouping: false }) : String(valor)) : "";
  return String(valor).replace(/\u00a0/g, " ").trim();
}

const TIPOS_ALIAS: Record<string, string> = {
  cc: "CC", "c c": "CC", cedula: "CC", "cedula de ciudadania": "CC", "cedula ciudadania": "CC",
  ti: "TI", "tarjeta de identidad": "TI", "tarjeta identidad": "TI",
  ce: "CE", "cedula de extranjeria": "CE", "cedula extranjeria": "CE",
  pa: "PA", pasaporte: "PA",
  rc: "RC", "registro civil": "RC", "registro civil de nacimiento": "RC", nuip: "RC",
  ppt: "PPT", "permiso por proteccion temporal": "PPT",
  pep: "PEP", "permiso especial de permanencia": "PEP",
  ms: "MS", "menor sin identificacion": "MS", "menor sin id": "MS",
  as: "AS", "adulto sin identificacion": "AS", "adulto sin id": "AS",
};

export function interpretarTipoDocumento(texto: string): string | null {
  return TIPOS_ALIAS[normalizarEncabezado(texto)] ?? null;
}

/** «M» es Mujer (códigos RIPS); si el archivo usa «F», entonces «M» es masculino. */
export function interpretarSexo(texto: string, mEsMasculino = false): string | null {
  const t = normalizarEncabezado(texto);
  if (["h", "hombre", "masculino", "varon", "male"].includes(t)) return "H";
  if (["mujer", "femenino", "f", "female"].includes(t)) return "M";
  if (t === "m") return mEsMasculino ? "H" : "M";
  if (["i", "indeterminado", "intersexual", "indefinido"].includes(t)) return "I";
  return null;
}

export function interpretarZona(texto: string): string | null {
  const t = normalizarEncabezado(texto);
  if (["u", "urbana", "urbano", "cabecera"].includes(t)) return "U";
  if (["r", "rural", "resto"].includes(t)) return "R";
  return null;
}

export function interpretarRegimen(texto: string): string | null {
  const t = normalizarEncabezado(texto);
  if (t.startsWith("contributivo") || t === "c") return "contributivo";
  if (t.startsWith("subsidiado") || t === "s") return "subsidiado";
  if (t.startsWith("especial") || t.startsWith("excepcion") || t === "e") return "especial";
  if (t.startsWith("particular") || t.startsWith("privado") || t === "p") return "particular";
  return null;
}

export function interpretarSiNo(texto: string): boolean {
  return ["si", "s", "x", "1", "true", "verdadero", "yes", "y", "autoriza"].includes(normalizarEncabezado(texto));
}

/** Fecha del archivo → «yyyy-mm-dd». Acepta día/mes/año, año-mes-día y el número de serie de Excel. Devuelve null si no la entiende. */
export function interpretarFecha(texto: string): string | null {
  const t = texto.trim();
  if (!t) return "";
  const iso = (y: number, m: number, d: number) => `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/.exec(t);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t);
  if (m) return iso(Number(m[3]), Number(m[2]), Number(m[1]));
  if (/^\d{4,5}(\.\d+)?$/.test(t)) {
    const serie = Math.floor(Number(t));
    if (serie >= 1 && serie <= 80000) {
      const f = new Date(Date.UTC(1899, 11, 30) + serie * 86400000);
      return iso(f.getUTCFullYear(), f.getUTCMonth() + 1, f.getUTCDate());
    }
  }
  return null;
}

const ETIQUETA: Record<CampoPaciente, string> = Object.fromEntries(COLUMNAS_IMPORTACION.map((c) => [c.campo, c.etiqueta])) as Record<CampoPaciente, string>;

/** Campos que la clínica exige y que el mapeo dejó sin columna. */
export function camposObligatoriosSinColumna(mapeo: Mapeo, config: ConfigCampos): CampoPaciente[] {
  const faltan: CampoPaciente[] = [];
  const sin = (c: CampoPaciente) => mapeo[c] === null || mapeo[c] === undefined;
  if (sin("numero_documento")) faltan.push("numero_documento");
  if (sin("nombres")) faltan.push("nombres");
  if (sin("apellidos")) faltan.push("apellidos");
  for (const campo of CAMPOS_CONFIG) {
    if (campo === "documento" || campo === "nombres" || campo === "apellidos") continue;
    const regla = config[campo];
    if (!regla.visible || !regla.requerido) continue;
    const col = campo === "acudiente" ? "acudiente_nombre" : (campo as CampoPaciente);
    if (sin(col)) faltan.push(col);
  }
  return faltan;
}

export function etiquetaCampo(campo: CampoPaciente): string {
  return ETIQUETA[campo];
}

/**
 * Convierte las filas del archivo (sin el encabezado) en pacientes válidos, errores por fila y duplicados del archivo.
 * La numeración de filas coincide con la del archivo (la primera fila de datos es la 2).
 */
export function parsearFilas(filas: ReadonlyArray<ReadonlyArray<unknown>>, mapeo: Mapeo, config: ConfigCampos): ResultadoParseo {
  const res: ResultadoParseo = { validas: [], errores: [], duplicadasEnArchivo: [], vacias: 0 };
  const tomar = (fila: ReadonlyArray<unknown>, campo: CampoPaciente): string => {
    const idx = mapeo[campo];
    return idx === null || idx === undefined ? "" : celdaATexto(fila[idx]);
  };
  const mEsMasculino = mapeo.sexo != null && filas.some((f) => ["f", "femenino"].includes(normalizarEncabezado(tomar(f, "sexo"))));
  const vistos = new Map<string, number>();

  filas.forEach((fila, i) => {
    const numeroFila = i + 2;
    const texto = fila.map(celdaATexto);
    if (texto.every((c) => c === "")) {
      res.vacias++;
      return;
    }
    const mensajes: string[] = [];
    const entrada: EntradaPaciente = {};

    for (const col of COLUMNAS_IMPORTACION) {
      if (col.campo === "consentimiento_datos") continue;
      const crudo = tomar(fila, col.campo);
      let valor: string | null = crudo;
      if (col.campo === "tipo_documento") {
        valor = crudo === "" ? (mapeo.tipo_documento == null ? "CC" : "") : interpretarTipoDocumento(crudo);
        if (valor === null) {
          mensajes.push(`${ETIQUETA.tipo_documento}: «${crudo}» no se reconoce (usa CC, TI, CE, PA, RC, PPT, PEP, MS o AS).`);
          valor = "";
        }
      } else if (col.campo === "sexo" && crudo) valor = interpretarSexo(crudo, mEsMasculino);
      else if (col.campo === "zona" && crudo) valor = interpretarZona(crudo);
      else if (col.campo === "regimen" && crudo) valor = interpretarRegimen(crudo);
      else if (col.campo === "fecha_nacimiento" && crudo) valor = interpretarFecha(crudo);
      else if (col.campo === "numero_documento") valor = crudo.replace(/\.0+$/, "");

      if (valor === null) {
        mensajes.push(`${ETIQUETA[col.campo]}: «${crudo}» no se reconoce.`);
        valor = "";
      }
      entrada[col.campo] = valor;
    }
    entrada.consentimiento_datos = interpretarSiNo(tomar(fila, "consentimiento_datos"));

    const r = validarPaciente(entrada, config);
    if (!r.ok) for (const [campo, msg] of Object.entries(r.errores)) mensajes.push(`${ETIQUETA[campo as CampoPaciente] ?? campo}: ${msg}`);
    if (mensajes.length > 0 || !r.ok) {
      res.errores.push({ fila: numeroFila, mensajes, valores: texto });
      return;
    }

    const clave = `${r.datos.tipo_documento}|${r.datos.numero_documento}`;
    const previa = vistos.get(clave);
    if (previa !== undefined) {
      res.duplicadasEnArchivo.push({ fila: numeroFila, filaOriginal: previa, tipo_documento: r.datos.tipo_documento, numero_documento: r.datos.numero_documento });
      return;
    }
    vistos.set(clave, numeroFila);
    res.validas.push({ fila: numeroFila, datos: r.datos });
  });
  return res;
}

/** Divide en lotes de hasta `tamano` elementos. */
export function enLotes<T>(items: readonly T[], tamano: number = TAMANO_LOTE): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < items.length; i += tamano) lotes.push(items.slice(i, i + tamano));
  return lotes;
}
