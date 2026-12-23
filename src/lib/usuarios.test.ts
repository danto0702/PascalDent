import { describe, expect, it } from "vitest";
import {
  ALLOWED_ORIGINS,
  corsOrigin,
  emailToUsername,
  generatePassword,
  loginToEmail,
  parseUserRequest,
  usernameToEmail,
  validateLoginIdentifier,
  validatePassword,
  validateUsername,
} from "./usuarios";

const UUID = "11111111-2222-4333-8444-555555555555";
const UUID2 = "66666666-7777-4888-8999-000000000000";

describe("usuario a correo interno", () => {
  it("convierte usuario sin @ al correo interno", () => {
    expect(loginToEmail("ana.perez")).toBe("ana.perez@usuarios.pascaldent.pascalia.lat");
    expect(loginToEmail("  Ana-Perez ")).toBe("ana-perez@usuarios.pascaldent.pascalia.lat");
  });
  it("deja intacto un correo (en minúsculas)", () => {
    expect(loginToEmail("Dueño@Clinica.com")).toBe("dueño@clinica.com");
    expect(loginToEmail("a@b.co")).toBe("a@b.co");
  });
  it("ida y vuelta", () => {
    expect(emailToUsername(usernameToEmail("luis.99"))).toBe("luis.99");
    expect(emailToUsername("alguien@gmail.com")).toBeNull();
    expect(emailToUsername("@usuarios.pascaldent.pascalia.lat")).toBeNull();
    expect(emailToUsername(null)).toBeNull();
  });
});

describe("validateUsername", () => {
  it.each(["abc", "ana.perez", "ana-perez", "a1b2c3", "x".repeat(30)])("acepta %s", (u) => expect(validateUsername(u)).toBeNull());
  it.each(["", "ab", "x".repeat(31), "Ana", "ana perez", "ana_perez", "áña", "ana@x"])("rechaza %j", (u) => expect(validateUsername(u)).not.toBeNull());
});

describe("validateLoginIdentifier", () => {
  it("pide el campo", () => expect(validateLoginIdentifier("  ")).toMatch(/usuario o correo/));
  it("acepta usuario (con mayúsculas se normaliza) y correo", () => {
    expect(validateLoginIdentifier("Ana.Perez")).toBeNull();
    expect(validateLoginIdentifier("ana@clinica.com")).toBeNull();
  });
  it("rechaza correo incompleto y usuario inválido", () => {
    expect(validateLoginIdentifier("ana@")).toMatch(/correo/);
    expect(validateLoginIdentifier("a")).toMatch(/usuario no es válido/);
  });
});

describe("generatePassword", () => {
  it("12 caracteres con minúscula, mayúscula y número, sin ambiguos", () => {
    for (let i = 0; i < 200; i++) {
      const p = generatePassword();
      expect(p).toHaveLength(12);
      expect(p).toMatch(/[a-z]/);
      expect(p).toMatch(/[A-Z]/);
      expect(p).toMatch(/\d/);
      expect(p).not.toMatch(/[lIO01]/);
      expect(validatePassword(p)).toBeNull();
    }
  });
  it("no repite", () => expect(new Set(Array.from({ length: 50 }, () => generatePassword())).size).toBe(50));
});

describe("validatePassword", () => {
  it("reglas", () => {
    expect(validatePassword("")).not.toBeNull();
    expect(validatePassword("abc123")).toMatch(/8/);
    expect(validatePassword("sololetras")).toMatch(/letras y números/);
    expect(validatePassword("Sonrisa2026")).toBeNull();
  });
});

describe("corsOrigin", () => {
  it("solo los orígenes permitidos", () => {
    expect(ALLOWED_ORIGINS).toEqual(["https://pascaldent.pascalia.lat", "http://localhost:3000"]);
    expect(corsOrigin("https://pascaldent.pascalia.lat")).toBe("https://pascaldent.pascalia.lat");
    expect(corsOrigin("http://localhost:3000")).toBe("http://localhost:3000");
    expect(corsOrigin("https://malo.com")).toBeNull();
    expect(corsOrigin(null)).toBeNull();
  });
});

describe("parseUserRequest", () => {
  const base = { action: "crear", fullName: "  Ana   Pérez ", username: " Ana.Perez ", password: "Sonrisa2026" };
  it("rechaza cuerpos no válidos", () => {
    expect(parseUserRequest(null).ok).toBe(false);
    expect(parseUserRequest([]).ok).toBe(false);
    expect(parseUserRequest({ action: "borrar" }).ok).toBe(false);
  });
  it("crea usuario de clínica y normaliza", () => {
    const r = parseUserRequest({ ...base, clinicId: UUID, roleId: UUID2 });
    expect(r).toEqual({ ok: true, value: { action: "crear", fullName: "Ana Pérez", username: "ana.perez", password: "Sonrisa2026", isPlatformAdmin: false, clinicId: UUID, roleId: UUID2 } });
  });
  it("super administrador no lleva clínica ni rol", () => {
    const r = parseUserRequest({ ...base, isPlatformAdmin: true, clinicId: UUID, roleId: UUID2 });
    expect(r.ok && r.value).toMatchObject({ isPlatformAdmin: true, clinicId: null, roleId: null });
  });
  it("exige clínica y rol válidos si no es super administrador", () => {
    expect(parseUserRequest({ ...base })).toMatchObject({ ok: false, field: "clinicId" });
    expect(parseUserRequest({ ...base, clinicId: UUID })).toMatchObject({ ok: false, field: "roleId" });
    expect(parseUserRequest({ ...base, clinicId: "x", roleId: UUID })).toMatchObject({ ok: false, field: "clinicId" });
  });
  it("valida nombre, usuario y contraseña", () => {
    expect(parseUserRequest({ ...base, fullName: "A", clinicId: UUID, roleId: UUID })).toMatchObject({ ok: false, field: "fullName" });
    expect(parseUserRequest({ ...base, fullName: "x".repeat(81), clinicId: UUID, roleId: UUID })).toMatchObject({ ok: false, field: "fullName" });
    expect(parseUserRequest({ ...base, username: "a b", clinicId: UUID, roleId: UUID })).toMatchObject({ ok: false, field: "username" });
    expect(parseUserRequest({ ...base, password: "corta1", clinicId: UUID, roleId: UUID })).toMatchObject({ ok: false, field: "password" });
  });
  it("restablecer y desactivar", () => {
    expect(parseUserRequest({ action: "restablecer", userId: UUID, password: "Sonrisa2026" })).toEqual({ ok: true, value: { action: "restablecer", userId: UUID, password: "Sonrisa2026" } });
    expect(parseUserRequest({ action: "restablecer", userId: "no", password: "Sonrisa2026" })).toMatchObject({ ok: false, field: "userId" });
    expect(parseUserRequest({ action: "restablecer", userId: UUID, password: "x" })).toMatchObject({ ok: false, field: "password" });
    expect(parseUserRequest({ action: "desactivar", userId: UUID })).toEqual({ ok: true, value: { action: "desactivar", userId: UUID } });
    expect(parseUserRequest({ action: "desactivar" })).toMatchObject({ ok: false });
  });
});
