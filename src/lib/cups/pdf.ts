import type { FilaCups } from "./importar";

/**
 * Convierte el texto de la resolución en PDF a filas {código de 6 caracteres + descripción}.
 * Recibe las líneas ya extraídas (ver pdf.server.ts) para poder probarse sin un PDF.
 * Une las líneas partidas (la descripción que sigue en la línea de abajo) y descarta encabezados y números de página.
 */

const LINEA_CODIGO = /^(\d{6})\s*[-–.:]?\s+(\S.*)$/;
const RUIDO = [
  /^p[aá]gina\s+\d+(\s+de\s+\d+)?$/i,
  /^\d{1,4}$/,
  /^-\s*\d+\s*-$/,
  /^(c[oó]digo|descripci[oó]n|c[oó]digo\s+descripci[oó]n)$/i,
  /^(resoluci[oó]n|rep[uú]blica de colombia|ministerio de salud)/i,
  /^hoja\s+\d+/i,
];

export function esLineaDeRuido(l: string): boolean {
  return RUIDO.some((r) => r.test(l.trim()));
}

export interface ResultadoPdf {
  filas: FilaCups[];
  /** Códigos repetidos (se conserva el primero). */
  repetidos: number;
}

export function parsearLineasPdf(lineas: readonly string[]): ResultadoPdf {
  const filas: FilaCups[] = [];
  const vistos = new Set<string>();
  let repetidos = 0;
  let actual: { codigo: string; descripcion: string; omitir: boolean } | null = null;
  const cerrar = () => {
    if (actual && !actual.omitir) {
      filas.push({ codigo: actual.codigo, descripcion: actual.descripcion.replace(/\s+/g, " ").trim().slice(0, 1000), capitulo: null, grupo: null, subgrupo: null, categoria: null, es_odontologico: false, notas: null });
    }
    actual = null;
  };
  for (const cruda of lineas) {
    const l = cruda.replace(/\s+/g, " ").trim();
    if (!l) continue;
    const m = LINEA_CODIGO.exec(l);
    if (m) {
      cerrar();
      if (vistos.has(m[1])) {
        repetidos++;
        actual = { codigo: m[1], descripcion: "", omitir: true };
      } else {
        vistos.add(m[1]);
        actual = { codigo: m[1], descripcion: m[2], omitir: false };
      }
      continue;
    }
    if (esLineaDeRuido(l)) {
      cerrar();
      continue;
    }
    // Línea partida: continúa la descripción anterior.
    if (actual && !actual.omitir) actual.descripcion += ` ${l}`;
  }
  cerrar();
  return { filas, repetidos };
}

/** Agrupa fragmentos de texto de una página (con su posición) en líneas, de arriba abajo y de izquierda a derecha. */
export function fragmentosALineas(fragmentos: ReadonlyArray<{ texto: string; x: number; y: number }>, tolerancia = 3): string[] {
  const orden = [...fragmentos].filter((f) => f.texto.trim() !== "").sort((a, b) => b.y - a.y || a.x - b.x);
  const grupos: Array<{ y: number; items: Array<{ texto: string; x: number }> }> = [];
  for (const f of orden) {
    const g = grupos.find((x) => Math.abs(x.y - f.y) <= tolerancia);
    if (g) g.items.push({ texto: f.texto, x: f.x });
    else grupos.push({ y: f.y, items: [{ texto: f.texto, x: f.x }] });
  }
  return grupos.sort((a, b) => b.y - a.y).map((g) => g.items.sort((a, b) => a.x - b.x).map((i) => i.texto.trim()).join(" "));
}
