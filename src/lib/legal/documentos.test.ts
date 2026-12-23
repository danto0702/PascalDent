import { describe, expect, it } from "vitest";
import { isPublicPath } from "@/lib/routes";
import { DOCUMENTOS } from "./documentos";
import { EMPRESA } from "./empresa";

/** Dígito de verificación de la DIAN. */
function dv(nit: string): number {
  const pesos = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];
  const r = [...nit].reverse().reduce((s, d, i) => s + Number(d) * pesos[i], 0) % 11;
  return r > 1 ? 11 - r : r;
}

describe("documentos legales", () => {
  it("el NIT publicado tiene su dígito de verificación correcto", () => {
    const [numero, digito] = EMPRESA.nit.replace(/\./g, "").split("-");
    expect(dv(numero)).toBe(Number(digito));
  });
  it("cada documento se abre sin sesión y tiene contenido", () => {
    expect(new Set(DOCUMENTOS.map((d) => d.slug)).size).toBe(DOCUMENTOS.length);
    for (const d of DOCUMENTOS) {
      expect(isPublicPath(`/legal/${d.slug}`)).toBe(true);
      for (const s of d.secciones) {
        expect(Boolean(s.parrafos?.length || s.lista?.length || s.tabla)).toBe(true);
        s.tabla?.filas.forEach((f) => expect(f).toHaveLength(s.tabla!.columnas.length));
      }
    }
  });
  it("las rutas parecidas siguen privadas", () => {
    expect(isPublicPath("/legalizar")).toBe(false);
    expect(isPublicPath("/api/salud/x")).toBe(false);
    expect(isPublicPath("/pacientes")).toBe(false);
  });
});
