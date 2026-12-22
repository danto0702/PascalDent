import { describe, expect, it } from "vitest";
import { calcularAccesoPresupuestos, ESTADOS_PLAN, transicionPosible } from "./estados";

describe("transicionPosible", () => {
  it("sigue el flujo borrador → presentado → aceptado → en curso → terminado", () => {
    expect(transicionPosible("borrador", "presentado")).toBe(true);
    expect(transicionPosible("presentado", "aceptado")).toBe(true);
    expect(transicionPosible("aceptado", "en_curso")).toBe(true);
    expect(transicionPosible("en_curso", "terminado")).toBe(true);
  });
  it("terminado y anulado son finales", () => {
    for (const a of ESTADOS_PLAN) {
      expect(transicionPosible("terminado", a)).toBe(false);
      expect(transicionPosible("anulado", a)).toBe(false);
    }
  });
  it("un aceptado no vuelve a borrador ni a presentado", () => {
    expect(transicionPosible("aceptado", "borrador")).toBe(false);
    expect(transicionPosible("aceptado", "presentado")).toBe(false);
  });
});

describe("calcularAccesoPresupuestos", () => {
  const on = { presupuestos: true, convenios: true };
  it("recepción crea pero no edita el catálogo", () => {
    const a = calcularAccesoPresupuestos("recepcion", on);
    expect(a).toMatchObject({ puedeLeer: true, puedeCrear: true, puedeEjecutar: false, puedeCatalogo: false });
  });
  it("caja solo lee", () => {
    expect(calcularAccesoPresupuestos("caja", on)).toMatchObject({ puedeLeer: true, puedeCrear: false, puedeEjecutar: false, puedeCatalogo: false });
  });
  it("el asistente no entra y owner/admin editan el catálogo", () => {
    expect(calcularAccesoPresupuestos("asistente", on).puedeLeer).toBe(false);
    expect(calcularAccesoPresupuestos("admin", on)).toMatchObject({ puedeLeer: true, puedeCrear: true, puedeEjecutar: true, puedeCatalogo: true });
  });
  it("con la función apagada nadie entra", () => {
    expect(calcularAccesoPresupuestos("owner", { presupuestos: false, convenios: true }).puedeLeer).toBe(false);
  });
});
