import { unzipSync, zipSync, strToU8, strFromU8 } from "fflate";

/** Lectura de .csv y .xlsx y escritura de .xlsx sin dependencias con vulnerabilidades (solo fflate para el zip). */

export const MAX_BYTES_ARCHIVO = 10 * 1024 * 1024;
export const MAX_FILAS = 20000;

// ───────── CSV ─────────

/** UTF-8 si es válido; si no, Windows-1252 (el CSV que guarda Excel en español). */
export function decodificarTexto(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function detectarSeparador(texto: string): string {
  const primera = texto.split(/\r?\n/, 1)[0] ?? "";
  let mejor = ",";
  let max = 0;
  for (const sep of [";", ",", "\t"]) {
    let enComillas = false;
    let n = 0;
    for (const ch of primera) {
      if (ch === '"') enComillas = !enComillas;
      else if (ch === sep && !enComillas) n++;
    }
    if (n > max) {
      max = n;
      mejor = sep;
    }
  }
  return mejor;
}

/** CSV con comillas, saltos de línea dentro de comillas y separador «,», «;» o tabulación. */
export function parsearCsv(texto: string): string[][] {
  const t = texto.replace(/^\uFEFF/, "");
  const sep = detectarSeparador(t);
  const filas: string[][] = [];
  let fila: string[] = [];
  let celda = "";
  let enComillas = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (enComillas) {
      if (ch === '"') {
        if (t[i + 1] === '"') {
          celda += '"';
          i++;
        } else enComillas = false;
      } else celda += ch;
    } else if (ch === '"') enComillas = true;
    else if (ch === sep) {
      fila.push(celda);
      celda = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      fila.push(celda);
      filas.push(fila);
      fila = [];
      celda = "";
    } else celda += ch;
  }
  if (celda !== "" || fila.length > 0) {
    fila.push(celda);
    filas.push(fila);
  }
  return filas;
}

/** CSV para Excel en español: separador «;» y BOM para que respete las tildes. */
export function crearCsv(filas: ReadonlyArray<ReadonlyArray<string | number>>): string {
  const esc = (v: string | number) => {
    const s = String(v ?? "");
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "\uFEFF" + filas.map((f) => f.map(esc).join(";")).join("\r\n");
}

// ───────── XLSX: lectura ─────────

function decodificarXml(s: string): string {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function textosDe(xml: string): string {
  const sinFonetica = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let out = "";
  for (const m of sinFonetica.matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)) out += decodificarXml(m[1] ?? "");
  return out;
}

function columnaAIndice(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/[^A-Za-z]/g, "").toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function numeroPlano(v: string): string {
  if (/^-?\d+(\.\d+)?[eE][+-]?\d+$/.test(v)) {
    const n = Number(v);
    if (Number.isFinite(n) && Math.abs(n) < 1e21) return n.toLocaleString("fullwide", { useGrouping: false, maximumFractionDigits: 10 });
  }
  return v;
}

/** Algunos generadores (entre ellos el del SISPRO) escriben las etiquetas con prefijo (<x:row>): se quita el del espacio de nombres principal. */
function sinPrefijoXml(xml: string): string {
  const prefijo = /xmlns:([A-Za-z_][\w.-]*)="http:\/\/schemas\.openxmlformats\.org\/spreadsheetml\/2006\/main"/.exec(xml.slice(0, 2000))?.[1];
  return prefijo ? xml.replace(new RegExp(`<(/?)${prefijo}:`, "g"), "<$1") : xml;
}

/**
 * Primera hoja de un .xlsx como matriz de texto (las celdas vacías son "").
 * Si se pasa `numericas`, se llenan las posiciones «fila:columna» (desde 0) de las celdas que el archivo guarda como número.
 */
export function leerXlsx(bytes: Uint8Array, numericas?: Set<string>): string[][] {
  let archivos: Record<string, Uint8Array>;
  try {
    archivos = unzipSync(bytes, {
      filter: (f) => f.originalSize < 80 * 1024 * 1024 && (f.name.startsWith("xl/") && f.name.endsWith(".xml") || f.name.endsWith(".rels")),
    });
  } catch {
    throw new Error("No se pudo abrir el archivo. Verifica que sea un .xlsx válido.");
  }
  const leer = (n: string) => (archivos[n] ? sinPrefijoXml(strFromU8(archivos[n])) : null);

  const compartidas: string[] = [];
  const sst = leer("xl/sharedStrings.xml");
  if (sst) for (const m of sst.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)) compartidas.push(textosDe(m[1] ?? ""));

  // La primera hoja según workbook.xml; si no se puede resolver, la primera worksheet por nombre.
  let rutaHoja: string | null = null;
  const libro = leer("xl/workbook.xml");
  const rels = leer("xl/_rels/workbook.xml.rels");
  if (libro && rels) {
    const rid = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(libro)?.[1];
    if (rid) {
      for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
        if (new RegExp(`\\bId="${rid}"`).test(m[1])) {
          const target = /\bTarget="([^"]+)"/.exec(m[1])?.[1];
          if (target) rutaHoja = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
        }
      }
    }
  }
  if (!rutaHoja || !archivos[rutaHoja]) {
    rutaHoja = Object.keys(archivos).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0] ?? null;
  }
  const hoja = rutaHoja ? leer(rutaHoja) : null;
  if (!hoja) throw new Error("El archivo no tiene ninguna hoja con datos.");

  const filas: string[][] = [];
  let siguiente = 0;
  for (const rm of hoja.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = /\br="(\d+)"/.exec(rm[1])?.[1];
    const idxFila = r ? Number(r) - 1 : siguiente;
    siguiente = idxFila + 1;
    if (idxFila >= MAX_FILAS + 1) break;
    const fila: string[] = [];
    let sigCol = 0;
    for (const cm of (rm[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /\br="([A-Za-z]+\d*)"/.exec(cm[1])?.[1];
      const col = ref ? columnaAIndice(ref) : sigCol;
      sigCol = col + 1;
      const tipo = /\bt="([^"]+)"/.exec(cm[1])?.[1] ?? "n";
      const cuerpo = cm[2] ?? "";
      let valor = "";
      if (tipo === "inlineStr") valor = textosDe(/<is\b[^>]*>([\s\S]*?)<\/is>/.exec(cuerpo)?.[1] ?? "");
      else {
        const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1];
        if (v !== undefined) {
          const t = decodificarXml(v);
          valor = tipo === "s" ? (compartidas[Number(t)] ?? "") : tipo === "n" ? numeroPlano(t) : t;
          if (tipo === "n") numericas?.add(`${idxFila}:${col}`);
        }
      }
      while (fila.length < col) fila.push("");
      fila[col] = valor;
    }
    while (filas.length < idxFila) filas.push([]);
    filas[idxFila] = fila;
  }
  return filas;
}

// ───────── XLSX: escritura ─────────

export interface HojaXlsx {
  nombre: string;
  filas: ReadonlyArray<ReadonlyArray<string | number>>;
  /** Ancho por columna en caracteres. */
  anchos?: readonly number[];
}

function escXml(s: string): string {
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function letraColumna(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function xmlHoja(h: HojaXlsx): string {
  const cols = h.anchos?.length ? `<cols>${h.anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  const filas = h.filas
    .map((fila, r) => {
      const celdas = fila
        .map((v, c) => {
          const ref = `${letraColumna(c)}${r + 1}`;
          const estilo = r === 0 ? ' s="1"' : "";
          if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}"${estilo}><v>${v}</v></c>`;
          const s = String(v ?? "");
          return s === "" ? `<c r="${ref}"${estilo}/>` : `<c r="${ref}" t="inlineStr"${estilo}><is><t xml:space="preserve">${escXml(s)}</t></is></c>`;
        })
        .join("");
      return `<row r="${r + 1}">${celdas}</row>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${filas}</sheetData></worksheet>`;
}

const ESTILOS =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF023867"/><bgColor indexed="64"/></patternFill></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"/></cellXfs>' +
  "</styleSheet>";

/** Libro .xlsx con una o más hojas; la primera fila de cada hoja lleva el estilo de encabezado. */
export function crearXlsx(hojas: readonly HojaXlsx[]): Uint8Array {
  const nombres = hojas.map((h, i) => escXml(h.nombre.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || `Hoja${i + 1}`));
  const archivos: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") +
        "</Types>",
    ),
    "_rels/.rels": strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ),
    "xl/workbook.xml": strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        nombres.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("") +
        "</sheets></workbook>",
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
        `<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    "xl/styles.xml": strToU8(ESTILOS),
  };
  hojas.forEach((h, i) => (archivos[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(xmlHoja(h))));
  return zipSync(archivos, { level: 6 });
}

/** Lee un archivo del navegador (.xlsx o .csv) como matriz de texto. */
export async function leerArchivo(archivo: File): Promise<string[][]> {
  if (archivo.size > MAX_BYTES_ARCHIVO) throw new Error("El archivo pesa más de 10 MB. Divídelo en partes más pequeñas.");
  const nombre = archivo.name.toLowerCase();
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  let filas: string[][];
  if (nombre.endsWith(".xlsx")) filas = leerXlsx(bytes);
  else if (nombre.endsWith(".csv") || nombre.endsWith(".txt")) filas = parsearCsv(decodificarTexto(bytes));
  else if (nombre.endsWith(".xls")) throw new Error("Los archivos .xls antiguos no se pueden leer. Ábrelo en Excel y guárdalo como .xlsx o .csv.");
  else throw new Error("Formato no admitido. Sube un archivo .xlsx o .csv.");
  if (filas.length > MAX_FILAS + 1) throw new Error(`El archivo tiene más de ${MAX_FILAS.toLocaleString("es-CO")} filas. Divídelo en partes.`);
  return filas;
}
