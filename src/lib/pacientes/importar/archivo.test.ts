import { describe, expect, it } from "vitest";
import { crearCsv, crearXlsx, decodificarTexto, leerXlsx, parsearCsv } from "./archivo";
import { COLUMNAS_IMPORTACION, mapearEncabezados } from "./encabezados";

describe("csv", () => {
  it("lee comillas, saltos de línea internos y el separador «;»", () => {
    const filas = parsearCsv('\uFEFFNombres;Apellidos;Notas\r\nAna;"Pérez; Gómez";"línea 1\nlínea 2"\r\nLuis;Ríos;"dice ""hola"""\r\n');
    expect(filas).toEqual([["Nombres", "Apellidos", "Notas"], ["Ana", "Pérez; Gómez", "línea 1\nlínea 2"], ["Luis", "Ríos", 'dice "hola"']]);
  });
  it("detecta la coma como separador", () => {
    expect(parsearCsv("a,b,c\n1,2,3")).toEqual([["a", "b", "c"], ["1", "2", "3"]]);
  });
  it("decodifica Windows-1252 cuando no es UTF-8", () => {
    expect(decodificarTexto(new Uint8Array([0x4a, 0x6f, 0x73, 0xe9]))).toBe("José");
  });
  it("crearCsv escapa y lleva BOM", () => {
    const csv = crearCsv([["a", "b;c"], ["1", 'x"y']]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(parsearCsv(csv)).toEqual([["a", "b;c"], ["1", 'x"y']]);
  });
});

describe("xlsx", () => {
  it("escribe y vuelve a leer la plantilla (ida y vuelta)", () => {
    const encabezados = COLUMNAS_IMPORTACION.map((c) => c.etiqueta);
    const bytes = crearXlsx([
      { nombre: "Pacientes", filas: [encabezados, ["CC", "52123456", "Ana & <María>", "Pérez", "", "", "3001234567"]] },
      { nombre: "Instrucciones", filas: [["Columna", "Ayuda"], ["Sexo", "H, M o I"]] },
    ]);
    const filas = leerXlsx(bytes);
    expect(filas[0]).toEqual(encabezados);
    expect(filas[1].slice(0, 7)).toEqual(["CC", "52123456", "Ana & <María>", "Pérez", "", "", "3001234567"]);
    expect(Object.values(mapearEncabezados(filas[0])).every((v) => v !== null)).toBe(true);
  });
  it("rechaza archivos que no son xlsx", () => {
    expect(() => leerXlsx(new Uint8Array([1, 2, 3, 4]))).toThrow(/xlsx/);
  });
});
