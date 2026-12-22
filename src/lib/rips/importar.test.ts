import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { crearXlsx, leerXlsx } from "@/lib/pacientes/importar/archivo";
import { interpretarTabla, leerArchivoRef, tablaDelNombre, validarLoteRef } from "./importar";

// Todos los códigos y nombres de estas pruebas son ficticios.
const ENC = ["Tabla", "Codigo", "Nombre", "Descripcion", "Habilitado", "Extra_I:Prueba", "ValorRegistro"];
const m = (filas: string[][], numericas: string[] = []) => ({ filas, numericas: new Set(numericas) });

describe("tablaDelNombre", () => {
  it("quita el sufijo de descarga", () => {
    expect(tablaDelNombre("abc-TablaReferencia_Municipio__1.xlsx")).toBe("Municipio");
    expect(tablaDelNombre("TablaReferencia_Pais (2).csv")).toBe("Pais");
    expect(tablaDelNombre("lista.xlsx")).toBeNull();
  });
});

describe("interpretarTabla", () => {
  it("toma la tabla de la columna, conserva ceros y las columnas Extra_", () => {
    const r = interpretarTabla("x.xlsx", m([ENC, ["Pais", "001", "Ficticio uno", "", "SI", "A", "zz"], ["Pais", "002", "Ficticio dos", "d", "NO", "", ""], [""]]));
    expect(r).toMatchObject({ ok: true, tabla: "Pais", errores: [], avisos: [] });
    expect(r.ok && r.filas).toEqual([
      { codigo: "001", nombre: "Ficticio uno", descripcion: null, activo: true, extra: { "Extra_I:Prueba": "A" } },
      { codigo: "002", nombre: "Ficticio dos", descripcion: "d", activo: false, extra: {} },
    ]);
  });
  it("usa el nombre del archivo si no hay columna Tabla", () => {
    const r = interpretarTabla("TablaReferencia_municipio__1.csv", m([["Codigo", "Nombre"], ["00001", "Ficticio"]]));
    expect(r).toMatchObject({ ok: true, tabla: "Municipio" });
  });
  it("explica lo que no reconoce", () => {
    const error = (archivo: string, filas: string[][]) => {
      const r = interpretarTabla(archivo, m(filas));
      return r.ok ? "" : r.error;
    };
    expect(error("a.csv", [["x", "y"], ["1", "2"]])).toMatch(/No reconocemos/);
    expect(error("a.csv", [["Codigo", "Nombre"], ["1", "2"]])).toMatch(/a qué tabla/);
    expect(error("a.csv", [ENC, ["Otra", "1", "n", "", "", "", ""]])).toMatch(/no es una de las que usa/);
    expect(error("a.csv", [ENC, ["CIE10", "Z999", "n", "", "", "", ""]])).toMatch(/Catálogo CIE-10/);
    expect(error("a.csv", [ENC, ["Pais", "001", "a", "", "", "", ""], ["Sexo", "1", "b", "", "", "", ""]])).toMatch(/mezcla/);
  });
  it("avisa de ceros perdidos y de repetidos sin corregir nada", () => {
    const r = interpretarTabla("x.xlsx", m([ENC, ["Municipio", "1001", "a", "", "SI", "", ""], ["Municipio", "1001", "b", "", "SI", "", ""]], ["1:1"]));
    expect(r.ok && r.filas.map((f) => f.codigo)).toEqual(["1001"]);
    const avisos = r.ok ? r.avisos.join(" ") : "";
    expect(avisos).toMatch(/como número/);
    expect(avisos).toMatch(/menos de 5 caracteres/);
    expect(avisos).toMatch(/repetidos/);
  });
  it("reporta las filas con error", () => {
    const r = interpretarTabla("x.csv", m([ENC, ["Pais", "", "a", "", "", "", ""], ["Pais", "001", "", "", "", "", ""], ["Pais", "002", "n", "", "quizá", "", ""]]));
    expect(r.ok && r.errores).toHaveLength(3);
  });
});

describe("archivos", () => {
  it("lee un .xlsx con etiquetas con prefijo, como el del SISPRO, y marca las celdas numéricas", async () => {
    const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    const t = (ref: string, v: string) => `<x:c r="${ref}" t="inlineStr"><x:is><x:t>${v}</x:t></x:is></x:c>`;
    const bytes = zipSync({
      "xl/worksheets/sheet1.xml": strToU8(`<?xml version="1.0"?><x:worksheet xmlns:x="${ns}"><x:sheetData><x:row r="1">${t("A1", "Codigo")}${t("B1", "Nombre")}</x:row><x:row r="2"><x:c r="A2"><x:v>7</x:v></x:c>${t("B2", "Ficticio")}</x:row></x:sheetData></x:worksheet>`),
    });
    const numericas = new Set<string>();
    expect(leerXlsx(bytes, numericas)).toEqual([["Codigo", "Nombre"], ["7", "Ficticio"]]);
    expect([...numericas]).toEqual(["1:0"]);
    const r = await leerArchivoRef(new File([bytes as BlobPart], "TablaReferencia_Sexo.xlsx"));
    expect(r).toMatchObject({ ok: true, tabla: "Sexo" });
  });
  it("lee el .xlsx propio y rechaza otros formatos", async () => {
    const bytes = crearXlsx([{ nombre: "Table", filas: [ENC, ["LstSiNo", "01", "Ficticio", "", "SI", "", ""]] }]);
    expect(await leerArchivoRef(new File([bytes as BlobPart], "a.xlsx"))).toMatchObject({ ok: true, tabla: "LstSiNo" });
    expect(await leerArchivoRef(new File(["x"], "a.pdf"))).toMatchObject({ ok: false });
    expect(await leerArchivoRef(new File(["no es zip"], "a.xlsx"))).toMatchObject({ ok: false });
  });
});

describe("validarLoteRef", () => {
  it("rechaza lotes inválidos y limpia las columnas que no son Extra_", () => {
    expect(validarLoteRef([])).toBeNull();
    expect(validarLoteRef([{ codigo: "", nombre: "a" }])).toBeNull();
    expect(validarLoteRef(Array.from({ length: 501 }, () => ({ codigo: "1", nombre: "a" })))).toBeNull();
    expect(validarLoteRef([{ codigo: "001", nombre: "a", extra: { Extra_X: "v", otra: "no" } }])).toEqual([{ codigo: "001", nombre: "a", descripcion: null, activo: true, extra: { Extra_X: "v" } }]);
  });
});
