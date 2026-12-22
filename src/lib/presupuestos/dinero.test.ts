import { describe, expect, it } from "vitest";
import { calcularItem, formatoCop, parsearPesos, parsearPorcentajeCentesimas, precioConConvenio, totalesDe } from "./dinero";

describe("formatoCop", () => {
  it("usa puntos de miles y sin decimales", () => {
    expect(formatoCop(1234567)).toBe("$ 1.234.567");
    expect(formatoCop(0)).toBe("$ 0");
    expect(formatoCop(80000)).toBe("$ 80.000");
  });
});

describe("parsearPesos", () => {
  it("acepta enteros con y sin separador de miles", () => {
    expect(parsearPesos("80000")).toBe(80000);
    expect(parsearPesos("80.000")).toBe(80000);
    expect(parsearPesos("$ 1.250.000")).toBe(1250000);
    expect(parsearPesos("80,000")).toBe(80000);
    expect(parsearPesos(0)).toBe(0);
  });
  it("rechaza decimales, negativos, texto y vacíos", () => {
    for (const x of ["80.5", "80000,50", "-5", "abc", "", "  ", "1.2.3", "12.34", null, undefined, 1.5, -1]) expect(parsearPesos(x as never)).toBeNull();
  });
  it("rechaza montos fuera de rango", () => {
    expect(parsearPesos("100000000001")).toBeNull();
    expect(parsearPesos("100000000000")).toBe(100000000000);
  });
});

describe("parsearPorcentajeCentesimas", () => {
  it("lee hasta dos decimales", () => {
    expect(parsearPorcentajeCentesimas("33,33")).toBe(3333);
    expect(parsearPorcentajeCentesimas("10")).toBe(1000);
    expect(parsearPorcentajeCentesimas("12.5 %")).toBe(1250);
    expect(parsearPorcentajeCentesimas("100")).toBe(10000);
  });
  it("rechaza más de 100, tres decimales y basura", () => {
    for (const x of ["100.01", "101", "1.234", "-1", "abc", ""]) expect(parsearPorcentajeCentesimas(x)).toBeNull();
  });
});

describe("calcularItem: mismos casos que la prueba SQL", () => {
  it("33,33 % de 100.003 → descuento 33.331, total 66.672", () => {
    expect(calcularItem({ precioUnitario: 100003, cantidad: 1, descTipo: "porcentaje", descValor: 3333 })).toEqual({ bruto: 100003, descuento: 33331, total: 66672 });
  });
  it("la mitad exacta sube: 50 % de 10.005 → 5.003", () => {
    expect(calcularItem({ precioUnitario: 10005, cantidad: 1, descTipo: "porcentaje", descValor: 5000 })).toEqual({ bruto: 10005, descuento: 5003, total: 5002 });
  });
  it("descuento por valor y sin descuento", () => {
    expect(calcularItem({ precioUnitario: 80000, cantidad: 3, descTipo: "valor", descValor: 10000 })).toEqual({ bruto: 240000, descuento: 10000, total: 230000 });
    expect(calcularItem({ precioUnitario: 80000, cantidad: 2, descTipo: null, descValor: null })).toEqual({ bruto: 160000, descuento: 0, total: 160000 });
  });
  it("sin errores de punto flotante en montos grandes (valor calculado también con numeric en Postgres)", () => {
    expect(calcularItem({ precioUnitario: 99999999999, cantidad: 999, descTipo: "porcentaje", descValor: 3333 })).toEqual({ bruto: 99899999999001, descuento: 33296669999667, total: 99899999999001 - 33296669999667 });
  });
  it("rechaza cantidad fuera de rango y descuentos que exceden", () => {
    expect(calcularItem({ precioUnitario: 1000, cantidad: 0, descTipo: null, descValor: null })).toHaveProperty("error");
    expect(calcularItem({ precioUnitario: 1000, cantidad: 1000, descTipo: null, descValor: null })).toHaveProperty("error");
    expect(calcularItem({ precioUnitario: 10005, cantidad: 1, descTipo: "valor", descValor: 10006 })).toHaveProperty("error");
    expect(calcularItem({ precioUnitario: 10005, cantidad: 1, descTipo: "porcentaje", descValor: 10001 })).toHaveProperty("error");
    expect(calcularItem({ precioUnitario: 10005, cantidad: 1, descTipo: "valor", descValor: 5.5 })).toHaveProperty("error");
  });
});

describe("precioConConvenio", () => {
  it("redondea mitad hacia arriba: 100.003 con 10 % → 90.003", () => {
    expect(precioConConvenio(100003, 1000)).toBe(90003);
    expect(precioConConvenio(80000, 1000)).toBe(72000);
    expect(precioConConvenio(5, 5000)).toBe(3); // 2,5 → 3
    expect(precioConConvenio(1000, 0)).toBe(1000);
    expect(precioConConvenio(1000, 10000)).toBe(0);
  });
});

describe("totalesDe", () => {
  it("suma sin los anulados y calcula el ahorro del convenio", () => {
    const t = totalesDe([
      { bruto: 100003, descuento: 0, total: 100003, precioLista: 100003, precioUnitario: 90003, cantidad: 1 },
      { bruto: 100000, descuento: 0, total: 100000, precioLista: 80000, precioUnitario: 50000, cantidad: 2 },
      { bruto: 5, descuento: 0, total: 5, anulado: true },
    ]);
    expect(t).toEqual({ subtotal: 200003, descuento: 0, total: 200003, ahorroConvenio: 70000 });
  });
});
