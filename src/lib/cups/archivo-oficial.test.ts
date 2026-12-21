import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parsearCsv } from "@/lib/pacientes/importar/archivo";
import { camposCupsFaltantes, mapearEncabezadosCups, metadatosDelArchivo, parsearFilasCups, TAMANO_LOTE_CUPS, enLotes } from "./importar";

const RUTA = path.resolve(import.meta.dirname, "../../../supabase/data/cups_2026_res2706.csv");

describe.skipIf(!existsSync(RUTA))("archivo de referencia cups_2026_res2706.csv", () => {
  const matriz = parsearCsv(readFileSync(RUTA, "utf8"));
  const mapeo = mapearEncabezadosCups(matriz[0]);
  it("el importador reconoce exactamente sus columnas y lo prellena con resolución y vigencia", () => {
    expect(camposCupsFaltantes(mapeo)).toEqual([]);
    expect(mapeo).toEqual({ codigo: 0, descripcion: 1, capitulo: 2, grupo: 3, subgrupo: 4, categoria: 5, es_odontologico: 6, notas: 7 });
    expect(metadatosDelArchivo(matriz)).toEqual({ resolucion: "Res. 2706 de 2025", vigencia: "2026-01-01" });
  });
  it("las 9459 filas son válidas, sin repetidas, y se envían en lotes de 500", () => {
    const r = parsearFilasCups(matriz.slice(1), mapeo, { textoOdontologico: "odont" });
    expect(r.errores).toEqual([]);
    expect(r.repetidas).toEqual([]);
    expect(r.validas).toHaveLength(9459);
    expect(r.conCerosCompletados).toBe(0);
    expect(enLotes(r.validas, TAMANO_LOTE_CUPS)).toHaveLength(Math.ceil(9459 / TAMANO_LOTE_CUPS));
    expect(r.validas.some((v) => v.datos.es_odontologico)).toBe(true);
  });
});
