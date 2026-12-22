import { describe, expect, it } from "vitest";
import { fechaLargaIso, mensajeWhatsappPlan, textoAceptacion, tituloPlan, ubicacionItem } from "./resumen";
import type { ItemPlan } from "./tipos";

const plan = { numero: 7, version: 1, total: 230000, vigencia_hasta: "2026-12-31", convenio_nombre: null, subtotal: 240000, descuento_total: 10000 };
const item = (o: Partial<ItemPlan>): ItemPlan => ({ id: "i", plan_id: "p", orden: 1, service_id: "s", descripcion: "Resina", cups_codigo: null, diente: 16, superficie: "O", cantidad: 1, precio_lista: 80000, precio_unitario: 80000, desc_tipo: null, desc_valor: null, bruto: 80000, descuento_monto: 0, total: 80000, estado: "pendiente", estado_motivo: null, realizado_en: null, adicional: false, origen_odontograma_id: null, ...o });

describe("fechaLargaIso", () => {
  it("escribe la fecha en español", () => {
    expect(fechaLargaIso("2026-12-31")).toBe("31 de diciembre de 2026");
    expect(fechaLargaIso("2026-01-05")).toBe("5 de enero de 2026");
    expect(fechaLargaIso(null)).toBe("");
  });
});

describe("tituloPlan / ubicacionItem", () => {
  it("muestra la versión solo si es mayor que 1", () => {
    expect(tituloPlan({ numero: 3, version: 1 })).toBe("Presupuesto N.º 3");
    expect(tituloPlan({ numero: 3, version: 2 })).toBe("Presupuesto N.º 3 (versión 2)");
  });
  it("diente y superficie", () => {
    expect(ubicacionItem({ diente: 16, superficie: "O" })).toBe("Diente 16 · oclusal o incisal");
    expect(ubicacionItem({ diente: null, superficie: null })).toBe("");
  });
});

describe("mensajeWhatsappPlan", () => {
  it("resume servicios y total, sin dientes ni datos clínicos", () => {
    const m = mensajeWhatsappPlan({ clinica: "Clínica Sonrisa", paciente: "Ana María Pérez", plan, items: [item({ descripcion: "Resina", cantidad: 3, total: 230000 }), item({ descripcion: "Quitado", estado: "anulado", total: 5 })] });
    expect(m).toContain("Hola, Ana.");
    expect(m).toContain("• Resina (x3): $ 230.000");
    expect(m).toContain("Total: $ 230.000");
    expect(m).toContain("31 de diciembre de 2026");
    expect(m).not.toMatch(/Quitado|Diente|16|oclusal/);
  });
  it("recorta las listas largas", () => {
    const items = Array.from({ length: 15 }, (_, n) => item({ descripcion: `S${n}`, total: 1 }));
    expect(mensajeWhatsappPlan({ clinica: "C", paciente: "Ana", plan, items })).toContain("• y 3 más");
  });
});

describe("textoAceptacion", () => {
  it("lista cada ítem con su ubicación y el total", () => {
    const t = textoAceptacion({ clinica: "Clínica Sonrisa", paciente: "Ana Pérez", documento: "CC 1.111.111", plan, items: [item({ descuento_monto: 10000, total: 70000 })] });
    expect(t).toContain("1. Resina (Diente 16 · oclusal o incisal) - 1 x $ 80.000, descuento $ 10.000 = $ 70.000");
    expect(t).toContain("TOTAL A PAGAR: $ 230.000");
    expect(t).toContain("no es un consentimiento informado");
  });
});
