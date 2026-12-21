import "server-only";
import { fragmentosALineas, parsearLineasPdf, type ResultadoPdf } from "./pdf";

export const MAX_BYTES_PDF = 25 * 1024 * 1024;
const MAX_PAGINAS = 2000;

export class ErrorPdf extends Error {}

/** Lee el PDF de la resolución con pdfjs-dist (en el servidor) y lo convierte a {código, descripción}. */
export async function leerPdfCups(bytes: Uint8Array): Promise<ResultadoPdf> {
  if (bytes.byteLength > MAX_BYTES_PDF) throw new ErrorPdf("El PDF pesa más de 25 MB.");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const tarea = pdfjs.getDocument({ data: bytes, useSystemFonts: false, disableFontFace: true, verbosity: 0 });
  let doc;
  try {
    doc = await tarea.promise;
  } catch {
    throw new ErrorPdf("No pudimos abrir el PDF. Sube el archivo CSV con las columnas codigo y descripcion.");
  }
  if (doc.numPages > MAX_PAGINAS) {
    await tarea.destroy();
    throw new ErrorPdf("El PDF tiene demasiadas páginas. Sube el archivo CSV.");
  }
  const lineas: string[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const pagina = await doc.getPage(n);
      const contenido = await pagina.getTextContent();
      const frag = contenido.items.flatMap((it) => ("str" in it && Array.isArray(it.transform) ? [{ texto: it.str, x: it.transform[4] as number, y: it.transform[5] as number }] : []));
      lineas.push(...fragmentosALineas(frag));
    }
  } catch {
    throw new ErrorPdf("No pudimos leer el texto del PDF. Sube el archivo CSV con las columnas codigo y descripcion.");
  } finally {
    await tarea.destroy();
  }
  const r = parsearLineasPdf(lineas);
  if (r.filas.length === 0) {
    throw new ErrorPdf("No encontramos códigos de 6 caracteres con su descripción en el PDF (puede ser un escaneo sin texto). Sube el archivo CSV con las columnas codigo y descripcion.");
  }
  return r;
}
