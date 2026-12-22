import { describe, expect, it } from "vitest";
import { estadoCronograma, generarCuotas, sumarPeriodo } from "./cuotas";

describe("cuotas", () => {
  it("la suma cuadra exacto y el residuo va a la última cuota", () => {
    const c = generarCuotas(100000, 3, "2026-12-30", "mensual");
    expect(Array.isArray(c)).toBe(true);
    if (Array.isArray(c)) {
      expect(c.map((x) => x.valor)).toEqual([33333, 33333, 33334]);
      expect(c.reduce((s, x) => s + x.valor, 0)).toBe(100000);
    }
  });
  it("la suma siempre es el saldo, para muchos saldos y cantidades", () => {
    for (const saldo of [61, 100, 99999, 1234567, 100000000]) {
      for (const n of [2, 3, 7, 12, 24, 60]) {
        if (saldo < n) continue;
        const c = generarCuotas(saldo, n, "2026-01-31", "quincenal");
        if (!Array.isArray(c)) throw new Error("debía generar");
        expect(c.reduce((s, x) => s + x.valor, 0)).toBe(saldo);
        expect(c.every((x) => Number.isInteger(x.valor) && x.valor >= 1)).toBe(true);
        expect(c[n - 1].valor - c[0].valor).toBeLessThan(n);
      }
    }
  });
  it("el mes se ajusta al último día y no se arrastra (31 ene, 28 feb, 31 mar)", () => {
    expect([0, 1, 2].map((i) => sumarPeriodo("2027-01-31", "mensual", i))).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
    expect(sumarPeriodo("2026-11-30", "mensual", 3)).toBe("2027-02-28");
  });
  it("semanal y quincenal suman días", () => {
    expect(sumarPeriodo("2026-12-22", "semanal", 2)).toBe("2027-01-05");
    expect(sumarPeriodo("2026-12-22", "quincenal", 1)).toBe("2027-01-06");
  });
  it("rechaza cantidades y saldos no válidos", () => {
    expect(generarCuotas(100000, 1, "2026-12-30", "mensual")).toHaveProperty("error");
    expect(generarCuotas(100000, 61, "2026-12-30", "mensual")).toHaveProperty("error");
    expect(generarCuotas(0, 3, "2026-12-30", "mensual")).toHaveProperty("error");
    expect(generarCuotas(2, 3, "2026-12-30", "mensual")).toHaveProperty("error");
    expect(generarCuotas(100000, 3, "", "mensual")).toHaveProperty("error");
  });
  it("estado del cronograma: al día, vencido o pagado", () => {
    expect(estadoCronograma([{ estado: "pagada" }, { estado: "pendiente" }])).toBe("al_dia");
    expect(estadoCronograma([{ estado: "pagada" }, { estado: "vencida" }])).toBe("vencido");
    expect(estadoCronograma([{ estado: "pagada" }, { estado: "pagada" }])).toBe("pagado");
  });
});
