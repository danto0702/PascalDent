import { describe, expect, it } from "vitest";
import { ErrorPdf, leerPdfCups } from "./pdf.server";

/** PDF mínimo de una página con líneas de texto (Helvetica). Datos ficticios. */
function pdfConLineas(lineas: string[]): Uint8Array {
  const esc = (s: string) => s.replace(/[\\()]/g, "\\$&");
  const flujo = `BT /F1 11 Tf 40 780 Td 14 TL ${lineas.map((l) => `(${esc(l)}) Tj T*`).join(" ")} ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${flujo.length} >>\nstream\n${flujo}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offs: number[] = [];
  objs.forEach((o, i) => {
    offs.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(out);
}

describe("lectura del PDF con pdfjs", () => {
  it("convierte un PDF con texto a código + descripción", async () => {
    const r = await leerPdfCups(pdfConLineas(["Codigo Descripcion", "111111 Procedimiento de prueba uno", "222222 Procedimiento de prueba dos", "Pagina 1 de 1"]));
    expect(r.filas.map((f) => [f.codigo, f.descripcion])).toEqual([["111111", "Procedimiento de prueba uno"], ["222222", "Procedimiento de prueba dos"]]);
  });
  it("da un error claro y pide el CSV si el PDF no tiene códigos o no es un PDF", async () => {
    await expect(leerPdfCups(pdfConLineas(["Solo texto sin codigos"]))).rejects.toThrow(/CSV/);
    await expect(leerPdfCups(new TextEncoder().encode("no soy un pdf"))).rejects.toBeInstanceOf(ErrorPdf);
  });
});
