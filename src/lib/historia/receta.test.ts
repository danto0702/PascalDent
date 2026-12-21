import { describe, expect, it } from "vitest";
import { resumenItem, validarReceta } from "./receta";

describe("receta", () => {
  it("acepta una receta con ítems y limpia los espacios", () => {
    const r = validarReceta({ diagnostico: " K02.1 Caries ", items: [{ medicamento: " Ibuprofeno ", presentacion: "Tableta 400 mg", dosis: "1 tableta", frecuencia: "cada 8 horas", via: "Oral", duracion: "3 días", cantidad: "9", indicaciones: "Con comida" }] });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.datos.diagnostico).toBe("K02.1 Caries");
      expect(r.datos.items[0].medicamento).toBe("Ibuprofeno");
      expect(r.datos.evolution_id).toBeNull();
    }
  });
  it("exige al menos un medicamento con nombre; ignora las filas vacías", () => {
    expect(validarReceta({ items: [] }).ok).toBe(false);
    expect(validarReceta({ items: [{ medicamento: "" }, { medicamento: " " }] }).ok).toBe(false);
    expect(validarReceta({ items: [{ medicamento: "", dosis: "1 tableta" }] }).ok).toBe(false);
    const r = validarReceta({ items: [{ medicamento: "Amoxicilina" }, { medicamento: "" }] });
    expect(r.ok && r.datos.items.length).toBe(1);
  });
  it("valida la evolución ligada y los límites", () => {
    expect(validarReceta({ evolution_id: "no-es-uuid", items: [{ medicamento: "X" }] }).ok).toBe(false);
    expect(validarReceta({ evolution_id: "c8000000-0000-0000-0000-000000000001", items: [{ medicamento: "X" }] }).ok).toBe(true);
    expect(validarReceta({ items: [{ medicamento: "x".repeat(201) }] }).ok).toBe(false);
    expect(validarReceta({ items: [{ medicamento: "X", indicaciones: "y".repeat(1001) }] }).ok).toBe(false);
    expect(validarReceta({ indicaciones_generales: "z".repeat(2001), items: [{ medicamento: "X" }] }).ok).toBe(false);
    expect(validarReceta({ items: Array.from({ length: 21 }, () => ({ medicamento: "X" })) }).ok).toBe(false);
  });
  it("resume un ítem en una línea", () => {
    expect(resumenItem({ medicamento: "Ibuprofeno", presentacion: "Tableta 400 mg", dosis: "1 tableta", frecuencia: "cada 8 horas", via: "Oral", duracion: "3 días" })).toBe("Ibuprofeno · Tableta 400 mg · 1 tableta cada 8 horas · Oral · 3 días");
    expect(resumenItem({ medicamento: "Amoxicilina" })).toBe("Amoxicilina");
  });
});
