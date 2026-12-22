import { describe, expect, it } from "vitest";
import { mensajeDeBaseCobros } from "./errores";

describe("errores de cuentas, comprobantes y verificación", () => {
  it("traduce las pistas de la base a mensajes claros", () => {
    for (const hint of ["cuenta_invalida", "cuenta_inactiva", "cuenta_medio", "sin_qr", "comprobante_invalido", "comprobante_repetido", "no_verificable", "qr_invalido"]) {
      const m = mensajeDeBaseCobros({ code: "23514", hint });
      expect(m, hint).not.toMatch(/Los datos no cumplen|No pudimos guardar/);
      expect(m.length).toBeGreaterThan(20);
    }
  });
});
