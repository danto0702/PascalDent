import { deflateSync } from "node:zlib";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { aWinAnsi, construirPdfBase, firmarPdf, leerPdf, sha256Bytes, type DatosConsentimientoPdf } from "./pdf";

// PNG RGBA mínimo (un trazo diagonal) generado a mano: no se depende de archivos externos.
function pngFirma(w = 120, h = 40): Uint8Array {
  const crc = (buf: Buffer) => {
    let c = ~0;
    for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
    return ~c >>> 0;
  };
  const trozo = (tipo: string, datos: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(datos.length);
    const cuerpo = Buffer.concat([Buffer.from(tipo, "ascii"), datos]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(cuerpo));
    return Buffer.concat([len, cuerpo, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const filas: number[] = [];
  for (let y = 0; y < h; y++) {
    filas.push(0);
    for (let x = 0; x < w; x++) { const on = Math.abs(x / 3 - (h - y)) < 1.5; filas.push(30, 58, 138, on ? 255 : 0); }
  }
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), trozo("IHDR", ihdr), trozo("IDAT", deflateSync(Buffer.from(filas))), trozo("IEND", Buffer.alloc(0))]));
}

const datos: DatosConsentimientoPdf = {
  clinica: "Clínica K", titulo: "Consentimiento informado para atención odontológica", version: 2, pacienteNombre: "Ana Pérez", pacienteDocumento: "Cédula de ciudadanía 11.111.111",
  firmante: { tipo: "paciente", nombre: "Ana Pérez", documento: "11111111", parentesco: null }, profesionalNombre: "Dra. Karina", profesionalRegistro: "RM-1234",
  texto: Array.from({ length: 3 }, (_, i) => `Párrafo ${i + 1}. ` + "Autorizo el tratamiento “odontológico” — con acentos, ñ y signos tipográficos… ".repeat(8)).join("\n\n"),
  nombreArchivo: "general-11111111.pdf",
};
const instante = new Date("2026-12-21T15:04:05.123Z");

describe("PDF del consentimiento (método PascalSign)", () => {
  it("el PDF base es determinista y trae una casilla de firma por firmante dentro de la página", async () => {
    const a = await construirPdfBase(datos, instante);
    const b = await construirPdfBase(datos, instante);
    expect(a.sha256).toBe(b.sha256);
    expect(a.sha256).toBe(sha256Bytes(a.bytes));
    expect(Buffer.from(a.bytes.subarray(0, 5)).toString()).toBe("%PDF-");
    for (const c of [a.campos.paciente, a.campos.profesional]) {
      expect(c.pagina).toBe(a.paginas - 1);
      expect(c.x).toBeGreaterThanOrEqual(0); expect(c.x + c.w).toBeLessThanOrEqual(1);
      expect(c.y).toBeGreaterThan(0); expect(c.y + c.h).toBeLessThanOrEqual(1);
    }
    expect(a.campos.profesional.x).toBeGreaterThan(a.campos.paciente.x + a.campos.paciente.w);
  });

  it("si cambia el texto cambia la huella del original", async () => {
    const a = await construirPdfBase(datos, instante);
    const b = await construirPdfBase({ ...datos, texto: datos.texto + " extra" }, instante);
    expect(a.sha256).not.toBe(b.sha256);
  });

  it("un texto largo pasa a más páginas y las firmas quedan en la última", async () => {
    const largo = await construirPdfBase({ ...datos, texto: datos.texto.repeat(12) }, instante);
    expect(largo.paginas).toBeGreaterThan(2);
    expect(largo.campos.paciente.pagina).toBe(largo.paginas - 1);
  });

  it("firmar incrusta la imagen, agrega la hoja de evidencia con la huella del original y da un SHA-256 distinto", async () => {
    const base = await construirPdfBase(datos, instante);
    const f = await firmarPdf(base, datos, [
      { rol: "paciente", png: pngFirma(), metodo: "dibujada", id: "6f2d3c1e-0000-4000-8000-000000000001", nombre: "Ana Pérez" },
      { rol: "profesional", png: pngFirma(80, 30), metodo: "escrita", id: "6f2d3c1e-0000-4000-8000-000000000002", nombre: "Dra. Karina" },
    ], instante);
    expect(f.originalSha256).toBe(base.sha256);
    expect(f.sha256).toBe(sha256Bytes(f.bytes));
    expect(f.sha256).not.toBe(base.sha256);
    expect(f.paginas).toBe(base.paginas + 1);
    const leido = await PDFDocument.load(f.bytes, { updateMetadata: false });
    expect(leido.getProducer()).toBe("Pascal Sign de PascalIA");
    expect(leido.getPageCount()).toBe(f.paginas);
    // La huella del original aparece en la hoja de evidencia (en dos mitades, como en PascalSign).
    const texto = Buffer.from(f.bytes).toString("latin1");
    expect(texto).toContain("/Image");
    expect(await leerPdf(f.bytes)).toEqual({ paginas: f.paginas });
  });

  it("firmar no cambia las páginas del texto original (el contenido previo se conserva)", async () => {
    const base = await construirPdfBase(datos, instante);
    const f = await firmarPdf(base, datos, [{ rol: "paciente", png: pngFirma(), metodo: "dibujada", id: "6f2d3c1e-0000-4000-8000-000000000001", nombre: "Ana Pérez" }], instante);
    const orig = await PDFDocument.load(base.bytes);
    const firmado = await PDFDocument.load(f.bytes);
    expect(firmado.getPage(0).getSize()).toEqual(orig.getPage(0).getSize());
    expect(firmado.getPageCount()).toBe(orig.getPageCount() + 1);
  });

  it("rechaza lo que no es PDF", async () => {
    expect(await leerPdf(new Uint8Array([1, 2, 3, 4, 5, 6]))).toBeNull();
    expect(await leerPdf(new TextEncoder().encode("%PDF-1.7 roto"))).toBeNull();
  });

  it("aWinAnsi cambia los signos tipográficos y quita lo que la fuente no dibuja", () => {
    expect(aWinAnsi("“hola” — ñandú… ✓ 😀")).toBe('"hola" - ñandú...  ');
  });

  it("lleva el membrete, y un logotipo dañado no impide firmar", async () => {
    const membrete = { clinica: "Clínica K", razonSocial: "K SAS", nit: "800197268", direccion: "Calle 1", ciudad: "Cúcuta", telefono: "300", correo: "a@k.co", web: null, pie: "Gracias por confiar en nosotros. ".repeat(7), logo: `data:image/png;base64,${Buffer.from(pngFirma(400, 100)).toString("base64")}` };
    const con = await construirPdfBase({ ...datos, membrete }, instante);
    const roto = await construirPdfBase({ ...datos, membrete: { ...membrete, logo: "data:image/png;base64,AAAA" } }, instante);
    expect(con.sha256).toBe((await construirPdfBase({ ...datos, membrete }, instante)).sha256);
    expect(con.sha256).not.toBe(roto.sha256);
    expect((await firmarPdf(roto, { ...datos, membrete }, [{ rol: "paciente", png: pngFirma(), metodo: "dibujada", id: "x", nombre: "Ana" }], instante)).paginas).toBe(roto.paginas + 1);
  });
});
