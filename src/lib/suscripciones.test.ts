import { describe, expect, it } from "vitest";
import { avisoSuscripcion, desdeSugerido, errorSuscripcion, hastaPeriodo } from "./suscripciones";

describe("suscripciones", () => {
  it("periodo: igual que la base, con fin de mes y año nuevo", () => {
    expect(hastaPeriodo("2026-12-23", 1)).toBe("2027-01-22");
    expect(hastaPeriodo("2027-01-31", 1)).toBe("2027-02-27");
    expect(hastaPeriodo("2028-02-29", 12)).toBe("2029-02-27");
    expect(hastaPeriodo("2026-12-01", 1)).toBe("2026-12-31");
  });
  it("inicio sugerido", () => {
    expect(desdeSugerido("2026-12-31", "2026-12-10")).toBe("2027-01-01");
    expect(desdeSugerido(null, "2026-12-10")).toBe("2026-12-10");
  });
  it("avisa solo cuando hay algo que avisar", () => {
    const b = { vence: "2026-12-31", gracia_dias: 5 };
    expect(avisoSuscripcion(null)).toBeNull();
    expect(avisoSuscripcion({ ...b, estado: "al_dia", dias: 20 })).toBeNull();
    expect(avisoSuscripcion({ ...b, estado: "por_vencer", dias: 0 })?.titulo).toMatch(/vence hoy/);
    expect(avisoSuscripcion({ ...b, estado: "por_vencer", dias: 3 })?.titulo).toMatch(/en 3 días/);
    expect(avisoSuscripcion({ ...b, estado: "en_gracia", dias: -1 })?.titulo).toMatch(/5 de enero/);
    expect(avisoSuscripcion({ ...b, estado: "vencida", dias: -9 })?.tono).toBe("peligro");
  });
  it("traduce los errores de la base", () => {
    expect(errorSuscripcion({ hint: "sin_precio" })).toMatch(/Planes/);
    expect(errorSuscripcion({ code: "XX000" })).toMatch(/Inténtalo/);
  });
});
