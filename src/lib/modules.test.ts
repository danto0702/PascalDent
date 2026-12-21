import { describe, expect, it } from "vitest";
import { ADMIN_MODULES, homePathFor } from "./modules";

describe("homePathFor", () => {
  it("super administrador sin clínica va a la consola", () => {
    expect(homePathFor({ clinic_id: null, is_platform_admin: true })).toBe("/admin");
  });
  it("el resto va a la agenda", () => {
    expect(homePathFor({ clinic_id: "c1", is_platform_admin: false })).toBe("/agenda");
    expect(homePathFor({ clinic_id: "c1", is_platform_admin: true })).toBe("/agenda");
    expect(homePathFor(null)).toBe("/agenda");
  });
  it("la consola tiene Clínicas, Usuarios y Planes", () => {
    expect(ADMIN_MODULES.map((m) => m.label)).toEqual(["Clínicas", "Usuarios", "Planes", "Catálogo CUPS"]);
  });
});
