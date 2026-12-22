import { describe, expect, it } from "vitest";
import { mensajeDeBaseCobros } from "./errores";

describe("mensajes de error de cobros", () => {
  it("cada pista conocida tiene un mensaje claro en español", () => {
    const pistas = ["sin_caja_abierta", "caja_ya_abierta", "caja_cerrada", "diferencia_sin_nota", "efectivo_insuficiente", "llave_requerida", "monto_invalido", "medio_invalido", "sin_flexibles", "excede_saldo",
      "reparto_excede", "item_no_cobrable", "credito_usado", "ya_anulado", "motivo_requerido", "suma_no_cuadra", "cuotas_existentes", "rango_largo"];
    for (const hint of pistas) {
      const m = mensajeDeBaseCobros({ code: "23514", hint });
      expect(m.length).toBeGreaterThan(15);
      expect(m).not.toBe("No pudimos guardar. Intenta de nuevo.");
    }
  });
  it("anular un pago con saldo a favor usado dice por qué", () => {
    expect(mensajeDeBaseCobros({ hint: "credito_usado" })).toMatch(/saldo a favor ya se usó/);
  });
  it("sin caja abierta explica también el caso de una caja ya cerrada", () => {
    expect(mensajeDeBaseCobros({ hint: "sin_caja_abierta" })).toMatch(/caja actual/);
  });
  it("excede_saldo nombra el ítem sin exponer comillas técnicas", () => {
    const m = mensajeDeBaseCobros({ hint: "excede_saldo", message: "el valor supera el saldo del ítem «Resina compuesta» (debe 60000)" });
    expect(m).toContain("«Resina compuesta» debe $ 60.000");
  });
  it("por código cuando no hay pista", () => {
    expect(mensajeDeBaseCobros({ code: "42501" })).toMatch(/permiso/);
    expect(mensajeDeBaseCobros({ code: "22P02" })).toMatch(/centavos/);
    expect(mensajeDeBaseCobros({})).toBe("No pudimos guardar. Intenta de nuevo.");
  });
});
