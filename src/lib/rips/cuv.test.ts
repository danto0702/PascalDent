import { describe, expect, it } from "vitest";
import { detectarCuv } from "./cuv";
import { textoPlazo, validarEncabezado } from "./documentos";

const CUV = "a1".repeat(48);
const resp = (x: object) => JSON.stringify({ ResultState: true, NumFactura: "FVE1", CodigoUnicoValidacion: CUV, ...x });

describe("respuesta del validador", () => {
  it("toma el CUV cuando es claro", () => {
    expect(detectarCuv(resp({}), "fve1").cuv).toBe(CUV);
  });
  it("no adivina", () => {
    expect(detectarCuv("no es json", "FVE1").cuv).toBeNull();
    expect(detectarCuv(resp({ ResultState: false }), "FVE1").cuv).toBeNull();
    expect(detectarCuv(resp({}), "OTRA").cuv).toBeNull();
    expect(detectarCuv(resp({ CodigoUnicoValidacion: "No aplica a archivos rechazados" }), "FVE1").cuv).toBeNull();
    expect(detectarCuv(resp({ cuv: "b2".repeat(48) }), "FVE1").cuv).toBeNull();
  });
});

describe("factura y plazo", () => {
  const ok = { branch_id: "00000000-0000-0000-0000-000000000001", num_factura: " FVE1 ", fecha_factura: "2026-12-01", total_factura: "$ 120.000", total_moderador: "0", periodo_desde: "2026-12-01", periodo_hasta: "2026-12-31" };
  it("normaliza los pesos y rechaza lo que no sirve", () => {
    expect(validarEncabezado(ok)).toMatchObject({ ok: true, datos: { num_factura: "FVE1", total_factura: 120000, cobertura_plan: null, agreement_id: null } });
    for (const x of [{ num_factura: "" }, { total_factura: "12,5" }, { fecha_factura: "" }, { periodo_hasta: "2026-11-01" }, { branch_id: "x" }]) {
      expect(validarEncabezado({ ...ok, ...x }).ok).toBe(false);
    }
  });
  it("texto del plazo", () => {
    const d = { estado: "borrador" as const, radicado_en: null, limite_radicacion: "2026-12-31" };
    expect(textoPlazo({ ...d, dias_restantes: 10 }).texto).toBe("Quedan 10 días hábiles");
    expect(textoPlazo({ ...d, dias_restantes: 0 }).tono).toBe("peligro");
    expect(textoPlazo({ ...d, dias_restantes: -1 }).texto).toBe("Plazo vencido hace 1 día hábil");
    expect(textoPlazo({ ...d, dias_restantes: -1, radicado_en: "x" }).texto).toBe("Radicado");
  });
});
