import { describe, expect, it } from "vitest";
import { formatoCie10, normalizarCie10, validarEvolucion, type EvolucionEntrada } from "./evolucion";

const lleno = { cie10ConDatos: true, cupsConDatos: true };
const vacio = { cie10ConDatos: false, cupsConDatos: false };
const base: EvolucionEntrada = {
  formato: "soap", subjetivo: "Dolor al frío", objetivo: "Caries en 26",
  diagnosticos: [{ tipo: "principal", cie10_codigo: "k02.1" }, { tipo: "relacionado", cie10_codigo: "K040" }],
  procedimientos: [{ cups_codigo: "tst001", diente: 26, cantidad: 1 }],
};

describe("evolución", () => {
  it("acepta una evolución completa y normaliza códigos", () => {
    const r = validarEvolucion(base, lleno);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.datos.diagnosticos.map((d) => d.cie10_codigo)).toEqual(["K021", "K040"]);
      expect(r.datos.procedimientos[0]).toMatchObject({ cups_codigo: "TST001", diente: 26, cantidad: 1 });
      expect(r.datos.nota_libre).toBeNull();
    }
  });
  it("exige contenido según el formato", () => {
    expect(validarEvolucion({ ...base, subjetivo: " ", objetivo: "" }, lleno).ok).toBe(false);
    expect(validarEvolucion({ ...base, formato: "libre", nota_libre: "" }, lleno).ok).toBe(false);
    const r = validarEvolucion({ ...base, formato: "libre", nota_libre: "Control sin novedad", subjetivo: "ignorado" }, lleno);
    expect(r.ok && r.datos.subjetivo).toBe(null);
  });
  it("exige exactamente un diagnóstico principal y sin repetidos", () => {
    expect(validarEvolucion({ ...base, diagnosticos: [] }, lleno).ok).toBe(false);
    expect(validarEvolucion({ ...base, diagnosticos: [{ tipo: "relacionado", cie10_codigo: "K021" }] }, lleno).ok).toBe(false);
    expect(validarEvolucion({ ...base, diagnosticos: [{ tipo: "principal", cie10_codigo: "K021" }, { tipo: "principal", cie10_codigo: "K040" }] }, lleno).ok).toBe(false);
    expect(validarEvolucion({ ...base, diagnosticos: [{ tipo: "principal", cie10_codigo: "K021" }, { tipo: "relacionado", cie10_codigo: "K02.1" }] }, lleno).ok).toBe(false);
  });
  it("diagnóstico libre solo con el catálogo CIE-10 vacío", () => {
    const libre: EvolucionEntrada = { ...base, diagnosticos: [{ tipo: "principal", descripcion: "Caries profunda" }] };
    expect(validarEvolucion(libre, lleno).ok).toBe(false);
    expect(validarEvolucion(libre, vacio).ok).toBe(true);
    expect(validarEvolucion({ ...base, diagnosticos: [{ tipo: "principal" }] }, vacio).ok).toBe(false);
    expect(validarEvolucion({ ...base, diagnosticos: [{ tipo: "principal", cie10_codigo: "12" }] }, vacio).ok).toBe(false);
  });
  it("CUPS obligatorio por procedimiento cuando el catálogo tiene datos; libre si está vacío", () => {
    expect(validarEvolucion({ ...base, procedimientos: [{ descripcion: "Resina" }] }, lleno).ok).toBe(false);
    expect(validarEvolucion({ ...base, procedimientos: [{ descripcion: "Resina" }] }, vacio).ok).toBe(true);
    expect(validarEvolucion({ ...base, procedimientos: [{ cups_codigo: "ABC" }] }, lleno).ok).toBe(false);
    expect(validarEvolucion({ ...base, procedimientos: [{}] }, vacio).ok).toBe(false);
  });
  it("valida diente FDI y cantidad", () => {
    expect(validarEvolucion({ ...base, procedimientos: [{ cups_codigo: "TST001", diente: 19 }] }, lleno).ok).toBe(false);
    expect(validarEvolucion({ ...base, procedimientos: [{ cups_codigo: "TST001", cantidad: 0 }] }, lleno).ok).toBe(false);
    expect(validarEvolucion({ ...base, procedimientos: [{ cups_codigo: "TST001", diente: 55, cantidad: 2 }] }, lleno).ok).toBe(true);
    expect(validarEvolucion({ ...base, procedimientos: [] }, lleno).ok).toBe(true);
  });
  it("formatea el CIE-10", () => {
    expect(normalizarCie10(" k02.1 ")).toBe("K021");
    expect(formatoCie10("K021")).toBe("K02.1");
    expect(formatoCie10("K02")).toBe("K02");
    expect(formatoCie10(null)).toBe("");
  });
});
