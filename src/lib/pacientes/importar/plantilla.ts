import type { ConfigCampos } from "../constantes";
import { crearXlsx } from "./archivo";
import { COLUMNAS_IMPORTACION } from "./encabezados";
import { camposObligatoriosSinColumna } from "./filas";

/** Plantilla .xlsx: hoja «Pacientes» con los encabezados y hoja «Instrucciones» con qué escribir en cada columna. */
export function crearPlantilla(config: ConfigCampos): Uint8Array {
  const sinMapear = Object.fromEntries(COLUMNAS_IMPORTACION.map((c) => [c.campo, null]));
  const obligatorias = new Set<string>(camposObligatoriosSinColumna(sinMapear, config));
  return crearXlsx([
    { nombre: "Pacientes", filas: [COLUMNAS_IMPORTACION.map((c) => c.etiqueta)], anchos: COLUMNAS_IMPORTACION.map((c) => Math.max(c.etiqueta.length + 4, 18)) },
    {
      nombre: "Instrucciones",
      anchos: [34, 14, 80],
      filas: [
        ["Columna", "Obligatoria", "Cómo llenarla"],
        ...COLUMNAS_IMPORTACION.map((c) => [c.etiqueta, obligatorias.has(c.campo) ? "Sí" : "No", c.ayuda]),
        ["", "", ""],
        ["Escribe los pacientes en la hoja «Pacientes», una fila por paciente, empezando en la fila 2.", "", ""],
        ["Si un documento ya existe en tu clínica, esa fila se omite y aparece en el informe final.", "", ""],
      ],
    },
  ]);
}
