import { describe, expect, it } from "vitest";
import { validateEmail, validateNewPassword } from "./password";

describe("validateNewPassword", () => {
  it("acepta una contraseña con letras y números que coincide", () => {
    expect(validateNewPassword("Sonrisa2026", "Sonrisa2026")).toBeNull();
  });
  it("pide largo, mezcla y confirmación", () => {
    expect(validateNewPassword("", "")?.password).toMatch(/Escribe/);
    expect(validateNewPassword("abc1", "abc1")?.password).toMatch(/8 caracteres/);
    expect(validateNewPassword("sololetras", "sololetras")?.password).toMatch(/letras y números/);
    expect(validateNewPassword("12345678", "12345678")?.password).toMatch(/letras y números/);
    expect(validateNewPassword("Sonrisa2026", "")?.confirm).toMatch(/Repite/);
    expect(validateNewPassword("Sonrisa2026", "Sonrisa2027")?.confirm).toMatch(/no coinciden/);
  });
});

describe("validateEmail", () => {
  it("valida el formato", () => {
    expect(validateEmail("")).toMatch(/Escribe/);
    expect(validateEmail("nombre@")).toMatch(/completo/);
    expect(validateEmail(" ana@clinica.com ")).toBeNull();
  });
});
