import { describe, expect, it } from "vitest";
import { limpiarBusqueda, repartirNombre } from "./buscar";

describe("limpiarBusqueda", () => {
  it.each([
    ["1.090.123.456", "1090123456"],
    ["300 123 4567", "3001234567"],
    ["+57 300 123 4567", "3001234567"],
    [" Ana María ", "Ana María"],
    ["ana 1090", "ana 1090"],
    ["5730", "5730"],
    ["AB-123", "AB-123"],
  ])("%s → %s", (a, b) => expect(limpiarBusqueda(a)).toBe(b));
});

describe("repartirNombre", () => {
  it.each([
    ["", "", ""],
    ["Ana", "Ana", ""],
    ["Ana Ruiz", "Ana", "Ruiz"],
    ["Ana Ruiz Soto", "Ana", "Ruiz Soto"],
    ["Ana María Ruiz Soto", "Ana María", "Ruiz Soto"],
  ])("%s", (t, nombres, apellidos) => expect(repartirNombre(t)).toEqual({ nombres, apellidos }));
});
