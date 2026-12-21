import { describe, expect, it } from "vitest";
import { configPorDefecto } from "../constantes";
import { mapearEncabezados } from "./encabezados";
import { camposObligatoriosSinColumna, enLotes, interpretarFecha, interpretarSexo, parsearFilas } from "./filas";

const encabezados = ["Tipo de documento", "Número de documento", "Nombres", "Apellidos", "Fecha de nacimiento", "Sexo", "Teléfono móvil", "Correo electrónico", "Autoriza tratamiento de datos"];
const mapeo = mapearEncabezados(encabezados);
const config = configPorDefecto();

describe("parser de filas", () => {
  it("convierte filas válidas y normaliza valores", () => {
    const r = parsearFilas([["Cédula de ciudadanía", "1.020.304.050", "ana maría", "Pérez", "15/03/1990", "Femenino", "300 123 4567", "ANA@Correo.com", "Sí"]], mapeo, config);
    expect(r.errores).toEqual([]);
    expect(r.validas).toHaveLength(1);
    expect(r.validas[0]).toMatchObject({ fila: 2, datos: { tipo_documento: "CC", numero_documento: "1020304050", fecha_nacimiento: "1990-03-15", sexo: "M", telefono_movil: "3001234567", email: "ana@correo.com", consentimiento_datos: true } });
  });

  it("reporta errores por fila con su número y sin detener las demás", () => {
    const r = parsearFilas(
      [
        ["CC", "123", "Ana", "Pérez", "", "", "3001234567", "", ""],
        ["CC", "52123456", "Luis", "Gómez", "", "", "999", "", ""],
        ["CC", "80123456", "Marta", "Ríos", "", "", "3109876543", "", ""],
      ],
      mapeo,
      config,
    );
    expect(r.validas.map((v) => v.fila)).toEqual([4]);
    expect(r.errores.map((e) => e.fila)).toEqual([2, 3]);
    expect(r.errores[0].mensajes[0]).toContain("Número de documento");
    expect(r.errores[1].mensajes[0]).toContain("Teléfono móvil");
  });

  it("omite repetidos dentro del archivo y los reporta", () => {
    const r = parsearFilas(
      [
        ["CC", "52123456", "Ana", "Pérez", "", "", "3001234567", "", ""],
        ["CC", "52.123.456", "Ana", "P.", "", "", "3001234567", "", ""],
      ],
      mapeo,
      config,
    );
    expect(r.validas).toHaveLength(1);
    expect(r.duplicadasEnArchivo).toEqual([{ fila: 3, filaOriginal: 2, tipo_documento: "CC", numero_documento: "52123456" }]);
  });

  it("ignora filas vacías sin contarlas como error", () => {
    const r = parsearFilas([["", "", "", "", "", "", "", "", ""], []], mapeo, config);
    expect(r).toMatchObject({ vacias: 2, validas: [], errores: [] });
  });

  it("usa CC si la columna de tipo no existe y marca un tipo desconocido", () => {
    const sinTipo = mapearEncabezados(["Documento", "Nombres", "Apellidos", "Celular"]);
    expect(parsearFilas([["52123456", "Ana", "Pérez", "3001234567"]], sinTipo, config).validas[0].datos.tipo_documento).toBe("CC");
    const r = parsearFilas([["Licencia", "52123456", "Ana", "Pérez", "", "", "3001234567", "", ""]], mapeo, config);
    expect(r.errores[0].mensajes.join(" ")).toContain("no se reconoce");
  });

  it("entiende el número de serie de fecha de Excel y las fechas ISO", () => {
    expect(interpretarFecha("32947")).toBe("1990-03-15");
    expect(interpretarFecha("1990-03-15")).toBe("1990-03-15");
    expect(interpretarFecha("5/3/1990")).toBe("1990-03-05");
    expect(interpretarFecha("ayer")).toBeNull();
    expect(interpretarFecha("")).toBe("");
  });

  it("interpreta «M» como mujer salvo que el archivo use «F»", () => {
    expect(interpretarSexo("M")).toBe("M");
    expect(interpretarSexo("M", true)).toBe("H");
    expect(interpretarSexo("Masculino")).toBe("H");
    const r = parsearFilas(
      [
        ["CC", "52123456", "Ana", "Pérez", "", "F", "3001234567", "", ""],
        ["CC", "80123456", "Luis", "Gómez", "", "M", "3001234568", "", ""],
      ],
      mapeo,
      config,
    );
    expect(r.validas.map((v) => v.datos.sexo)).toEqual(["M", "H"]);
  });

  it("acepta celdas numéricas (Excel) para documento y teléfono", () => {
    const r = parsearFilas([["CC", 52123456, "Ana", "Pérez", "", "", 3001234567, "", ""]], mapeo, config);
    expect(r.errores).toEqual([]);
    expect(r.validas[0].datos).toMatchObject({ numero_documento: "52123456", telefono_movil: "3001234567" });
  });

  it("detecta columnas obligatorias sin mapear", () => {
    const parcial = mapearEncabezados(["Nombres", "Apellidos"]);
    expect(camposObligatoriosSinColumna(parcial, config)).toEqual(["numero_documento", "telefono_movil"]);
  });

  it("divide en lotes de 500", () => {
    const lotes = enLotes(Array.from({ length: 1203 }, (_, i) => i));
    expect(lotes.map((l) => l.length)).toEqual([500, 500, 203]);
  });
});
