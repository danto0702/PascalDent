import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parsearCsv } from "@/lib/pacientes/importar/archivo";
import { camposCie10Faltantes, COLUMNAS_CIE10, enLotes, mapearEncabezadosCie10, normalizarCodigoCie10, parsearFilasCie10, TAMANO_LOTE_CIE10, validarLoteCie10 } from "./importar";

describe("filas CIE-10", () => {
  const m = mapearEncabezadosCie10([...COLUMNAS_CIE10]);
  it("reconoce las columnas del archivo SISPRO", () => {
    expect(camposCie10Faltantes(m)).toEqual([]);
    expect(m.es_odontologico).toBe(8);
    expect(camposCie10Faltantes(mapearEncabezadosCie10(["a", "b"]))).toEqual(["codigo", "nombre"]);
  });
  it("interpreta una fila y normaliza el código", () => {
    const r = parsearFilasCie10([["k02.1", "CARIES DE LA DENTINA", "CARIES DENTAL", "True", "3", "0", "999", "Cap. XI", "True"]], m);
    expect(r.errores).toEqual([]);
    expect(r.validas[0].datos).toEqual({ codigo: "K021", nombre: "CARIES DE LA DENTINA", descripcion: "CARIES DENTAL", habilitado: true, aplica_sexo: 3, edad_min: 0, edad_max: 999, capitulo: "Cap. XI", es_odontologico: true });
  });
  it("reporta errores y repetidas con el número de fila del archivo", () => {
    const r = parsearFilasCie10([["K021", "A", "", "True", "3", "0", "999", "", "False"], ["12", "B", "", "True", "3", "0", "999", "", "False"], ["K021", "C", "", "True", "3", "0", "999", "", "False"], ["K040", "D", "", "quizá", "9", "x", "999", "", "False"], ["", "", "", "", "", "", "", "", ""]], m);
    expect(r.validas).toHaveLength(1);
    expect(r.errores.map((e) => e.fila)).toEqual([3, 5]);
    expect(r.repetidas).toEqual([{ fila: 4, codigo: "K021", filaOriginal: 2 }]);
  });
  it("valida los lotes del servidor", () => {
    expect(validarLoteCie10([{ codigo: "k021", nombre: "X", aplica_sexo: 3, edad_min: 0, edad_max: 999, es_odontologico: true }])?.[0]).toMatchObject({ codigo: "K021", habilitado: true, es_odontologico: true });
    expect(validarLoteCie10([])).toBeNull();
    expect(validarLoteCie10("x")).toBeNull();
    expect(validarLoteCie10([{ codigo: "9", nombre: "X" }])).toBeNull();
    expect(validarLoteCie10([{ codigo: "K021", nombre: "X", aplica_sexo: 7 }])).toBeNull();
    expect(validarLoteCie10(Array.from({ length: TAMANO_LOTE_CIE10 + 1 }, () => ({ codigo: "K021", nombre: "X" })))).toBeNull();
    expect(normalizarCodigoCie10("k02.1")).toBe("K021");
  });
});

const RUTA = path.resolve(import.meta.dirname, "../../../supabase/data/cie10_sispro.csv");
describe.skipIf(!existsSync(RUTA))("archivo de referencia cie10_sispro.csv", () => {
  const matriz = parsearCsv(readFileSync(RUTA, "utf8"));
  const m = mapearEncabezadosCie10(matriz[0]);
  it("el importador reconoce exactamente sus columnas", () => {
    expect(camposCie10Faltantes(m)).toEqual([]);
    expect(m).toEqual({ codigo: 0, nombre: 1, descripcion: 2, habilitado: 3, aplica_sexo: 4, edad_min: 5, edad_max: 6, capitulo: 7, es_odontologico: 8 });
  });
  it("las 12634 filas son válidas, sin repetidas, 109 odontológicas, en lotes de 500", () => {
    const r = parsearFilasCie10(matriz.slice(1), m);
    expect(r.errores).toEqual([]);
    expect(r.repetidas).toEqual([]);
    expect(r.validas).toHaveLength(12634);
    expect(r.validas.filter((v) => v.datos.es_odontologico)).toHaveLength(109);
    expect(r.validas.every((v) => v.datos.codigo.length === 4)).toBe(true);
    expect(r.validas.filter((v) => v.datos.es_odontologico).every((v) => /^K(0\d|1[0-4])/.test(v.datos.codigo))).toBe(true);
    expect(enLotes(r.validas, TAMANO_LOTE_CIE10)).toHaveLength(Math.ceil(12634 / TAMANO_LOTE_CIE10));
  });
});
