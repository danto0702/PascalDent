import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OtpInput } from "@/components/ui/otp-input";
import { applyOtpInput, sanitizeOtp } from "./otp";

describe("sanitizeOtp", () => {
  it("deja solo dígitos y recorta a 6", () => {
    expect(sanitizeOtp("12a-34 56 78")).toBe("123456");
    expect(sanitizeOtp("")).toBe("");
  });
});

describe("applyOtpInput", () => {
  it("avanza a la siguiente casilla al escribir un dígito", () => {
    expect(applyOtpInput("", 0, "4")).toEqual({ value: "4", focus: 1 });
    expect(applyOtpInput("12", 2, "3")).toEqual({ value: "123", focus: 3 });
  });
  it("reparte un código pegado y deja el foco en la última casilla", () => {
    expect(applyOtpInput("", 0, "123456")).toEqual({ value: "123456", focus: 5 });
    expect(applyOtpInput("", 0, "123 456")).toEqual({ value: "123456", focus: 5 });
  });
  it("ignora letras", () => {
    expect(applyOtpInput("12", 2, "x").value).toBe("12");
  });
  it("borra el dígito de la casilla", () => {
    expect(applyOtpInput("1234", 1, "")).toEqual({ value: "134", focus: 1 });
  });
  it("reemplaza al escribir sobre una casilla llena", () => {
    expect(applyOtpInput("123456", 2, "9").value).toBe("129456");
  });
});

describe("<OtpInput />", () => {
  const html = renderToStaticMarkup(createElement(OtpInput, { value: "123", onChange: () => {} }));
  it("pinta 6 casillas numéricas con nombre accesible", () => {
    expect(html.match(/<input/g)).toHaveLength(6);
    expect(html).toContain('inputMode="numeric"');
    expect(html).toContain('aria-label="Dígito 1 de 6"');
    expect(html).toContain('role="group"');
  });
  it("el primer campo permite autocompletar el código del SMS o la app", () => {
    expect(html).toContain('autoComplete="one-time-code"');
  });
  it("muestra los dígitos recibidos", () => {
    expect(html).toContain('value="1"');
    expect(html).toContain('value="3"');
  });
});
