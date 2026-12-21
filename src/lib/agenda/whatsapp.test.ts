import { describe, expect, it } from "vitest";
import { mensajeRecordatorio, normalizarCelular, PLANTILLA_POR_DEFECTO, renderPlantilla, urlWhatsapp, variablesDesconocidas } from "./whatsapp";

describe("plantilla de WhatsApp", () => {
  it("la plantilla por defecto del encargo", () => {
    const m = mensajeRecordatorio({
      plantilla: PLANTILLA_POR_DEFECTO, paciente: "Ana María Pérez", clinica: "Sonrisas del Norte", profesional: "Dra. Yolanda Ríos",
      inicio: "2026-12-22T14:30:00Z", tz: "America/Bogota",
    });
    expect(m).toBe("Hola Ana, te recordamos tu cita en Sonrisas del Norte el martes 22 de diciembre a las 9:30 a. m. con Dra. Yolanda Ríos. Responde SÍ para confirmar.");
  });
  it("usa la hora de la clínica, no la del servidor", () => {
    const m = mensajeRecordatorio({ plantilla: "{dia} {hora}", paciente: "A", clinica: "C", profesional: "P", inicio: "2026-12-23T02:00:00Z", tz: "America/Bogota" });
    expect(m).toBe("martes 22 de diciembre 9:00 p. m.");
  });
  it("plantilla editada por la clínica", () => {
    expect(renderPlantilla("{nombre}, te esperamos el {dia}.", { nombre: "Luis", dia: "lunes 4 de enero" })).toBe("Luis, te esperamos el lunes 4 de enero.");
  });
  it("repite variables y conserva las desconocidas", () => {
    expect(renderPlantilla("{nombre} {nombre} {otra}", { nombre: "X" })).toBe("X X {otra}");
    expect(variablesDesconocidas("Hola {nombre} {color} {color} {hora}")).toEqual(["color"]);
  });
  it("no interpreta signos especiales del valor", () => {
    expect(renderPlantilla("{nombre}", { nombre: "$& {hora}" })).toBe("$& {hora}");
  });
});

describe("celular y enlace wa.me", () => {
  it("normaliza celulares colombianos", () => {
    expect(normalizarCelular("300 123 4567")).toBe("573001234567");
    expect(normalizarCelular("+57 300-123-4567")).toBe("573001234567");
    expect(normalizarCelular("573001234567")).toBe("573001234567");
  });
  it("rechaza lo que no es celular", () => {
    expect(normalizarCelular("6012345678")).toBeNull();
    expect(normalizarCelular("")).toBeNull();
    expect(normalizarCelular(null)).toBeNull();
    expect(normalizarCelular("12345")).toBeNull();
  });
  it("arma el enlace con el texto codificado", () => {
    const u = urlWhatsapp("3001234567", "Hola Ana, ¿SÍ?");
    expect(u).toBe("https://wa.me/573001234567?text=Hola%20Ana%2C%20%C2%BFS%C3%8D%3F");
  });
  it("sin celular válido no hay enlace", () => expect(urlWhatsapp("123", "hola")).toBeNull());
});
