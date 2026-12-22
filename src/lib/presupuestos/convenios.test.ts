import { describe, expect, it } from "vitest";
import { normalizarNit, validarConvenio, vigenciaConvenio } from "./convenios";

describe("normalizarNit", () => {
  it("acepta con y sin puntos y con dígito de verificación", () => {
    expect(normalizarNit("900.123.456-7")).toBe("900123456-7");
    expect(normalizarNit("900123456")).toBe("900123456");
  });
  it("rechaza letras y largos raros", () => {
    expect(normalizarNit("abc")).toBeNull();
    expect(normalizarNit("12345")).toBeNull();
    expect(normalizarNit("900123456-77")).toBeNull();
  });
});

describe("validarConvenio", () => {
  it("valida y convierte el descuento", () => {
    const r = validarConvenio({ nombre: " Empresa  SAS ", entidad: "", nit: "900.123.456-7", descuento: "12,5", vigencia_desde: "2026-01-01", vigencia_hasta: "2026-12-31" });
    expect(r).toEqual({ ok: true, datos: { nombre: "Empresa SAS", entidad: null, nit: "900123456-7", descuento_pct: 12.5, vigencia_desde: "2026-01-01", vigencia_hasta: "2026-12-31", activo: true } });
  });
  it("el descuento vacío vale cero y fuera de rango se rechaza", () => {
    const r = validarConvenio({ nombre: "Solo precios", descuento: "" });
    expect(r.ok && r.datos.descuento_pct === 0).toBe(true);
    expect(validarConvenio({ nombre: "X1", descuento: "101" }).ok).toBe(false);
  });
  it("rechaza nombre corto, NIT malo y vigencia al revés", () => {
    expect(validarConvenio({ nombre: "A" }).ok).toBe(false);
    expect(validarConvenio({ nombre: "Convenio", nit: "xx" }).ok).toBe(false);
    expect(validarConvenio({ nombre: "Convenio", vigencia_desde: "2026-02-01", vigencia_hasta: "2026-01-01" }).ok).toBe(false);
  });
});

describe("vigenciaConvenio", () => {
  const hoy = "2026-06-15";
  it("clasifica por fechas y estado", () => {
    expect(vigenciaConvenio({ activo: true, vigencia_desde: null, vigencia_hasta: null }, hoy)).toBe("vigente");
    expect(vigenciaConvenio({ activo: false, vigencia_desde: null, vigencia_hasta: null }, hoy)).toBe("inactivo");
    expect(vigenciaConvenio({ activo: true, vigencia_desde: "2026-07-01", vigencia_hasta: null }, hoy)).toBe("por_empezar");
    expect(vigenciaConvenio({ activo: true, vigencia_desde: null, vigencia_hasta: "2026-06-14" }, hoy)).toBe("vencido");
    expect(vigenciaConvenio({ activo: true, vigencia_desde: null, vigencia_hasta: "2026-06-15" }, hoy)).toBe("vigente");
  });
});
