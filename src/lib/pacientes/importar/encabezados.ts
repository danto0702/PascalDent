import type { CampoPaciente } from "../constantes";

/** Columnas que entiende la importación, en el orden de la plantilla. `alias` ya viene normalizado (ver normalizarEncabezado). */
export interface ColumnaImportacion {
  campo: CampoPaciente;
  /** Texto del encabezado en la plantilla. */
  etiqueta: string;
  alias: readonly string[];
  /** Ayuda para la hoja «Instrucciones» de la plantilla. */
  ayuda: string;
}

/** Minúsculas, sin tildes ni signos, con espacios simples: «Número de Documento (C.C.)» → «numero de documento c c». */
export function normalizarEncabezado(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export const COLUMNAS_IMPORTACION: readonly ColumnaImportacion[] = [
  { campo: "tipo_documento", etiqueta: "Tipo de documento", ayuda: "CC, TI, CE, PA, RC, PPT, PEP, MS o AS. Si falta la columna se usa CC.",
    alias: ["tipo de documento", "tipo documento", "tipo doc", "tipo id", "tipo de identificacion", "tipo identificacion", "td"] },
  { campo: "numero_documento", etiqueta: "Número de documento", ayuda: "Obligatorio. Sin puntos ni espacios.",
    alias: ["numero de documento", "numero documento", "documento", "identificacion", "cedula", "nro documento", "no documento", "n documento", "num documento", "numero de identificacion", "id", "cc"] },
  { campo: "nombres", etiqueta: "Nombres", ayuda: "Obligatorio.", alias: ["nombres", "nombre", "nombre del paciente", "primer nombre"] },
  { campo: "apellidos", etiqueta: "Apellidos", ayuda: "Obligatorio.", alias: ["apellidos", "apellido", "primer apellido", "apellidos del paciente"] },
  { campo: "fecha_nacimiento", etiqueta: "Fecha de nacimiento", ayuda: "Día/mes/año (15/03/1990) o año-mes-día (1990-03-15).",
    alias: ["fecha de nacimiento", "fecha nacimiento", "nacimiento", "f nacimiento", "fecha nac", "cumpleanos"] },
  { campo: "sexo", etiqueta: "Sexo", ayuda: "H (hombre), M (mujer) o I (indeterminado). También se entiende masculino y femenino.", alias: ["sexo"] },
  { campo: "genero", etiqueta: "Género", ayuda: "Texto libre, opcional.", alias: ["genero", "identidad de genero"] },
  { campo: "telefono_movil", etiqueta: "Teléfono móvil", ayuda: "Celular de 10 dígitos que empieza por 3.",
    alias: ["telefono movil", "celular", "movil", "telefono celular", "telefono", "tel", "whatsapp", "cel", "numero de celular", "telefono 1"] },
  { campo: "telefono_fijo", etiqueta: "Teléfono fijo", ayuda: "7 dígitos o 10 con indicativo.", alias: ["telefono fijo", "fijo", "telefono residencia", "telefono casa", "telefono 2"] },
  { campo: "email", etiqueta: "Correo electrónico", ayuda: "Opcional.", alias: ["correo electronico", "correo", "email", "e mail", "mail"] },
  { campo: "direccion", etiqueta: "Dirección", ayuda: "Opcional.", alias: ["direccion", "direccion de residencia", "domicilio"] },
  { campo: "municipio_codigo", etiqueta: "Municipio (código DIVIPOLA)", ayuda: "Código de 5 dígitos, por ejemplo 11001 (Bogotá).",
    alias: ["municipio codigo divipola", "municipio", "codigo municipio", "divipola", "codigo divipola", "ciudad", "codigo de municipio"] },
  { campo: "zona", etiqueta: "Zona", ayuda: "U (urbana) o R (rural).", alias: ["zona", "zona de residencia", "zona residencia"] },
  { campo: "eps", etiqueta: "EPS", ayuda: "Opcional.", alias: ["eps", "entidad", "aseguradora", "entidad de salud", "entidad promotora de salud"] },
  { campo: "regimen", etiqueta: "Régimen", ayuda: "Contributivo, subsidiado, especial o particular.", alias: ["regimen", "regimen de salud", "tipo de afiliacion", "tipo de usuario"] },
  { campo: "ocupacion", etiqueta: "Ocupación", ayuda: "Opcional.", alias: ["ocupacion", "profesion", "oficio"] },
  { campo: "acudiente_nombre", etiqueta: "Acudiente", ayuda: "Nombre de quien acompaña (menores o personas dependientes).",
    alias: ["acudiente", "nombre acudiente", "nombre del acudiente", "responsable", "nombre responsable", "nombre del responsable", "acompanante"] },
  { campo: "acudiente_telefono", etiqueta: "Teléfono del acudiente", ayuda: "Celular o fijo.",
    alias: ["telefono del acudiente", "telefono acudiente", "celular acudiente", "celular del acudiente", "telefono responsable", "telefono del responsable"] },
  { campo: "acudiente_parentesco", etiqueta: "Parentesco del acudiente", ayuda: "Madre, padre, hijo, etc.",
    alias: ["parentesco del acudiente", "parentesco acudiente", "parentesco", "parentesco responsable"] },
  { campo: "alertas_medicas", etiqueta: "Alertas médicas", ayuda: "Alergias o condiciones que el equipo debe ver primero.",
    alias: ["alertas medicas", "alerta medica", "alertas", "alergias", "antecedentes", "alertas medicas alergias"] },
  { campo: "observaciones", etiqueta: "Observaciones", ayuda: "Opcional.", alias: ["observaciones", "observacion", "notas", "nota", "comentarios"] },
  { campo: "consentimiento_datos", etiqueta: "Autoriza tratamiento de datos", ayuda: "Sí o No. Solo marca Sí si el paciente ya lo autorizó (Ley 1581).",
    alias: ["autoriza tratamiento de datos", "autorizacion de datos", "autoriza datos", "autorizacion tratamiento de datos", "consentimiento", "habeas data", "tratamiento de datos", "autoriza"] },
];

export type Mapeo = Partial<Record<CampoPaciente, number | null>>;

function contieneComoPalabras(encabezado: string, alias: string): boolean {
  return ` ${encabezado} `.includes(` ${alias} `);
}

/**
 * Asigna cada encabezado del archivo a un campo. Primero coincidencias exactas (con alias);
 * luego, las que contienen un alias como palabras completas, la más específica primero.
 * Cada columna y cada campo se usan una sola vez. Lo que no se reconoce queda en null para el ajuste manual.
 */
export function mapearEncabezados(encabezados: readonly string[]): Mapeo {
  const normalizados = encabezados.map((h) => normalizarEncabezado(String(h ?? "")));
  const mapeo: Mapeo = Object.fromEntries(COLUMNAS_IMPORTACION.map((c) => [c.campo, null]));
  const columnasUsadas = new Set<number>();

  for (const col of COLUMNAS_IMPORTACION) {
    const idx = normalizados.findIndex((h, i) => !columnasUsadas.has(i) && h !== "" && col.alias.includes(h));
    if (idx >= 0) {
      mapeo[col.campo] = idx;
      columnasUsadas.add(idx);
    }
  }

  const candidatos: Array<{ campo: CampoPaciente; idx: number; puntaje: number }> = [];
  for (const col of COLUMNAS_IMPORTACION) {
    if (mapeo[col.campo] !== null) continue;
    normalizados.forEach((h, idx) => {
      if (columnasUsadas.has(idx) || !h) return;
      for (const a of col.alias) if (a.length >= 3 && contieneComoPalabras(h, a)) candidatos.push({ campo: col.campo, idx, puntaje: a.length });
    });
  }
  candidatos.sort((a, b) => b.puntaje - a.puntaje);
  for (const c of candidatos) {
    if (mapeo[c.campo] !== null || columnasUsadas.has(c.idx)) continue;
    mapeo[c.campo] = c.idx;
    columnasUsadas.add(c.idx);
  }
  return mapeo;
}
