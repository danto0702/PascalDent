import { describe, expect, it } from "vitest";
import { diferenciaCierre, repartoAutomatico, sumar, validarRepartoManual } from "./reparto";

const items = [
  { item_id: "a", descripcion: "Resina", saldo: 60000, plan_numero: 1 },
  { item_id: "b", descripcion: "Limpieza", saldo: 50000, plan_numero: 1 },
  { item_id: "c", descripcion: "Corona", saldo: 0, plan_numero: 2 },
];

describe("reparto automático", () => {
  it("un abono parcial cubre el primer ítem sin pasarse", () => {
    const r = repartoAutomatico(items, 40000);
    expect(r.asignaciones).toEqual([{ item_id: "a", descripcion: "Resina", monto: 40000, plan_numero: 1 }]);
    expect(r.aFavor).toBe(0);
  });
  it("sigue al siguiente ítem y el excedente queda a favor", () => {
    const r = repartoAutomatico(items, 130000);
    expect(r.asignaciones.map((a) => a.monto)).toEqual([60000, 50000]);
    expect(r.aFavor).toBe(20000);
  });
  it("todo asignado + saldo a favor = el abono (invariante)", () => {
    for (const total of [1, 59999, 60000, 110000, 110001, 999999]) {
      const r = repartoAutomatico(items, total);
      expect(sumar(r.asignaciones.map((a) => a.monto)) + r.aFavor).toBe(total);
      expect(r.asignaciones.every((a) => a.monto > 0)).toBe(true);
    }
  });
  it("sin deuda, todo es anticipo", () => {
    expect(repartoAutomatico([], 15000)).toEqual({ asignaciones: [], aFavor: 15000 });
  });
  it("ignora valores no positivos", () => {
    expect(repartoAutomatico(items, 0)).toEqual({ asignaciones: [], aFavor: 0 });
    expect(repartoAutomatico(items, -5)).toEqual({ asignaciones: [], aFavor: 0 });
  });
});

describe("reparto manual", () => {
  it("acepta un reparto dentro del saldo y del abono", () => {
    expect(validarRepartoManual(items, { a: 30000, b: 10000 }, 40000)).toBeNull();
  });
  it("rechaza pasarse del saldo del ítem, del abono o usar decimales", () => {
    expect(validarRepartoManual(items, { a: 60001 }, 100000)).toMatch(/Resina/);
    expect(validarRepartoManual(items, { a: 30000, b: 20000 }, 40000)).toMatch(/supera/);
    expect(validarRepartoManual(items, { a: 10.5 }, 40000)).toMatch(/entero/);
  });
});

describe("cierre de caja", () => {
  it("la diferencia es conteo menos esperado", () => {
    expect(diferenciaCierre(180000, 178000)).toBe(-2000);
    expect(diferenciaCierre(180000, 180000)).toBe(0);
    expect(diferenciaCierre(180000, 181000)).toBe(1000);
  });
});
