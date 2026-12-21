import { describe, expect, it } from "vitest";
import { gatePath, isPublicPath, isSecurityPath, mfaGate, requiresTwoFactor } from "./mfa-gate";

describe("requiresTwoFactor", () => {
  it("exige 2FA al super administrador y a owner/admin", () => {
    expect(requiresTwoFactor({ isPlatformAdmin: true, roleCode: null })).toBe(true);
    expect(requiresTwoFactor({ isPlatformAdmin: false, roleCode: "owner" })).toBe(true);
    expect(requiresTwoFactor({ isPlatformAdmin: false, roleCode: "admin" })).toBe(true);
  });
  it("no lo exige a los demás roles", () => {
    for (const r of ["profesional", "asistente", "recepcion", "caja", null, undefined]) {
      expect(requiresTwoFactor({ isPlatformAdmin: false, roleCode: r })).toBe(false);
    }
  });
});

describe("mfaGate", () => {
  it("aal2 siempre pasa", () => {
    expect(mfaGate({ required: true, currentLevel: "aal2", nextLevel: "aal2" })).toEqual({ kind: "ok" });
  });
  it("con factor verificado y aal1 pide el código, sea o no obligatorio", () => {
    expect(mfaGate({ required: true, currentLevel: "aal1", nextLevel: "aal2" })).toEqual({ kind: "verify" });
    expect(mfaGate({ required: false, currentLevel: "aal1", nextLevel: "aal2" })).toEqual({ kind: "verify" });
  });
  it("sin factor y obligatorio manda a activarlo", () => {
    expect(mfaGate({ required: true, currentLevel: "aal1", nextLevel: "aal1" })).toEqual({ kind: "enroll" });
  });
  it("sin factor y no obligatorio deja pasar", () => {
    expect(mfaGate({ required: false, currentLevel: "aal1", nextLevel: "aal1" })).toEqual({ kind: "ok" });
  });
  it("gatePath devuelve la ruta de cada paso", () => {
    expect(gatePath({ kind: "ok" })).toBeNull();
    expect(gatePath({ kind: "enroll" })).toBe("/seguridad/activar-2fa");
    expect(gatePath({ kind: "verify" })).toBe("/seguridad/verificar-2fa");
  });
});

describe("rutas", () => {
  it("reconoce rutas públicas y de seguridad", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/recuperar")).toBe(true);
    expect(isPublicPath("/auth/callback")).toBe(true);
    expect(isPublicPath("/admin")).toBe(false);
    expect(isPublicPath("/agenda")).toBe(false);
    expect(isSecurityPath("/seguridad/activar-2fa")).toBe(true);
    expect(isSecurityPath("/seguridadx")).toBe(false);
  });
});
