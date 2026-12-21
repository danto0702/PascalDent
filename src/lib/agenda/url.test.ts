import { describe, expect, it } from "vitest";
import { hrefAgenda } from "./url";

const base = { fecha: "2026-12-22", vista: "dia" as const, modo: "profesional" as const, col: null };
describe("enlaces de la agenda", () => {
  it("hoy y valores por defecto → /agenda", () => expect(hrefAgenda(base, {}, "2026-12-22")).toBe("/agenda"));
  it("otro día", () => expect(hrefAgenda(base, { fecha: "2026-12-23" }, "2026-12-22")).toBe("/agenda?fecha=2026-12-23"));
  it("semana y sillón", () => expect(hrefAgenda(base, { vista: "semana", modo: "sillon", col: "x" }, "2026-12-22")).toBe("/agenda?vista=semana&modo=sillon&col=x"));
});
