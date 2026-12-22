/**
 * Nombres de las tablas de referencia del SISPRO que usa PascalDent (los mismos que siembra la migración de RIPS).
 * Aquí NO hay códigos del Ministerio: los códigos solo llegan de los archivos oficiales que carga el super administrador.
 */
export const TABLAS_RIPS = [
  "TipoIdPISIS", "RIPSTipoUsuarioVersion2", "Sexo", "Pais", "Municipio", "ZonaVersion2", "LstSiNo", "ModalidadAtencion", "GrupoServicios",
  "Servicios", "RIPSFinalidadConsultaVersion2", "RIPSCausaExternaVersion2", "RIPSTipoDiagnosticoPrincipalVersion2", "ViaIngresoUsuario",
  "conceptoRecaudo", "TipoNota", "modalidadPago", "coberturaPlan", "CUPSRips",
] as const;

export type TablaRips = (typeof TABLAS_RIPS)[number];

export function tablaRipsDe(nombre: string): TablaRips | null {
  const n = nombre.trim().toLowerCase();
  return TABLAS_RIPS.find((t) => t.toLowerCase() === n) ?? null;
}

/**
 * Largo mínimo del código según el Documento Técnico 1 (Res. 948 de 2026). Solo sirve para AVISAR que un archivo pudo perder
 * ceros a la izquierda; el código nunca se rellena ni se corrige.
 */
export const LARGO_MINIMO_CODIGO: Partial<Record<TablaRips, number>> = {
  RIPSTipoUsuarioVersion2: 2, Pais: 3, Municipio: 5, ZonaVersion2: 2, ModalidadAtencion: 2, GrupoServicios: 2,
  RIPSFinalidadConsultaVersion2: 2, RIPSCausaExternaVersion2: 2, RIPSTipoDiagnosticoPrincipalVersion2: 2, ViaIngresoUsuario: 2, conceptoRecaudo: 2,
};
