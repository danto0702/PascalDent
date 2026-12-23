import { describe, expect, it } from "vitest";
import { ADMIN_MODULES, homePathFor } from "./modules";

describe("homePathFor", () => {
  it("super administrador sin clínica va a la consola", () => {
    expect(homePathFor({ clinic_id: null, is_platform_admin: true })).toBe("/admin");
  });
  it("el resto va al inicio", () => {
    expect(homePathFor({ clinic_id: "c1", is_platform_admin: false })).toBe("/inicio");
    expect(homePathFor({ clinic_id: "c1", is_platform_admin: true })).toBe("/inicio");
    expect(homePathFor(null)).toBe("/inicio");
  });
  it("la consola tiene Clínicas, Usuarios y Planes", () => {
    expect(ADMIN_MODULES.map((m) => m.label)).toEqual(["Clínicas", "Cobros", "Usuarios", "Planes", "Catálogo CUPS"]);
  });
});
