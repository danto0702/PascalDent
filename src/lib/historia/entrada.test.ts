import { describe, expect, it } from "vitest";
import { validarMotivo, validarNota, validarNuevaEntrada } from "./entrada";
import type { CondicionOdonto } from "./odontograma";

const cat: CondicionOdonto[] = [
  { code: "caries", nombre: "Caries", color: "#B3261E", simbolo: "relleno", ambito: "superficie", orden: 1 },
  { code: "ausente", nombre: "Ausente", color: "#475A6E", simbolo: "barras", ambito: "diente", orden: 2 },
];

describe("nueva entrada del odontograma", () => {
  it("acepta una caries por superficie y un ausente por diente", () => {
    expect(validarNuevaEntrada({ diente: 16, superficie: "O", condition_code: "caries", tipo: "hallazgo" }, cat, false).ok).toBe(true);
    expect(validarNuevaEntrada({ diente: 55, superficie: null, condition_code: "ausente", tipo: "diagnostico_inicial" }, cat, false).ok).toBe(true);
  });
  it("rechaza diente inexistente, condición desconocida y ámbito equivocado", () => {
    expect(validarNuevaEntrada({ diente: 19, superficie: null, condition_code: "ausente", tipo: "hallazgo" }, cat, false).ok).toBe(false);
    expect(validarNuevaEntrada({ diente: 16, superficie: "O", condition_code: "x", tipo: "hallazgo" }, cat, false).ok).toBe(false);
    expect(validarNuevaEntrada({ diente: 16, superficie: "O", condition_code: "ausente", tipo: "hallazgo" }, cat, false)).toMatchObject({ ok: false });
    expect(validarNuevaEntrada({ diente: 16, superficie: null, condition_code: "caries", tipo: "hallazgo" }, cat, false)).toMatchObject({ ok: false });
  });
  it("CUPS: obligatorio en «realizado» solo si el catálogo tiene datos; opcional en el plan; no aplica a hallazgos", () => {
    const base = { diente: 16, superficie: "O" as const, condition_code: "caries" };
    expect(validarNuevaEntrada({ ...base, tipo: "tratamiento_realizado" }, cat, false).ok).toBe(true);
    expect(validarNuevaEntrada({ ...base, tipo: "tratamiento_realizado" }, cat, true).ok).toBe(false);
    expect(validarNuevaEntrada({ ...base, tipo: "tratamiento_realizado", cups_codigo: "aaa001" }, cat, true)).toMatchObject({ ok: true, datos: { cups_codigo: "AAA001" } });
    expect(validarNuevaEntrada({ ...base, tipo: "plan" }, cat, true).ok).toBe(true);
    expect(validarNuevaEntrada({ ...base, tipo: "hallazgo", cups_codigo: "AAA001" }, cat, true).ok).toBe(false);
    expect(validarNuevaEntrada({ ...base, tipo: "plan", cups_codigo: "123" }, cat, true).ok).toBe(false);
  });
  it("motivo y notas con longitud mínima", () => {
    expect(validarMotivo("ok")).toBeTruthy();
    expect(validarMotivo("Diente equivocado")).toBeNull();
    expect(validarNota("   ")).toBeTruthy();
    expect(validarNota("Se aclara la fecha del tratamiento.")).toBeNull();
  });
});
