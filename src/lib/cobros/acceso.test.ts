import { describe, expect, it } from "vitest";
import { calcularAccesoCobros } from "./acceso";

const TODO = { caja: true, presupuestos: true, cobros_flexibles: true, reportes: true };

describe("acceso a cobros", () => {
  it("cobran dueño, administrador, recepción y caja", () => {
    for (const rol of ["owner", "admin", "recepcion", "caja"]) expect(calcularAccesoCobros(rol, TODO).puedeCobrar).toBe(true);
  });
  it("el profesional ve el estado de cuenta pero no cobra", () => {
    const a = calcularAccesoCobros("profesional", { ...TODO, caja: false });
    expect(a.puedeVer).toBe(true);
    expect(a.puedeCobrar).toBe(false);
    expect(a.flexibles).toBe(false);
  });
  it("el asistente no ve ni cobra", () => {
    const a = calcularAccesoCobros("asistente", TODO);
    expect(a.puedeVer).toBe(false);
    expect(a.puedeCobrar).toBe(false);
  });
  it("solo dueño y administrador anulan", () => {
    expect(calcularAccesoCobros("admin", TODO).puedeAnular).toBe(true);
    expect(calcularAccesoCobros("owner", TODO).puedeAnular).toBe(true);
    expect(calcularAccesoCobros("caja", TODO).puedeAnular).toBe(false);
    expect(calcularAccesoCobros("recepcion", TODO).puedeAnular).toBe(false);
  });
  it("sin la feature caja nadie cobra ni anula; sin cobros flexibles no hay opciones avanzadas", () => {
    expect(calcularAccesoCobros("owner", { ...TODO, caja: false }).puedeCobrar).toBe(false);
    expect(calcularAccesoCobros("owner", { ...TODO, caja: false }).puedeAnular).toBe(false);
    const a = calcularAccesoCobros("recepcion", { ...TODO, cobros_flexibles: false });
    expect(a.puedeCobrar).toBe(true);
    expect(a.flexibles).toBe(false);
  });
  it("reportes: dueño, administrador y caja con la feature", () => {
    expect(calcularAccesoCobros("caja", TODO).puedeReporte).toBe(true);
    expect(calcularAccesoCobros("recepcion", TODO).puedeReporte).toBe(false);
    expect(calcularAccesoCobros("admin", { ...TODO, reportes: false }).puedeReporte).toBe(false);
  });
});
