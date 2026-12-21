import { describe, expect, it } from "vitest";
import { camposCupsFaltantes, fechaIsoValida, mapearEncabezadosCups, normalizarCodigoCups, parsearBooleano, parsearFilasCups, validarLoteCups } from "./importar";

// Los datos de estas pruebas son ficticios (formato de 6 caracteres); no son códigos CUPS oficiales.
const OPC = { textoOdontologico: "odont" };

describe("encabezados del archivo", () => {
  it("reconoce el formato estándar (codigo, descripcion, capitulo, grupo, subgrupo, categoria, es_odontologico, notas)", () => {
    const m = mapearEncabezadosCups(["codigo", "descripcion", "capitulo", "grupo", "subgrupo", "categoria", "es_odontologico", "notas"]);
    expect(m).toEqual({ codigo: 0, descripcion: 1, capitulo: 2, grupo: 3, subgrupo: 4, categoria: 5, es_odontologico: 6, notas: 7 });
  });
  it("tolera tildes, mayúsculas y nombres habituales", () => {
    const m = mapearEncabezadosCups(["Código", "Descripción", "Capítulo", "Sub grupo", "Observaciones"]);
    expect(m).toMatchObject({ codigo: 0, descripcion: 1, capitulo: 2, subgrupo: 3, notas: 4, grupo: null, es_odontologico: null });
    expect(camposCupsFaltantes(m)).toEqual([]);
  });
  it("avisa cuando falta una columna obligatoria", () => {
    expect(camposCupsFaltantes(mapearEncabezadosCups(["Capítulo", "Otra"]))).toEqual(["codigo", "descripcion"]);
  });
});

describe("normalización", () => {
  it("códigos de 6 caracteres; completa ceros perdidos por Excel", () => {
    expect(normalizarCodigoCups("ab1234")).toEqual({ codigo: "AB1234", completado: false });
    expect(normalizarCodigoCups(" 12 34 56 ")).toEqual({ codigo: "123456", completado: false });
    expect(normalizarCodigoCups("11101")).toEqual({ codigo: "011101", completado: true });
    expect(normalizarCodigoCups("123")).toBeNull();
    expect(normalizarCodigoCups("1234567")).toBeNull();
    expect(normalizarCodigoCups("12-3$56")).toBeNull();
  });
  it("sí/no y fecha de vigencia", () => {
    expect(parsearBooleano("Sí", false)).toBe(true);
    expect(parsearBooleano("FALSE", true)).toBe(false);
    expect(parsearBooleano("?", true)).toBe(true);
    expect(fechaIsoValida("2026-06-01")).toBe("2026-06-01");
    expect(fechaIsoValida("2026-02-31")).toBeNull();
    expect(fechaIsoValida("01/06/2026")).toBeNull();
    expect(fechaIsoValida(undefined)).toBeNull();
  });
});

describe("filas", () => {
  const m = mapearEncabezadosCups(["codigo", "descripcion", "capitulo", "grupo", "subgrupo", "categoria", "notas"]);
  it("separa válidas, con error, repetidas y vacías", () => {
    const r = parsearFilasCups([
      ["AAA001", "Procedimiento uno", "Odontología", "", "", "", ""],
      ["AAA002", "Procedimiento dos", "Medicina", "", "", "", "nota"],
      ["AAA001", "Repetido", "Odontología", "", "", "", ""],
      ["12", "Código corto", "", "", "", "", ""],
      ["AAA003", "", "", "", "", "", ""],
      ["", "", "", "", "", "", ""],
      ["1234", "Cero perdido", "ODONTOLOGÍA", "", "", "", ""],
    ], m, OPC);
    expect(r.validas.map((v) => v.datos.codigo)).toEqual(["AAA001", "AAA002", "001234"]);
    expect(r.validas[1].datos.notas).toBe("nota");
    expect(r.errores.map((e) => e.fila)).toEqual([5, 6]);
    expect(r.repetidas).toEqual([{ fila: 4, codigo: "AAA001", filaOriginal: 2 }]);
    expect(r.vacias).toBe(1);
    expect(r.conCerosCompletados).toBe(1);
  });
  it("marca lo odontológico por el texto del capítulo, grupo o descripción", () => {
    const r = parsearFilasCups([["AAA001", "x", "Procedimientos odontológicos", "", "", "", ""], ["AAA002", "y", "Medicina", "Odontopediatría", "", "", ""], ["AAA003", "z", "Medicina", "", "", "", ""]], m, OPC);
    expect(r.validas.map((v) => v.datos.es_odontologico)).toEqual([true, true, false]);
    expect(parsearFilasCups([["AAA001", "x", "Odontología", "", "", "", ""]], m, { textoOdontologico: "" }).validas[0].datos.es_odontologico).toBe(false);
  });
  it("una columna «es_odontologico» manda sobre el texto", () => {
    const m2 = mapearEncabezadosCups(["codigo", "descripcion", "es_odontologico"]);
    const r = parsearFilasCups([["AAA001", "odontología general", "no"], ["AAA002", "otra", "sí"]], m2, OPC);
    expect(r.validas.map((v) => v.datos.es_odontologico)).toEqual([false, true]);
  });
});

describe("lote en el servidor", () => {
  it("acepta un lote bien formado y rechaza todo lo demás", () => {
    const ok = validarLoteCups([{ codigo: "aaa001", descripcion: "  Algo ", es_odontologico: true, grupo: "G" }]);
    expect(ok?.[0]).toMatchObject({ codigo: "AAA001", descripcion: "Algo", es_odontologico: true, capitulo: null, grupo: "G" });
    expect(validarLoteCups([])).toBeNull();
    expect(validarLoteCups("x")).toBeNull();
    expect(validarLoteCups([{ codigo: "123", descripcion: "x" }])).toBeNull();
    expect(validarLoteCups([{ codigo: "AAA001", descripcion: "" }])).toBeNull();
    expect(validarLoteCups(Array.from({ length: 501 }, () => ({ codigo: "AAA001", descripcion: "x" })))).toBeNull();
  });
});
