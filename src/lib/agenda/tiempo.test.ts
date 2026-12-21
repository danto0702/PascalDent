import { describe, expect, it } from "vitest";
import { aInstante, diaSemanaISO, diasDeSemana, esFechaValida, fechaEnZona, fechaLarga, horaLegible, horaLegibleDe, lunesDe, minutosDelDia, partesEnZona, sumarDias } from "./tiempo";

const BOG = "America/Bogota";

describe("zonas horarias", () => {
  it("Bogotá es UTC-5 todo el año", () => {
    expect(aInstante("2026-12-22", 9 * 60, BOG).toISOString()).toBe("2026-12-22T14:00:00.000Z");
    expect(aInstante("2026-07-01", 8 * 60, BOG).toISOString()).toBe("2026-07-01T13:00:00.000Z");
  });

  it("la fecha local no es la UTC: 9 p. m. en Bogotá ya es el día siguiente en UTC", () => {
    const i = new Date("2026-12-23T02:30:00Z");
    expect(fechaEnZona(i, BOG)).toBe("2026-12-22");
    expect(minutosDelDia(i, BOG)).toBe(21 * 60 + 30);
    expect(i.toISOString().slice(0, 10)).toBe("2026-12-23");
  });

  it("ida y vuelta: instante → hora local → instante", () => {
    for (const min of [0, 5, 8 * 60, 12 * 60 + 15, 23 * 60 + 55]) {
      expect(minutosDelDia(aInstante("2026-03-23", min, BOG), BOG)).toBe(min);
    }
  });

  it("respeta el horario de verano de otra zona (Nueva York)", () => {
    const NY = "America/New_York";
    expect(aInstante("2026-01-15", 9 * 60, NY).toISOString()).toBe("2026-01-15T14:00:00.000Z"); // UTC-5
    expect(aInstante("2026-07-15", 9 * 60, NY).toISOString()).toBe("2026-07-15T13:00:00.000Z"); // UTC-4
    expect(horaLegibleDe("2026-07-15T13:00:00Z", NY)).toBe("9:00 a. m.");
  });

  it("partes de un instante en la zona", () => {
    expect(partesEnZona("2026-12-31T04:59:00Z", BOG)).toEqual({ anio: 2026, mes: 12, dia: 30, hora: 23, minuto: 59 });
  });

  it("medianoche local se muestra como 0, no 24", () => {
    expect(minutosDelDia("2026-12-22T05:00:00Z", BOG)).toBe(0);
  });
});

describe("fechas locales", () => {
  it("suma días cruzando mes y año", () => {
    expect(sumarDias("2026-12-30", 3)).toBe("2027-01-02");
    expect(sumarDias("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("día de la semana ISO", () => {
    expect(diaSemanaISO("2026-12-21")).toBe(1); // lunes
    expect(diaSemanaISO("2026-12-27")).toBe(7); // domingo
  });
  it("la semana empieza el lunes", () => {
    expect(lunesDe("2026-12-27")).toBe("2026-12-21");
    expect(diasDeSemana("2026-12-23")).toHaveLength(7);
    expect(diasDeSemana("2026-12-23")[0]).toBe("2026-12-21");
    expect(diasDeSemana("2026-12-23")[5]).toBe("2026-12-26");
  });
  it("valida fechas reales", () => {
    expect(esFechaValida("2026-02-29")).toBe(false);
    expect(esFechaValida("2028-02-29")).toBe(true);
    expect(esFechaValida("22/12/2026")).toBe(false);
  });
  it("textos en español", () => {
    expect(fechaLarga("2026-12-22")).toBe("martes 22 de diciembre");
    expect(fechaLarga("2026-12-22", true)).toBe("martes 22 de diciembre de 2026");
    expect(horaLegible(9 * 60)).toBe("9:00 a. m.");
    expect(horaLegible(12 * 60 + 30)).toBe("12:30 p. m.");
    expect(horaLegible(0)).toBe("12:00 a. m.");
    expect(horaLegible(17 * 60 + 5)).toBe("5:05 p. m.");
  });
});
