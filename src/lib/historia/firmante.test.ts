import { describe, expect, it } from "vitest";
import { conLlave } from "@/lib/envio";
import { esMenor } from "@/lib/pacientes/validacion";
import { firmanteDe, firmanteInicial, motivoDeMenor, type PacienteQueFirma } from "./firmante";

const nina: PacienteQueFirma = { nombre: "Ana Ruiz", documento: "1.020.304", menor: true, acudiente: { nombre: "Marta Ruiz", parentesco: "Madre" } };

describe("quién firma", () => {
  it("un menor abre con su representante y los datos del acudiente, sin inventar el documento", () => {
    expect(firmanteInicial(nina)).toMatchObject({ tipo: "representante", nombre: "Marta Ruiz", parentesco: "Madre", documento: "" });
    expect(firmanteInicial({ ...nina, acudiente: null })).toMatchObject({ tipo: "representante", nombre: "" });
    expect(firmanteInicial({ ...nina, menor: false })).toMatchObject({ tipo: "paciente", nombre: "Ana Ruiz", documento: "1.020.304" });
  });
  it("si firma el menor, exige el motivo; en los demás casos no guarda ninguno", () => {
    const f = firmanteDe("paciente", nina);
    expect(motivoDeMenor(f, true).ok).toBe(false);
    expect(motivoDeMenor({ ...f, motivoMenor: "    a    " }, true).ok).toBe(false);
    expect(motivoDeMenor({ ...f, motivoMenor: " Adolescente emancipado " }, true)).toEqual({ ok: true, motivo: "Adolescente emancipado" });
    expect(motivoDeMenor({ ...f, motivoMenor: "sobra este texto" }, false)).toEqual({ ok: true, motivo: null });
    expect(motivoDeMenor(firmanteInicial(nina), true)).toEqual({ ok: true, motivo: null });
  });
  it("la edad se cuenta con el día de Colombia", () => {
    const noche = new Date("2026-06-11T03:00:00Z"); // 10 de junio, 10 p. m. en Bogotá
    expect(esMenor({ fecha_nacimiento: "2008-06-10" }, noche)).toBe(false);
    expect(esMenor({ fecha_nacimiento: "2008-06-11" }, noche)).toBe(true);
    expect(esMenor({ fecha_nacimiento: "2008-02-29" }, new Date("2026-02-28T15:00:00Z"))).toBe(true);
    expect(esMenor({ fecha_nacimiento: null, tipo_documento: "TI" }, noche)).toBe(true);
    expect(esMenor({ fecha_nacimiento: null, tipo_documento: "CC" }, noche)).toBe(false);
  });
});

it("solo manda llaves del largo que acepta la base", () => {
  expect(conLlave({ a: 1 }, "12345678")).toEqual({ a: 1, llave: "12345678" });
  expect(conLlave({ a: 1 }, "corta")).toEqual({ a: 1 });
  expect(conLlave({ a: 1 })).toEqual({ a: 1 });
});
