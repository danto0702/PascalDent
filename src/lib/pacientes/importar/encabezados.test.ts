import { describe, expect, it } from "vitest";
import { mapearEncabezados, normalizarEncabezado } from "./encabezados";

describe("encabezados", () => {
  it("normaliza tildes, mayúsculas y signos", () => {
    expect(normalizarEncabezado("  Número de Documento (C.C.) ")).toBe("numero de documento c c");
    expect(normalizarEncabezado("Teléfono_Móvil")).toBe("telefono movil");
  });

  it("mapea los encabezados de la plantilla", () => {
    const m = mapearEncabezados(["Tipo de documento", "Número de documento", "Nombres", "Apellidos", "Fecha de nacimiento", "Sexo", "Teléfono móvil", "Correo electrónico", "Municipio (código DIVIPOLA)", "Autoriza tratamiento de datos"]);
    expect(m).toMatchObject({ tipo_documento: 0, numero_documento: 1, nombres: 2, apellidos: 3, fecha_nacimiento: 4, sexo: 5, telefono_movil: 6, email: 7, municipio_codigo: 8, consentimiento_datos: 9 });
  });

  it("tolera tildes, mayúsculas y variantes comunes", () => {
    const m = mapearEncabezados(["CEDULA", "NOMBRE", "APELLIDO", "CELULAR", "FECHA NACIMIENTO", "E-MAIL", "DIRECCIÓN"]);
    expect(m).toMatchObject({ numero_documento: 0, nombres: 1, apellidos: 2, telefono_movil: 3, fecha_nacimiento: 4, email: 5, direccion: 6 });
    expect(m.tipo_documento).toBeNull();
  });

  it("no confunde el teléfono del acudiente con el del paciente", () => {
    const m = mapearEncabezados(["Documento", "Nombres", "Apellidos", "Teléfono del acudiente", "Teléfono"]);
    expect(m.acudiente_telefono).toBe(3);
    expect(m.telefono_movil).toBe(4);
  });

  it("encuentra por coincidencia parcial y deja en null lo que no reconoce", () => {
    const m = mapearEncabezados(["Número de documento del paciente", "Color favorito", "Nombres"]);
    expect(m.numero_documento).toBe(0);
    expect(m.nombres).toBe(2);
    expect(m.apellidos).toBeNull();
  });

  it("usa cada columna una sola vez", () => {
    const m = mapearEncabezados(["Teléfono"]);
    const usadas = Object.values(m).filter((v) => v !== null);
    expect(usadas).toEqual([0]);
  });
});
