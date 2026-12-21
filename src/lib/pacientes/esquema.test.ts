import { describe, expect, it } from "vitest";
import { configPorDefecto, resolverConfig } from "./constantes";
import { validarPaciente } from "./esquema";

const base = { tipo_documento: "CC", numero_documento: "1.020.304.050", nombres: "  José  Ángel ", apellidos: "Pérez", telefono_movil: "+57 300 123 4567" };

describe("esquema del paciente", () => {
  it("por defecto exige documento, nombres, apellidos y teléfono móvil", () => {
    const r = validarPaciente({}, configPorDefecto());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errores).sort()).toEqual(["apellidos", "nombres", "telefono_movil", "tipo_documento"]);
  });
  it("normaliza y deja nulos los campos opcionales vacíos", () => {
    const r = validarPaciente(base, configPorDefecto());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.datos).toMatchObject({ numero_documento: "1020304050", nombres: "José Ángel", telefono_movil: "3001234567", email: null, consentimiento_datos: false });
    }
  });
  it("valida documento según el tipo, correo y teléfono", () => {
    const r = validarPaciente({ ...base, tipo_documento: "TI", numero_documento: "123456", email: "mal", telefono_movil: "12345" }, configPorDefecto());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errores).sort()).toEqual(["email", "numero_documento", "telefono_movil"]);
  });
  it("respeta la configuración: un campo oculto no se valida ni se guarda", () => {
    const config = resolverConfig([{ campo: "telefono_movil", visible: false, requerido: false }]);
    const r = validarPaciente({ ...base, telefono_movil: "xx" }, config);
    expect(r.ok).toBe(true);
    if (r.ok) expect("telefono_movil" in r.datos).toBe(false);
  });
  it("un campo opcional puede volverse obligatorio", () => {
    const config = resolverConfig([{ campo: "email", visible: true, requerido: true }]);
    const r = validarPaciente(base, config);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.email).toBeDefined();
  });
  it("los campos fijos no se pueden ocultar", () => {
    const config = resolverConfig([{ campo: "nombres", visible: false, requerido: false }]);
    expect(config.nombres).toEqual({ visible: true, requerido: true });
  });
});
