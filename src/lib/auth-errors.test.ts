import { describe, expect, it } from "vitest";
import { authErrorMessage, safeNextPath, validateCredentials } from "./auth-errors";

describe("authErrorMessage", () => {
  it("credenciales inválidas: nombra el problema y la salida", () => {
    const m = authErrorMessage({ code: "invalid_credentials", status: 400 });
    expect(m).toMatch(/correo o la contraseña/);
    expect(m).toMatch(/Olvidaste tu contraseña/);
  });
  it("detecta fallos de red", () => {
    expect(authErrorMessage({ name: "AuthRetryableFetchError", status: 0, message: "fetch failed" })).toMatch(/conexión a internet/);
    expect(authErrorMessage(new TypeError("Failed to fetch"))).toMatch(/conexión a internet/);
  });
  it("limita de intentos", () => {
    expect(authErrorMessage({ code: "over_request_rate_limit" })).toMatch(/Espera unos minutos/);
    expect(authErrorMessage({ status: 429 })).toMatch(/Espera unos minutos/);
  });
  it("errores de código 2FA", () => {
    expect(authErrorMessage({ code: "mfa_verification_failed" }, "mfa")).toMatch(/6 dígitos/);
    expect(authErrorMessage({ code: "mfa_challenge_expired" }, "mfa")).toMatch(/venció/);
  });
  it("mensaje antiguo sin code", () => {
    expect(authErrorMessage({ message: "Invalid login credentials" })).toMatch(/correo o la contraseña/);
  });
  it("errores 5xx y desconocidos", () => {
    expect(authErrorMessage({ status: 503 })).toMatch(/nuestro lado/);
    expect(authErrorMessage(undefined)).toMatch(/Inténtalo de nuevo/);
    expect(authErrorMessage(null, "mfa")).toMatch(/app de autenticación/);
  });
  it("nunca expone el texto técnico original", () => {
    expect(authErrorMessage({ message: "JWT expired at xyz" })).not.toMatch(/JWT/);
  });
});

describe("validateCredentials", () => {
  it("pide ambos campos", () => {
    expect(validateCredentials({ email: " ", password: "" })).toEqual({
      email: "Escribe tu correo electrónico.",
      password: "Escribe tu contraseña.",
    });
  });
  it("rechaza un correo incompleto", () => {
    expect(validateCredentials({ email: "ana@", password: "x" })?.email).toMatch(/nombre@clinica\.com/);
  });
  it("acepta datos válidos", () => {
    expect(validateCredentials({ email: "ana@clinica.co", password: "x" })).toBeNull();
  });
});

describe("safeNextPath", () => {
  it("solo permite rutas internas", () => {
    expect(safeNextPath("/pacientes")).toBe("/pacientes");
    expect(safeNextPath("https://malo.com")).toBe("/agenda");
    expect(safeNextPath("//malo.com")).toBe("/agenda");
    expect(safeNextPath(null)).toBe("/agenda");
  });
});

describe("errores de recuperación de contraseña", () => {
  it("enlace vencido o usado", () => {
    expect(authErrorMessage({ code: "otp_expired" }, "reset")).toMatch(/venció/);
    expect(authErrorMessage({ code: "flow_state_not_found" }, "reset")).toMatch(/Pide uno nuevo/);
  });
  it("misma contraseña y aal insuficiente", () => {
    expect(authErrorMessage({ code: "same_password" }, "reset")).toMatch(/distinta/);
    expect(authErrorMessage({ code: "insufficient_aal" }, "reset")).toMatch(/dos pasos/);
  });
});
