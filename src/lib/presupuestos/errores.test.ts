import { describe, expect, it } from "vitest";
import { mensajeDeBasePresupuesto } from "./errores";

describe("mensajeDeBasePresupuesto", () => {
  it("traduce las pistas de la base", () => {
    expect(mensajeDeBasePresupuesto({ hint: "plan_inmutable" })).toMatch(/versión nueva/);
    expect(mensajeDeBasePresupuesto({ hint: "cambio_concurrente" })).toMatch(/cambió/);
    expect(mensajeDeBasePresupuesto({ hint: "motivo_requerido" })).toMatch(/motivo/);
  });
  it("traduce los códigos generales y cae a un mensaje seguro", () => {
    expect(mensajeDeBasePresupuesto({ code: "42501" })).toMatch(/permiso/);
    expect(mensajeDeBasePresupuesto({ code: "23505" })).toMatch(/ya existe/i);
    expect(mensajeDeBasePresupuesto({ code: "XX000" })).toBe("No pudimos guardar. Intenta de nuevo.");
  });
});
