import { describe, expect, it } from "vitest";
import { fraseEstados, nombreCorto, pendientes, primerosPasos, saludo, sumarDias, vigila, type Resumen } from "./resumen";

const base: Resumen = { fecha: "2026-12-31" };

describe("pendientes", () => {
  it("sin bloques no hay nada que mostrar", () => {
    expect(pendientes(base)).toEqual([]);
    expect(vigila(base)).toBe(false);
  });
  it("solo lista lo que tiene algo pendiente, y «mañana» cruza el año", () => {
    const r: Resumen = {
      ...base,
      agenda: { solo_mias: false, sin_profesional: false, total: 0, por_estado: {}, proximas: [], manana_sin_confirmar: 1 },
      caja: { solo_mi_caja: false, recaudo_hoy: 0, caja_abierta: true, por_verificar: { cantidad: 2, total: 50000 } },
      cartera: { deuda_total: 10, pacientes_con_deuda: 1, cuotas_vencidas: 0, valor_vencido: 0 },
      presupuestos: { esperando_respuesta: 3, por_vencer: 1 },
    };
    expect(pendientes(r).map((p) => [p.clave, p.href])).toEqual([
      ["verificar", "/caja?pestana=verificar"], ["confirmar", "/agenda?fecha=2027-01-01"], ["presupuestos", "/presupuestos?estado=presentado"],
    ]);
    expect(pendientes(r)[0].texto).toBe("2 pagos por verificar");
  });
});

describe("primerosPasos", () => {
  it("muestra solo los pasos que le tocan y marca los hechos", () => {
    expect(primerosPasos({ ...base, pasos: { pacientes: true, citas: false } }).map((p) => [p.clave, p.listo])).toEqual([["pacientes", true], ["citas", false]]);
  });
  it("cuando no falta nada, no aparece", () => {
    expect(primerosPasos({ ...base, pasos: { profesionales: true, servicios: true, pacientes: true, citas: true } })).toEqual([]);
    expect(primerosPasos(base)).toEqual([]);
  });
});

describe("textos", () => {
  it("saluda según la hora y acorta el nombre", () => {
    expect([saludo(8), saludo(13), saludo(20)]).toEqual(["Buenos días", "Buenas tardes", "Buenas noches"]);
    expect(nombreCorto("Dra. Laura Gómez")).toBe("Dra. Laura");
    expect(nombreCorto("Carlos Ruiz")).toBe("Carlos");
    expect(nombreCorto(null)).toBe("");
  });
  it("resume los estados en palabras", () => {
    expect(fraseEstados({ agendada: 1, atendida: 2, no_asistio: 0 })).toBe("2 atendidas · 1 sin confirmar");
    expect(sumarDias("2026-02-28", 1)).toBe("2026-03-01");
  });
});
