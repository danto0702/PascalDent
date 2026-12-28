import { describe, expect, it } from "vitest";
import { calcularAcceso, calcularModulos } from "./acceso";

const todo = { historia_clinica: true, odontograma: true };
const ver = (rol: string | null, f = todo, atiende = false) => calcularAcceso(rol, f, atiende);
describe("acceso a la historia", () => {
  it("recepción y caja no la leen; el asistente lee pero no escribe", () => {
    expect(ver("recepcion", todo)).toEqual({ puedeLeer: false, puedeEscribir: false, odontograma: false });
    expect(ver("caja", todo).puedeLeer).toBe(false);
    expect(ver("asistente", todo)).toEqual({ puedeLeer: true, puedeEscribir: false, odontograma: true });
  });
  it("el administrador entra solo si también atiende; a los demás esa marca no les da nada", () => {
    expect(ver("admin")).toEqual({ puedeLeer: false, puedeEscribir: false, odontograma: false });
    expect(ver("admin", todo, true)).toEqual({ puedeLeer: true, puedeEscribir: true, odontograma: true });
    expect(ver("recepcion", todo, true).puedeLeer).toBe(false);
    expect(calcularModulos("admin", { ...todo, evoluciones: true, recetas: true, consentimientos: true, imagenes: true }, false)).toEqual({ evoluciones: false, recetas: false, consentimientos: false, imagenes: false });
    expect(calcularModulos("asistente", { ...todo, evoluciones: true, recetas: true, consentimientos: true, imagenes: true }, false).imagenes).toBe(true);
  });
  it("el auxiliar integral lee y no escribe", () => {
    expect(ver("auxiliar")).toEqual({ puedeLeer: true, puedeEscribir: false, odontograma: true });
  });
  it("owner y profesional leen y escriben", () => {
    for (const r of ["owner", "profesional"]) expect(ver(r, todo)).toEqual({ puedeLeer: true, puedeEscribir: true, odontograma: true });
  });
  it("sin la feature no hay acceso, ni siquiera para el dueño; sin odontograma solo queda la anamnesis", () => {
    expect(ver("owner", { historia_clinica: false, odontograma: true })).toEqual({ puedeLeer: false, puedeEscribir: false, odontograma: false });
    expect(ver("owner", { historia_clinica: true, odontograma: false })).toEqual({ puedeLeer: true, puedeEscribir: true, odontograma: false });
    expect(ver(null, todo).puedeLeer).toBe(false);
  });
});
