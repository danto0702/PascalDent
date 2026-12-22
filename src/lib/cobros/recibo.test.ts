import { describe, expect, it } from "vitest";
import { etiquetaRecibo, mensajeWhatsappRecibo, mensajeWhatsappRecordatorio, nombreMedio, TEXTO_NO_FACTURA } from "./recibo";

const d = {
  clinica: "Clínica Sonrisa", paciente: "Ana María Pérez", total: 40000, deuda_despues: 110000, favor_despues: 0,
  medios: [{ medio: "efectivo", nombre: "Efectivo", monto: 30000, referencia: null }, { medio: "nequi", nombre: "Nequi", monto: 10000, referencia: "NQ1" }],
};

describe("recibo de caja", () => {
  it("dice que no reemplaza la factura electrónica", () => {
    expect(TEXTO_NO_FACTURA).toMatch(/recibo de caja/i);
    expect(TEXTO_NO_FACTURA).toMatch(/no reemplaza la factura electrónica/i);
  });
  it("etiqueta el número", () => expect(etiquetaRecibo(123)).toBe("N.º 123"));
  it("el mensaje de WhatsApp lleva primer nombre, valor, número, medios y saldo", () => {
    const m = mensajeWhatsappRecibo(d, 7);
    expect(m).toContain("Hola, Ana.");
    expect(m).toContain("$ 40.000");
    expect(m).toContain("N.º 7");
    expect(m).toContain("Efectivo + Nequi");
    expect(m).toContain("Saldo pendiente: $ 110.000");
  });
  it("el mensaje no lleva datos clínicos, ni el apellido, ni referencias", () => {
    const m = mensajeWhatsappRecibo({ ...d, medios: d.medios }, 7);
    expect(m).not.toMatch(/Pérez|NQ1|\bdientes?\b|resina|endodoncia|caries|diagn/i);
  });
  it("sin saldo pendiente lo dice; con saldo a favor lo informa", () => {
    expect(mensajeWhatsappRecibo({ ...d, deuda_despues: 0 }, 1)).toContain("No tienes saldo pendiente");
    expect(mensajeWhatsappRecibo({ ...d, favor_despues: 20000 }, 1)).toContain("Saldo a tu favor: $ 20.000");
  });
  it("el recordatorio no lleva datos clínicos", () => {
    const m = mensajeWhatsappRecordatorio({ clinica: "Clínica Sonrisa", paciente: "Luis Gómez", deuda: 50000, cuotasVencidas: 2 });
    expect(m).toContain("Hola, Luis.");
    expect(m).toContain("2 cuotas vencidas");
    expect(m).not.toMatch(/Gómez|\bdientes?\b|tratamiento/i);
  });
  it("nombre del medio: del catálogo o, si falta, el código legible", () => {
    expect(nombreMedio("nequi", [{ code: "nequi", nombre: "Nequi" }])).toBe("Nequi");
    expect(nombreMedio("tarjeta_debito", [])).toBe("tarjeta debito");
  });
});
