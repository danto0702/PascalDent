import { describe, expect, it } from "vitest";
import { calcularAccesoCobros } from "./acceso";

const TODO = { caja: true, presupuestos: true, cobros_flexibles: true, reportes: true };

describe("acceso a cobros", () => {
  it("cobran dueño, administrador, recepción y caja", () => {
    for (const rol of ["owner", "admin", "recepcion", "auxiliar", "caja"]) expect(calcularAccesoCobros(rol, TODO).puedeCobrar).toBe(true);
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

describe("acceso a cuentas, QR y verificación (F3-3a)", () => {
  const f = { caja: true, presupuestos: true, cobros_flexibles: false, reportes: false, pago_qr: true };
  it("cobran con cuentas quienes cobran y tienen pago_qr; sin la función no", () => {
    expect(calcularAccesoCobros("recepcion", f).puedeUsarCuentas).toBe(true);
    expect(calcularAccesoCobros("recepcion", { ...f, pago_qr: false }).puedeUsarCuentas).toBe(false);
    expect(calcularAccesoCobros("recepcion", { caja: true, presupuestos: true, cobros_flexibles: false, reportes: false }).puedeUsarCuentas).toBe(false);
    expect(calcularAccesoCobros("profesional", f).puedeUsarCuentas).toBe(false);
  });
  it("solo owner, admin y caja confirman que el dinero llegó; la recepción no", () => {
    for (const rol of ["owner", "admin", "caja"]) expect(calcularAccesoCobros(rol, f).puedeVerificar).toBe(true);
    for (const rol of ["recepcion", "auxiliar", "profesional", "asistente"]) expect(calcularAccesoCobros(rol, f).puedeVerificar).toBe(false);
    expect(calcularAccesoCobros("caja", { ...f, caja: false }).puedeVerificar).toBe(false);
  });
  it("solo owner y admin configuran cuentas, y con pago_qr", () => {
    expect(calcularAccesoCobros("owner", f).puedeConfigurarCuentas).toBe(true);
    expect(calcularAccesoCobros("admin", f).puedeConfigurarCuentas).toBe(true);
    expect(calcularAccesoCobros("caja", f).puedeConfigurarCuentas).toBe(false);
    expect(calcularAccesoCobros("recepcion", f).puedeConfigurarCuentas).toBe(false);
    expect(calcularAccesoCobros("owner", { ...f, pago_qr: false }).puedeConfigurarCuentas).toBe(false);
  });
});
