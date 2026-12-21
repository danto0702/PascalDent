import { describe, expect, it } from "vitest";
import { calcularEdad, normalizarDocumento, normalizarTelefono, validarDocumento, validarEmail, validarFechaNacimiento, validarFijo, validarMovil, validarTelefonoAcudiente } from "./validacion";

describe("documento", () => {
  it("normaliza puntos, espacios y guiones", () => {
    expect(normalizarDocumento("1.020.304-050")).toBe("1020304050");
    expect(normalizarDocumento(" ab 123 ")).toBe("AB123");
  });
  it.each([
    ["CC", "1020304050"], ["CC", "52.123.456"], ["TI", "1020304050"], ["TI", "99010112345"], ["CE", "123456"], ["RC", "1234567890"],
    ["PA", "AB123456"], ["PPT", "1234567"], ["PEP", "123456789012345"], ["MS", "MS1234"], ["AS", "AS1234"],
  ])("acepta %s %s", (tipo, numero) => expect(validarDocumento(tipo, numero)).toBeNull());
  it.each([
    ["CC", "12345"], ["CC", "12345678901"], ["CC", "12A45678"], ["TI", "123456789"], ["CE", "12345"], ["RC", "123456"],
    ["PA", "1234"], ["PA", "AB-12"], ["PPT", "12AB567"], ["PEP", "1234567890123456"], ["MS", "ab"], ["CC", ""],
  ])("rechaza %s «%s»", (tipo, numero) => expect(validarDocumento(tipo, numero)).toEqual(expect.any(String)));
  it("rechaza un tipo desconocido", () => expect(validarDocumento("XX", "123456")).toBe("Elige el tipo de documento."));
});

describe("teléfono colombiano", () => {
  it("quita el prefijo del país y los separadores", () => {
    expect(normalizarTelefono("+57 300 123 4567")).toBe("3001234567");
    expect(normalizarTelefono("(300) 123-4567")).toBe("3001234567");
    expect(normalizarTelefono("0057 3001234567")).toBe("3001234567");
  });
  it.each(["3001234567", "310 987 6543", "+57 320 111 2233", "573151234567"])("celular válido %s", (v) => expect(validarMovil(v)).toBeNull());
  it.each(["", "300123456", "30012345678", "2001234567", "abcdefghij", "6012345678"])("celular inválido «%s»", (v) => expect(validarMovil(v)).toEqual(expect.any(String)));
  it("fijo: 7 dígitos o 10 con indicativo", () => {
    expect(validarFijo("2345678")).toBeNull();
    expect(validarFijo("601 234 5678")).toBeNull();
    expect(validarFijo("3001234567")).not.toBeNull();
    expect(validarFijo("12345")).not.toBeNull();
  });
  it("acudiente: celular o fijo", () => {
    expect(validarTelefonoAcudiente("3001234567")).toBeNull();
    expect(validarTelefonoAcudiente("2345678")).toBeNull();
    expect(validarTelefonoAcudiente("123")).not.toBeNull();
  });
});

describe("correo y fechas", () => {
  it("valida el correo", () => {
    expect(validarEmail("ana@correo.com")).toBeNull();
    expect(validarEmail("ana@correo")).not.toBeNull();
    expect(validarEmail("ana correo.com")).not.toBeNull();
  });
  const hoy = new Date(2026, 11, 21);
  it("valida la fecha de nacimiento", () => {
    expect(validarFechaNacimiento("1990-03-15", hoy)).toBeNull();
    expect(validarFechaNacimiento("1990-02-30", hoy)).toBe("Esa fecha no existe.");
    expect(validarFechaNacimiento("2027-01-01", hoy)).toBe("La fecha de nacimiento no puede ser futura.");
    expect(validarFechaNacimiento("1850-01-01", hoy)).not.toBeNull();
    expect(validarFechaNacimiento("15/03/1990", hoy)).not.toBeNull();
  });
  it("calcula la edad cumplida", () => {
    expect(calcularEdad("1990-12-21", hoy)).toBe(36);
    expect(calcularEdad("1990-12-22", hoy)).toBe(35);
    expect(calcularEdad(null, hoy)).toBeNull();
  });
});
