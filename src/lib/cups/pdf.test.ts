import { describe, expect, it } from "vitest";
import { fragmentosALineas, parsearLineasPdf } from "./pdf";

// Texto ficticio con el aspecto de una resolución: no son códigos oficiales.
describe("PDF de la resolución", () => {
  it("extrae código y descripción, une líneas partidas y descarta encabezados y páginas", () => {
    const r = parsearLineasPdf([
      "RESOLUCIÓN 0000 DE 2099",
      "Código Descripción",
      "111111 Procedimiento de prueba uno",
      "222222 Procedimiento de prueba dos que se parte",
      "en una segunda línea y una tercera",
      "Página 2 de 40",
      "333333 - Procedimiento tres",
      "12",
      "",
    ]);
    expect(r.filas.map((f) => [f.codigo, f.descripcion])).toEqual([
      ["111111", "Procedimiento de prueba uno"],
      ["222222", "Procedimiento de prueba dos que se parte en una segunda línea y una tercera"],
      ["333333", "Procedimiento tres"],
    ]);
    expect(r.repetidos).toBe(0);
  });
  it("no pega al código anterior lo que sigue a un encabezado de página", () => {
    const r = parsearLineasPdf(["111111 Uno", "Página 3", "texto suelto de encabezado", "222222 Dos"]);
    expect(r.filas.map((f) => f.descripcion)).toEqual(["Uno", "Dos"]);
  });
  it("ignora códigos repetidos y su texto de continuación", () => {
    const r = parsearLineasPdf(["111111 Uno", "111111 Otra vez", "continuación de la repetida", "222222 Dos"]);
    expect(r.filas.map((f) => f.codigo)).toEqual(["111111", "222222"]);
    expect(r.filas[0].descripcion).toBe("Uno");
    expect(r.repetidos).toBe(1);
  });
  it("un PDF sin códigos no produce filas", () => {
    expect(parsearLineasPdf(["Solo texto", "sin códigos"]).filas).toEqual([]);
  });
  it("agrupa fragmentos por posición en líneas ordenadas", () => {
    const l = fragmentosALineas([
      { texto: "Procedimiento uno", x: 80, y: 700 },
      { texto: "111111", x: 10, y: 700.5 },
      { texto: "222222", x: 10, y: 680 },
      { texto: "Procedimiento dos", x: 80, y: 680 },
    ]);
    expect(l).toEqual(["111111 Procedimiento uno", "222222 Procedimiento dos"]);
  });
});
