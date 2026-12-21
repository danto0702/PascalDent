import { describe, expect, it } from "vitest";
import { calcularAcceso } from "./acceso";

const todo = { historia_clinica: true, odontograma: true };
describe("acceso a la historia", () => {
  it("recepción y caja no la leen; el asistente lee pero no escribe", () => {
    expect(calcularAcceso("recepcion", todo)).toEqual({ puedeLeer: false, puedeEscribir: false, odontograma: false });
    expect(calcularAcceso("caja", todo).puedeLeer).toBe(false);
    expect(calcularAcceso("asistente", todo)).toEqual({ puedeLeer: true, puedeEscribir: false, odontograma: true });
  });
  it("owner, admin y profesional leen y escriben", () => {
    for (const r of ["owner", "admin", "profesional"]) expect(calcularAcceso(r, todo)).toEqual({ puedeLeer: true, puedeEscribir: true, odontograma: true });
  });
  it("sin la feature no hay acceso, ni siquiera para el dueño; sin odontograma solo queda la anamnesis", () => {
    expect(calcularAcceso("owner", { historia_clinica: false, odontograma: true })).toEqual({ puedeLeer: false, puedeEscribir: false, odontograma: false });
    expect(calcularAcceso("owner", { historia_clinica: true, odontograma: false })).toEqual({ puedeLeer: true, puedeEscribir: true, odontograma: false });
    expect(calcularAcceso(null, todo).puedeLeer).toBe(false);
  });
});
