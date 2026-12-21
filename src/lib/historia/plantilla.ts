/** Datos que se reemplazan en el texto de un consentimiento. Sin dependencias del servidor: lo usa también la vista previa del navegador. */
export interface DatosPlantilla {
  paciente: string;
  documento: string;
  clinica: string;
  profesional: string;
  /** Fecha ya formateada («5 de marzo de 2026»). */
  fecha: string;
}

/** Reemplaza {{paciente}}, {{documento}}, {{clinica}}, {{profesional}} y {{fecha}}. Lo desconocido queda tal cual. */
export function rellenarPlantilla(cuerpo: string, d: DatosPlantilla): string {
  return cuerpo.replace(/\{\{\s*(paciente|documento|clinica|profesional|fecha)\s*\}\}/g, (_, k: keyof DatosPlantilla) => d[k]);
}
