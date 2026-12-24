import { describe, expect, it } from "vitest";
import { digitoVerificacion, leerNit, lineasMembrete, nitLegible, recorteUtil, validarLogo, validarMembrete, type Membrete } from "./membrete";

const VACIO: Membrete = { clinica: "Sonrisa Norte", razonSocial: null, nit: null, direccion: null, ciudad: null, telefono: null, correo: null, web: null, pie: null, logo: null };

describe("NIT", () => {
  it("calcula el dígito de verificación de NIT públicos conocidos", () => {
    expect(digitoVerificacion("800197268")).toBe(4); // DIAN
    expect(digitoVerificacion("899999068")).toBe(1); // Ecopetrol
    expect(digitoVerificacion("890903938")).toBe(8); // Bancolombia
    expect(nitLegible("800197268")).toBe("800.197.268-4");
  });
  it("acepta puntos y guion, y avisa si el dígito no corresponde", () => {
    expect(leerNit("800.197.268-4")).toEqual({ ok: true, nit: "800197268" });
    expect(leerNit("800197268")).toEqual({ ok: true, nit: "800197268" });
    expect(leerNit("")).toEqual({ ok: true, nit: null });
    expect(leerNit("800197268-5").ok).toBe(false);
    expect(leerNit("NIT 800").ok).toBe(false);
  });
});

describe("membrete", () => {
  it("solo muestra las líneas con datos y no repite el nombre", () => {
    expect(lineasMembrete(VACIO)).toEqual([]);
    expect(lineasMembrete({ ...VACIO, razonSocial: "sonrisa norte", nit: "800197268", direccion: "Calle 1", ciudad: "Cúcuta", telefono: "300", web: "x.co" })).toEqual(["NIT 800.197.268-4", "Calle 1, Cúcuta · Tel. 300", "x.co"]);
    expect(lineasMembrete({ ...VACIO, razonSocial: "SN SAS", ciudad: "Cúcuta" })).toEqual(["SN SAS", "Cúcuta"]);
  });
  it("valida y limpia lo escrito", () => {
    const r = validarMembrete({ nombre: "  Sonrisa   Norte ", nit: "800.197.268-4", web: "https://sonrisa.co/", correo: "" });
    expect(r.ok && r.datos).toMatchObject({ nombre: "Sonrisa Norte", nit: "800197268", web: "sonrisa.co", correo: "" });
    const m = validarMembrete({ nombre: "", nit: "abc", correo: "hola", web: "hola", pie: "x".repeat(241) });
    expect(!m.ok && Object.keys(m.errores).sort()).toEqual(["correo", "nit", "nombre", "pie", "web"]);
  });
});

describe("logotipo", () => {
  it("rechaza lo que no es PNG o no tiene medidas razonables", () => {
    const png = (w: number, h: number) => { const b = new Uint8Array(80); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, h); return b; };
    expect(validarLogo(png(400, 200)).ok).toBe(true);
    expect(validarLogo(png(9000, 200)).ok).toBe(false);
    expect(validarLogo(new TextEncoder().encode("<svg>".repeat(30))).ok).toBe(false);
  });
  it("recorta el margen vacío y detecta un logotipo blanco", () => {
    const px = new Uint8ClampedArray(5 * 4 * 4).fill(255);
    expect(recorteUtil(px, 5, 4)).toBeNull();
    px.set([0, 0, 0, 255], (1 * 5 + 2) * 4);
    px.set([0, 0, 0, 255], (2 * 5 + 3) * 4);
    expect(recorteUtil(px, 5, 4)).toEqual({ x: 2, y: 1, w: 2, h: 2 });
  });
});
