import { describe, expect, it } from "vitest";
import { esquemaAjustes, esquemaCita, esquemaHorarios, esquemaMotivo } from "./esquemas";

const U = "11111111-1111-4111-8111-111111111111";
const base = { patient_id: U, professional_id: U, chair_id: null, visit_reason_id: null, notas: null, sobrecupo: false };

describe("esquemas de la agenda", () => {
  it("cita válida", () => expect(esquemaCita.safeParse({ ...base, inicio: "2026-12-22T14:00:00Z", fin: "2026-12-22T14:30:00Z" }).success).toBe(true));
  it("fin antes del inicio", () => expect(esquemaCita.safeParse({ ...base, inicio: "2026-12-22T14:30:00Z", fin: "2026-12-22T14:00:00Z" }).success).toBe(false));
  it("más de 12 horas", () => expect(esquemaCita.safeParse({ ...base, inicio: "2026-12-22T14:00:00Z", fin: "2026-12-23T14:00:00Z" }).success).toBe(false));
  it("ajustes: intervalo solo 5, 10, 15, 20 o 30", () => {
    const ok = { duracion_cita_min: 30, intervalo_min: 15, politica_sobrecupo: "preguntar", plantilla_whatsapp: "Hola {nombre}" };
    expect(esquemaAjustes.safeParse(ok).success).toBe(true);
    expect(esquemaAjustes.safeParse({ ...ok, intervalo_min: 25 }).success).toBe(false);
    expect(esquemaAjustes.safeParse({ ...ok, politica_sobrecupo: "siempre" }).success).toBe(false);
    expect(esquemaAjustes.safeParse({ ...ok, plantilla_whatsapp: "Hola {apodo}" }).success).toBe(false);
  });
  it("horarios: cierre posterior a la apertura", () => {
    expect(esquemaHorarios.safeParse({ professional_id: null, tramos: [{ dia_semana: 1, hora_inicio: "08:00", hora_fin: "18:00" }] }).success).toBe(true);
    expect(esquemaHorarios.safeParse({ professional_id: null, tramos: [{ dia_semana: 1, hora_inicio: "18:00", hora_fin: "08:00" }] }).success).toBe(false);
  });
  it("motivo: duración libre de 5 a 480", () => {
    const m = { id: null, nombre: "Cirugía", color: "#2A5C91", activo: true };
    expect(esquemaMotivo.safeParse({ ...m, duracion_min: 90 }).success).toBe(true);
    expect(esquemaMotivo.safeParse({ ...m, duracion_min: 4 }).success).toBe(false);
  });
});
