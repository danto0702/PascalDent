import { FDI_LOWER, FDI_UPPER } from "@/lib/fdi";

/** Odontograma: numeración FDI, geometría de las superficies y estado por diente y superficie (misma regla que la función SQL odontogram_state). */

export type Superficie = "V" | "L" | "M" | "D" | "O";
export const SUPERFICIES: readonly Superficie[] = ["V", "L", "M", "D", "O"];

export type TipoEntrada = "diagnostico_inicial" | "hallazgo" | "tratamiento_realizado" | "plan";
export const TIPOS_ENTRADA: readonly TipoEntrada[] = ["diagnostico_inicial", "hallazgo", "tratamiento_realizado", "plan"];
export const TIPO_LABEL: Record<TipoEntrada, string> = {
  diagnostico_inicial: "Diagnóstico inicial",
  hallazgo: "Hallazgo",
  tratamiento_realizado: "Tratamiento realizado",
  plan: "Plan de tratamiento",
};

export type Dentadura = "permanente" | "temporal";

export const FDI_TEMPORAL_SUP = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65] as const;
export const FDI_TEMPORAL_INF = [85, 84, 83, 82, 81, 71, 72, 73, 74, 75] as const;

export function arcadas(d: Dentadura): { sup: readonly number[]; inf: readonly number[] } {
  return d === "permanente" ? { sup: FDI_UPPER, inf: FDI_LOWER } : { sup: FDI_TEMPORAL_SUP, inf: FDI_TEMPORAL_INF };
}

/** Piezas FDI válidas: permanentes 11–48 (posición 1–8) y temporales 51–85 (posición 1–5). */
export function esDienteValido(n: number): boolean {
  if (!Number.isInteger(n)) return false;
  const cuadrante = Math.floor(n / 10);
  const pos = n % 10;
  if (cuadrante >= 1 && cuadrante <= 4) return pos >= 1 && pos <= 8;
  if (cuadrante >= 5 && cuadrante <= 8) return pos >= 1 && pos <= 5;
  return false;
}

export function esTemporal(n: number): boolean {
  return n >= 51 && n <= 85;
}

export function esSuperior(n: number): boolean {
  const c = Math.floor(n / 10);
  return c === 1 || c === 2 || c === 5 || c === 6;
}

/** Cuadrantes del lado derecho del paciente (1, 4, 5, 8): se dibujan en la mitad izquierda de la pantalla. */
export function enMitadIzquierda(n: number): boolean {
  const c = Math.floor(n / 10);
  return c === 1 || c === 4 || c === 5 || c === 8;
}

/** Incisivos y caninos (la cara masticatoria se llama «incisal»). En temporales, posiciones 1–3. */
export function esAnterior(n: number): boolean {
  return n % 10 <= 3;
}

// ───────── Geometría ─────────

export type Lado = "arriba" | "abajo" | "izquierda" | "derecha";

/**
 * Qué superficie cae en cada lado del dibujo. Arriba: vestibular en la arcada superior, lingual en la inferior.
 * La mesial siempre mira hacia la línea media (el centro de la pantalla).
 */
export function ladosDeDiente(n: number): Record<Lado, Superficie> {
  const sup = esSuperior(n);
  const izq = enMitadIzquierda(n);
  return {
    arriba: sup ? "V" : "L",
    abajo: sup ? "L" : "V",
    izquierda: izq ? "D" : "M",
    derecha: izq ? "M" : "D",
  };
}

export interface PoligonoSuperficie {
  superficie: Superficie;
  /** Atributo `points` de un <polygon>. */
  puntos: string;
  /** Centro aproximado (para símbolos y rótulos). */
  cx: number;
  cy: number;
}

/** Cinco polígonos de un diente de lado `tam`: cuatro trapecios y el cuadro central (oclusal/incisal). */
export function poligonosDeDiente(n: number, tam: number, margen = Math.round(tam * 0.28)): PoligonoSuperficie[] {
  const lados = ladosDeDiente(n);
  const k = margen;
  const S = tam;
  const p = (pts: Array<[number, number]>) => pts.map(([x, y]) => `${x},${y}`).join(" ");
  return [
    { superficie: lados.arriba, puntos: p([[0, 0], [S, 0], [S - k, k], [k, k]]), cx: S / 2, cy: k / 2 },
    { superficie: lados.abajo, puntos: p([[0, S], [S, S], [S - k, S - k], [k, S - k]]), cx: S / 2, cy: S - k / 2 },
    { superficie: lados.izquierda, puntos: p([[0, 0], [k, k], [k, S - k], [0, S]]), cx: k / 2, cy: S / 2 },
    { superficie: lados.derecha, puntos: p([[S, 0], [S - k, k], [S - k, S - k], [S, S]]), cx: S - k / 2, cy: S / 2 },
    { superficie: "O", puntos: p([[k, k], [S - k, k], [S - k, S - k], [k, S - k]]), cx: S / 2, cy: S / 2 },
  ];
}

export interface DisposicionDiente {
  diente: number;
  /** Esquina superior izquierda del recuadro del diente. */
  x: number;
  y: number;
  arcada: "sup" | "inf";
  /** Línea base del número FDI. */
  numeroY: number;
}

export interface DisposicionOdontograma {
  ancho: number;
  alto: number;
  tam: number;
  dientes: DisposicionDiente[];
  lineaMediaX: number;
  planoOclusalY: number;
}

export const TAM_DIENTE = 44; // lado del recuadro en unidades del viewBox = px al 100 % (mínimo táctil)
const SEPARACION = 6;
const HUECO_MEDIO = 18;
const MARGEN = 8;
const FRANJA_NUMERO = 24;
const HUECO_ARCADAS = 36;

export function disposicionOdontograma(d: Dentadura, tam = TAM_DIENTE): DisposicionOdontograma {
  const { sup, inf } = arcadas(d);
  const n = sup.length; // 16 o 10
  const mitad = n / 2;
  const paso = tam + SEPARACION;
  const ancho = MARGEN * 2 + paso * n - SEPARACION + HUECO_MEDIO;
  const yTop = MARGEN + FRANJA_NUMERO;
  const yInf = yTop + tam + HUECO_ARCADAS;
  const xDe = (i: number) => MARGEN + i * paso + (i >= mitad ? HUECO_MEDIO : 0);
  const dientes: DisposicionDiente[] = [
    ...sup.map((diente, i) => ({ diente, x: xDe(i), y: yTop, arcada: "sup" as const, numeroY: yTop - 7 })),
    ...inf.map((diente, i) => ({ diente, x: xDe(i), y: yInf, arcada: "inf" as const, numeroY: yInf + tam + 18 })),
  ];
  return {
    ancho,
    alto: yInf + tam + FRANJA_NUMERO + MARGEN,
    tam,
    dientes,
    lineaMediaX: MARGEN + paso * mitad - SEPARACION / 2 + HUECO_MEDIO / 2,
    planoOclusalY: yTop + tam + HUECO_ARCADAS / 2,
  };
}

// ───────── Entradas y estado ─────────

export interface EntradaOdonto {
  id: string;
  seq: number;
  diente: number;
  superficie: Superficie | null;
  condition_code: string;
  tipo: TipoEntrada;
  estado: "activo" | "anulacion";
  anula_a: string | null;
  motivo: string | null;
  cups_codigo: string | null;
  observacion: string | null;
  created_by: string | null;
  created_at: string;
  autor?: string | null;
}

export interface CondicionOdonto {
  code: string;
  nombre: string;
  color: string;
  simbolo: string;
  ambito: "superficie" | "diente";
  orden: number;
}

export interface OpcionesEstado {
  /** Solo entradas hasta esta fecha (inclusive). */
  hasta?: Date | string | null;
  /** Solo el diagnóstico inicial (y sus anulaciones). */
  inicial?: boolean;
}

/** Clave de una celda: `16:O` para superficie, `16:*` para el diente completo. */
export function claveCelda(diente: number, superficie: Superficie | null): string {
  return `${diente}:${superficie ?? "*"}`;
}

/** Entradas anuladas (por id) dentro de un conjunto. */
export function idsAnuladas(entradas: readonly EntradaOdonto[]): Set<string> {
  return new Set(entradas.filter((e) => e.estado === "anulacion" && e.anula_a).map((e) => e.anula_a as string));
}

/**
 * Estado vigente por celda: la última entrada (por seq) activa y no anulada de cada diente/superficie.
 * Igual que pascaldent.odontogram_state(): la anulación solo cuenta si ocurrió hasta la fecha pedida.
 */
export function calcularEstado(entradas: readonly EntradaOdonto[], opciones: OpcionesEstado = {}): Map<string, EntradaOdonto> {
  const limite = opciones.hasta ? new Date(opciones.hasta).getTime() : Infinity;
  const base = entradas.filter((e) => new Date(e.created_at).getTime() <= limite && (!opciones.inicial || e.tipo === "diagnostico_inicial"));
  const anuladas = idsAnuladas(base);
  const estado = new Map<string, EntradaOdonto>();
  const vigentes = base.filter((e) => e.estado === "activo" && !anuladas.has(e.id)).sort((a, b) => a.seq - b.seq);
  for (const e of vigentes) estado.set(claveCelda(e.diente, e.superficie), e);
  return estado;
}

/** Lista cronológica: la más reciente primero, marcando cuáles quedaron anuladas. */
export function listaCronologica(entradas: readonly EntradaOdonto[]): Array<EntradaOdonto & { anulada: boolean }> {
  const anuladas = idsAnuladas(entradas);
  return [...entradas].sort((a, b) => b.seq - a.seq).map((e) => ({ ...e, anulada: anuladas.has(e.id) }));
}

// ───────── Colores y textos ─────────

export const COLOR_ROJO = "#B3261E";
export const COLOR_AZUL = "#1B5FA8";

/** Convención: rojo para lo pendiente (plan) y azul para lo realizado; el resto usa el color de la condición. */
export function colorEntrada(tipo: TipoEntrada, colorCondicion: string): string {
  if (tipo === "plan") return COLOR_ROJO;
  if (tipo === "tratamiento_realizado") return COLOR_AZUL;
  return colorCondicion;
}

export function etiquetaSuperficie(diente: number, s: Superficie): string {
  switch (s) {
    case "V": return "vestibular";
    case "M": return "mesial";
    case "D": return "distal";
    case "L": return esSuperior(diente) ? "palatina" : "lingual";
    case "O": return esAnterior(diente) ? "incisal" : "oclusal";
  }
}

/** Letra corta que se muestra al usuario: L es P (palatina) arriba, y O es I (incisal) en anteriores. */
export function letraSuperficie(diente: number, s: Superficie): string {
  if (s === "L") return esSuperior(diente) ? "P" : "L";
  if (s === "O") return esAnterior(diente) ? "I" : "O";
  return s;
}

/** Texto para lectores de pantalla: «Diente 16, caries oclusal». */
export function ariaDiente(diente: number, estado: ReadonlyMap<string, EntradaOdonto>, nombres: ReadonlyMap<string, string>): string {
  const partes: string[] = [];
  const completo = estado.get(claveCelda(diente, null));
  if (completo) partes.push(nombres.get(completo.condition_code) ?? completo.condition_code);
  for (const s of SUPERFICIES) {
    const e = estado.get(claveCelda(diente, s));
    if (e) partes.push(`${(nombres.get(e.condition_code) ?? e.condition_code).toLowerCase()} ${etiquetaSuperficie(diente, s)}`);
  }
  return `Diente ${diente}, ${partes.length ? partes.join(", ") : "sin registros"}`;
}

export function ariaSuperficie(diente: number, s: Superficie, e: EntradaOdonto | undefined, nombres: ReadonlyMap<string, string>): string {
  return `Diente ${diente}, superficie ${etiquetaSuperficie(diente, s)}, ${e ? (nombres.get(e.condition_code) ?? e.condition_code).toLowerCase() : "sin registros"}`;
}

/** Condiciones que se pueden elegir según la selección: por superficie o por diente completo; filtradas por búsqueda sin tildes. */
export function filtrarCondiciones(condiciones: readonly CondicionOdonto[], ambito: "superficie" | "diente", texto: string): CondicionOdonto[] {
  const q = normalizar(texto);
  return condiciones
    .filter((c) => c.ambito === ambito && (!q || normalizar(c.nombre).includes(q)))
    .sort((a, b) => a.orden - b.orden);
}

export function normalizar(t: string): string {
  return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}
