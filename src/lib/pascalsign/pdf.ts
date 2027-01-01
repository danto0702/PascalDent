import { lineasMembrete, type Membrete } from "@/lib/membrete/membrete";
import { createHash } from "node:crypto";
import { PDFDocument, setWordSpacing, StandardFonts, rgb, type PDFFont } from "pdf-lib";

/**
 * Consentimiento como PDF firmado con PascalSign. Replica el método de Pascal Sign (pascalia.lat/PascalSign): se parte de un
 * PDF original, la firma (PNG recortado) se incrusta en su casilla con una línea «Firmado electrónicamente por…» y se agrega la
 * misma «Hoja de evidencia de firma electrónica» (huella SHA-256 del original, firmantes, método e identificador de cada firma).
 * El SHA-256 del PDF ya firmado es el que se guarda en patient_consents.pdf_sha256.
 * Solo servidor (usa node:crypto).
 */

export const PRODUCTOR_PDF = "Pascal Sign de PascalIA";

/** Casilla de firma, en fracciones de la página con origen arriba-izquierda (el mismo formato que las «casillas» de PascalSign). */
export interface CampoFirma {
  pagina: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type RolFirma = "paciente" | "profesional";
export type MetodoFirma = "dibujada" | "escrita";

export interface DatosConsentimientoPdf {
  clinica: string;
  /** Logotipo y datos de la clínica para el encabezado. Sin él, solo va el nombre. */
  membrete?: Membrete;
  titulo: string;
  version: number;
  pacienteNombre: string;
  pacienteDocumento: string;
  firmante: { tipo: "paciente" | "representante"; nombre: string; documento: string; parentesco: string | null };
  /** Solo si firma un paciente menor de edad: por qué. */
  motivoMenor?: string | null;
  profesionalNombre: string | null;
  profesionalRegistro: string | null;
  texto: string;
  /** Nombre del archivo que aparece en la hoja de evidencia. */
  nombreArchivo: string;
  /** Qué documento es (pie de página). Por defecto «Consentimiento informado»; los presupuestos usan «Aceptación de presupuesto». */
  tipoDocumento?: string;
  /** Rótulo bajo la casilla del profesional. Por defecto «Profesional que atendió». */
  rotuloProfesional?: string;
}

export interface FirmaParaPdf {
  rol: RolFirma;
  png: Uint8Array;
  /** «predefinida» = guardada antes en Configuración; solo para la clínica en los presupuestos. */
  metodo: MetodoFirma | "predefinida";
  /** Identificador único de la firma (uuid); aparece en la hoja de evidencia. */
  id: string;
  nombre: string;
}

export interface PdfBase {
  bytes: Uint8Array;
  sha256: string;
  /** Casillas: paciente siempre; profesional si se firma en la misma pantalla (la casilla del profesional existe siempre). */
  campos: Record<RolFirma, CampoFirma>;
  paginas: number;
}

export interface PdfFirmado {
  bytes: Uint8Array;
  sha256: string;
  originalSha256: string;
  paginas: number;
}

const W = 612;
const H = 792;
const MARGEN = 56;
const ANCHO_TEXTO = W - MARGEN * 2;
const CASILLA_W = 236;
const CASILLA_H = 84;
const BLOQUE_FIRMAS_H = CASILLA_H + 64;

export function sha256Bytes(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Las fuentes estándar del PDF solo dibujan WinAnsi: se cambian los signos tipográficos y se quita lo que no cabe. */
export function aWinAnsi(t: string | null | undefined): string {
  const mapa: Record<string, string> = { "—": "-", "–": "-", "“": '"', "”": '"', "‘": "'", "’": "'", "…": "...", "•": "-", "\t": " " };
  return String(t ?? "").replace(/[^\n]/gu, (ch) => {
    if (mapa[ch]) return mapa[ch];
    const c = ch.charCodeAt(0);
    return (c >= 32 && c <= 126) || (c >= 160 && c <= 255) ? ch : "";
  });
}

function envolver(texto: string, font: PDFFont, size: number, ancho: number): string[] {
  return lineas(texto, font, size, ancho).map((l) => l.t);
}

/** Parte el texto en líneas. `extra` = lo que se agrega a cada espacio para justificar; 0 en la última línea de cada párrafo. */
function lineas(texto: string, font: PDFFont, size: number, ancho: number): Array<{ t: string; extra: number }> {
  const salida: Array<{ t: string; extra: number }> = [];
  const llena = (t: string) => {
    const huecos = t.split(" ").length - 1;
    const extra = huecos ? (ancho - font.widthOfTextAtSize(t, size)) / huecos : 0;
    salida.push({ t, extra: extra > 0 && extra < size * 1.2 ? extra : 0 });
  };
  for (const parrafo of aWinAnsi(texto).split("\n")) {
    if (!parrafo.trim()) { salida.push({ t: "", extra: 0 }); continue; }
    let linea = "";
    for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
      const prueba = linea ? `${linea} ${palabra}` : palabra;
      if (linea && font.widthOfTextAtSize(prueba, size) > ancho) { llena(linea); linea = palabra; } else linea = prueba;
    }
    if (linea) salida.push({ t: linea, extra: 0 });
  }
  return salida;
}

const TINTA = rgb(0.12, 0.12, 0.12);
const SUAVE = rgb(0.36, 0.36, 0.36);
const LINEA = rgb(0.85, 0.85, 0.85);

/** PDF original del consentimiento (sin firmas), con su casilla de firma. Es el documento que se envía a firmar a distancia. */
export async function construirPdfBase(d: DatosConsentimientoPdf, instante: Date): Promise<PdfBase> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const helv = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([W, H]);
  let y = MARGEN; // origen arriba
  const py = (arriba: number) => H - arriba;
  const nuevaPagina = () => { page = pdf.addPage([W, H]); y = MARGEN; };
  const texto = (t: string, size: number, font: PDFFont, color = TINTA, x = MARGEN) => page.drawText(aWinAnsi(t), { x, y: py(y + size), size, font, color });

  // Membrete: logotipo a la izquierda y, al lado, el nombre y los datos. Si la imagen no se puede leer, el documento sale sin ella.
  const logo = d.membrete?.logo ? await pdf.embedPng(d.membrete.logo).catch(() => null) : null;
  let xTexto = MARGEN, altoLogo = 0;
  if (logo) {
    const k = Math.min(140 / logo.width, 54 / logo.height);
    altoLogo = logo.height * k;
    page.drawImage(logo, { x: MARGEN, y: py(y + altoLogo), width: logo.width * k, height: altoLogo });
    xTexto = MARGEN + logo.width * k + 14;
  }
  const anchoTexto = W - MARGEN - xTexto;
  const arribaMembrete = y;
  for (const l of envolver(d.clinica, bold, 13, anchoTexto)) { texto(l, 13, bold, TINTA, xTexto); y += 16; }
  for (const l of d.membrete ? lineasMembrete(d.membrete) : []) for (const r of envolver(l, helv, 8.5, anchoTexto)) { texto(r, 8.5, helv, SUAVE, xTexto); y += 11; }
  y = Math.max(y, arribaMembrete + altoLogo) + 14;
  for (const l of envolver(d.titulo, bold, 15, ANCHO_TEXTO)) { texto(l, 15, bold); y += 20; }
  page.drawLine({ start: { x: MARGEN, y: py(y) }, end: { x: W - MARGEN, y: py(y) }, thickness: 0.8, color: LINEA });
  y += 12;
  texto(`Paciente: ${d.pacienteNombre}`, 10, helv); y += 14;
  texto(`Documento: ${d.pacienteDocumento}`, 10, helv); y += 14;
  texto(`Versión ${d.version} del texto`, 9, helv, SUAVE); y += 22;

  const TAM = 10.5;
  const interlinea = TAM * 1.5;
  for (const l of lineas(d.texto, helv, TAM, ANCHO_TEXTO)) {
    if (y + interlinea > H - MARGEN - 24) nuevaPagina();
    if (l.t) {
      page.pushOperators(setWordSpacing(l.extra));
      texto(l.t, TAM, helv);
      page.pushOperators(setWordSpacing(0));
    }
    y += interlinea;
  }

  // Las firmas van juntas y nunca en una página sin texto: si no caben, el bloque pasa entero a la página nueva.
  if (y + 16 + BLOQUE_FIRMAS_H > H - MARGEN - 24) nuevaPagina();
  y += 18;
  const pagina = pdf.getPageCount() - 1;
  const arriba = y;
  const casilla = (x0: number): CampoFirma => ({ pagina, x: x0 / W, y: arriba / H, w: CASILLA_W / W, h: CASILLA_H / H });
  const xPac = MARGEN, xProf = MARGEN + CASILLA_W + 24;
  const campos = { paciente: casilla(xPac), profesional: casilla(xProf) };
  const rotulo = (x0: number, t1: string, t2: string) => {
    page.drawLine({ start: { x: x0, y: py(arriba + CASILLA_H) }, end: { x: x0 + CASILLA_W, y: py(arriba + CASILLA_H) }, thickness: 0.9, color: TINTA });
    const base = arriba + CASILLA_H + 4;
    for (const [i, t] of envolver(t1, bold, 9.5, CASILLA_W).entries()) page.drawText(t, { x: x0, y: py(base + 9.5 + i * 12), size: 9.5, font: bold, color: TINTA });
    const n1 = envolver(t1, bold, 9.5, CASILLA_W).length;
    for (const [i, t] of envolver(t2, helv, 9, CASILLA_W).entries()) page.drawText(t, { x: x0, y: py(base + n1 * 12 + 9 + i * 11), size: 9, font: helv, color: SUAVE });
  };
  rotulo(xPac, d.firmante.nombre, `${d.firmante.tipo === "representante" ? `Representante del paciente (${d.firmante.parentesco ?? ""})` : "Paciente"} - Documento ${d.firmante.documento}`);
  rotulo(xProf, d.profesionalNombre ?? "Profesional", `${d.rotuloProfesional ?? "Profesional que atendió"}${d.profesionalRegistro ? ` - Registro ${d.profesionalRegistro}` : ""}`);

  // Pie en cada página
  const total = pdf.getPageCount();
  pdf.getPages().forEach((p, i) => p.drawText(aWinAnsi(`${d.clinica} - ${d.tipoDocumento ?? "Consentimiento informado"} - Página ${i + 1} de ${total}`), { x: MARGEN, y: 28, size: 8, font: helv, color: SUAVE }));

  if (d.membrete?.pie) {
    const pie = envolver(d.membrete.pie, helv, 8, ANCHO_TEXTO).slice(0, 2).join("\n");
    pdf.getPages().forEach((p) => p.drawText(pie, { x: MARGEN, y: 50, size: 8, lineHeight: 10, font: helv, color: SUAVE }));
  }

  pdf.setTitle(aWinAnsi(d.titulo));
  pdf.setCreator("PascalDent");
  pdf.setProducer(PRODUCTOR_PDF);
  pdf.setCreationDate(instante);
  pdf.setModificationDate(instante);
  const bytes = await pdf.save({ useObjectStreams: false });
  return { bytes, sha256: sha256Bytes(bytes), campos, paginas: total };
}

function fechaBogota(d: Date): string {
  return d.toLocaleString("es-CO", { dateStyle: "long", timeStyle: "medium", timeZone: "America/Bogota" });
}

/** Incrusta las firmas en sus casillas y agrega la hoja de evidencia. */
export async function firmarPdf(base: PdfBase, d: DatosConsentimientoPdf, firmas: FirmaParaPdf[], instante: Date): Promise<PdfFirmado> {
  const pdf = await PDFDocument.load(base.bytes, { updateMetadata: false });
  const helv = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);
  const paginasTexto = pdf.getPageCount();

  for (const f of firmas) {
    const c = base.campos[f.rol];
    const page = pdf.getPages()[c.pagina];
    const img = await pdf.embedPng(f.png);
    const x = c.x * W, y = c.y * H, w = c.w * W, h = c.h * H;
    const subH = Math.min(9, h * 0.22);
    const areaH = h - subH * 1.4;
    const k = Math.min(w / img.width, areaH / img.height);
    const iw = img.width * k, ih = img.height * k;
    page.drawImage(img, { x: x + (w - iw) / 2, y: H - (y + (areaH - ih) / 2 + ih), width: iw, height: ih });
    const sub = aWinAnsi(f.metodo === "predefinida" ? `Firma guardada de ${f.nombre}` : `Firmado electronicamente por ${f.nombre} - ${instante.toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Bogota" })}`);
    let s = Math.max(4, subH * 0.8);
    while (s > 3.5 && mono.widthOfTextAtSize(sub, s) > w) s -= 0.25;
    page.drawText(sub, { x, y: H - (y + h - subH * 0.25), size: s, font: mono, color: rgb(0.35, 0.35, 0.4) });
  }

  // Hoja de evidencia: mismo formato que la de Pascal Sign y PascalPDF (su verificador la reconoce).
  const page = pdf.addPage([W, H]);
  let y = 740;
  const t = (s: string, size: number, font: PDFFont, color = TINTA, x = MARGEN) => page.drawText(aWinAnsi(s), { x, y, size, font, color });
  const par = (s: string, size: number, font: PDFFont, color: ReturnType<typeof rgb>) => {
    for (const l of lineas(s, font, size, 500)) {
      page.pushOperators(setWordSpacing(l.extra));
      t(l.t, size, font, color);
      page.pushOperators(setWordSpacing(0));
      y -= size * 1.4;
    }
  };
  page.drawRectangle({ x: MARGEN, y: 762, width: 500, height: 4, color: rgb(1, 0.76, 0.03) });
  t("Hoja de evidencia de firma electrónica", 18, bold); y -= 22;
  par("Generada por Pascal Sign de PascalIA (pascalia.lat) dentro de PascalDent. Firma electrónica en los términos de la Ley 527 de 1999 y el Decreto 2364 de 2012. No es firma digital certificada.", 9, helv, SUAVE);
  y -= 10;
  const fila = (k: string, v: string) => { t(k, 9, bold); page.drawText(aWinAnsi(v), { x: 180, y, size: 9, font: helv, color: TINTA }); y -= 16; };
  fila("Documento", d.nombreArchivo);
  fila("Páginas del documento", String(paginasTexto));
  fila("Generada el", `${fechaBogota(instante)} (hora del servidor, Colombia)`);
  fila("Clínica", d.clinica);
  fila("Paciente", `${d.pacienteNombre} - ${d.pacienteDocumento}`);
  if (d.motivoMenor) par(`El paciente es menor de edad y firma él mismo. Motivo: ${d.motivoMenor}`, 9, helv, TINTA);
  y -= 4;
  t("Archivo(s) original(es) y su huella SHA-256", 11, bold); y -= 16;
  par(d.nombreArchivo, 9, helv, TINTA);
  t(base.sha256.slice(0, 32), 8, mono, SUAVE); y -= 11;
  t(base.sha256.slice(32), 8, mono, SUAVE); y -= 22;
  t("Firmas", 11, bold); y -= 16;
  const cols = [56, 216, 272, 340];
  ["Firmante", "Página", "Método", "Identificador de la firma"].forEach((hd, i) => page.drawText(hd, { x: cols[i], y, size: 8, font: bold, color: SUAVE }));
  y -= 6;
  page.drawLine({ start: { x: 56, y }, end: { x: 556, y }, thickness: 0.6, color: LINEA });
  y -= 13;
  for (const f of firmas) {
    const c = base.campos[f.rol];
    page.drawText(aWinAnsi(f.nombre.slice(0, 30)), { x: cols[0], y, size: 9, font: helv, color: TINTA });
    page.drawText(String(c.pagina + 1), { x: cols[1], y, size: 9, font: helv, color: TINTA });
    page.drawText(f.metodo, { x: cols[2], y, size: 9, font: helv, color: TINTA });
    page.drawText(f.id, { x: cols[3], y, size: 7.5, font: mono, color: TINTA });
    y -= 11;
    const extra = f.rol === "paciente"
      ? `${d.firmante.tipo === "representante" ? `Representante del paciente (${d.firmante.parentesco ?? ""})` : "Paciente"} - Documento ${d.firmante.documento}`
      : f.metodo === "predefinida" ? `${d.rotuloProfesional ?? "Por la clínica"} - Firma guardada antes en PascalDent por la clínica o el profesional`
      : `Profesional${d.profesionalRegistro ? ` - Registro ${d.profesionalRegistro}` : ""}`;
    page.drawText(aWinAnsi(extra).slice(0, 150), { x: cols[0], y, size: 7, font: helv, color: SUAVE });
    y -= 17;
  }
  y = Math.min(y, 150);
  page.drawLine({ start: { x: 56, y: y + 8 }, end: { x: 556, y: y + 8 }, thickness: 0.6, color: LINEA });
  y -= 8;
  par("Cómo comprobar: calcula la huella SHA-256 del documento original y compárala con la de esta hoja (en PascalPDF: Herramientas > Verificar un documento firmado). La huella del PDF ya firmado queda guardada en la historia clínica. Las fechas y horas provienen del servidor de PascalDent. Las imágenes de las firmas se guardan en el almacenamiento privado de la clínica.", 8, helv, SUAVE);

  pdf.setProducer(PRODUCTOR_PDF);
  pdf.setModificationDate(instante);
  const bytes = await pdf.save({ useObjectStreams: false });
  return { bytes, sha256: sha256Bytes(bytes), originalSha256: base.sha256, paginas: pdf.getPageCount() };
}

/** Lee cuántas páginas tiene un PDF y confirma que es un PDF legible (para validar el firmado que vuelve de PascalSign). */
export async function leerPdf(bytes: Uint8Array): Promise<{ paginas: number } | null> {
  try {
    const cabecera = Buffer.from(bytes.subarray(0, 5)).toString("latin1");
    if (cabecera !== "%PDF-") return null;
    const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    return { paginas: pdf.getPageCount() };
  } catch {
    return null;
  }
}
