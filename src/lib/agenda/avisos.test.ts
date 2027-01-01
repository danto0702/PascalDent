import { describe, expect, it } from "vitest";
import { avisoDeEstado, avisoDeFecha, avisoMismoPaciente, exigeQueLlegueElDia } from "./avisos";

const tz = "America/Bogota";
const hoy = "2027-01-01";

describe("avisoDeFecha", () => {
  it("hoy no avisa, aunque la hora ya haya pasado", () => expect(avisoDeFecha("2027-01-01T05:00:00Z", hoy, tz)).toBeNull());
  it("usa el día de la clínica, no el de UTC", () => {
    expect(avisoDeFecha("2027-01-01T04:59:00Z", hoy, tz)).toBe("Jueves 31 de diciembre de 2026 ya pasó.");
    expect(avisoDeFecha("2027-01-02T03:00:00Z", hoy, tz)).toBeNull();
  });
  it("un control a un año no avisa", () => expect(avisoDeFecha("2028-01-01T14:00:00Z", hoy, tz)).toBeNull());
  it("avisa de un año mal escrito", () => {
    expect(avisoDeFecha("2099-02-03T14:00:00Z", hoy, tz)).toContain("Revisa que el año");
    expect(avisoDeFecha("0227-02-03T14:00:00Z", hoy, tz)).toContain("ya pasó");
  });
});

describe("avisoDeEstado", () => {
  it("solo si el día no ha llegado", () => {
    expect(avisoDeEstado("2027-01-01T23:00:00Z", hoy, tz)).toBeNull();
    expect(avisoDeEstado("2026-12-20T23:00:00Z", hoy, tz)).toBeNull();
    expect(avisoDeEstado("2027-02-02T14:00:00Z", hoy, tz)).toBe("Esta cita es para el martes 2 de febrero de 2027 y ese día no ha llegado.");
  });
  it("confirmar o cancelar antes del día es normal", () => {
    expect((["confirmada", "cancelada", "agendada"] as const).some(exigeQueLlegueElDia)).toBe(false);
    expect((["en_sala", "en_atencion", "atendida", "no_asistio"] as const).every(exigeQueLlegueElDia)).toBe(true);
  });
});

it("dice con quién y a qué hora es la otra cita", () =>
  expect(avisoMismoPaciente("Ana Ruiz", { inicio: "2027-02-02T16:00:00Z", fin: "2027-02-02T16:30:00Z", profesional: "Dra. Paz" }, tz)).toBe("Ana Ruiz ya tiene una cita con Dra. Paz de 11:00 a. m. a 11:30 a. m."));
