export interface FilaProduccion { professional_id: string | null; profesional: string; items: number; valor: number }
export interface FilaServicio { service_id: string; servicio: string; cups: string | null; cantidad: number; valor: number }
export interface FilaCitas { professional_id: string; profesional: string; total: number; atendidas: number; canceladas: number; no_asistio: number; base_inasistencia: number; pct_inasistencia: number | null }
export interface ResumenPresupuestos { creados: number; presentados: number; aceptados: number; rechazados: number; valor_aceptado: number; tasa_aceptacion: number | null }

export type ReporteGestion = "produccion" | "servicios" | "citas" | "presupuestos";
export type DatosGestion =
  | { tipo: "produccion"; filas: FilaProduccion[] }
  | { tipo: "servicios"; filas: FilaServicio[] }
  | { tipo: "citas"; filas: FilaCitas[] }
  | { tipo: "presupuestos"; resumen: ResumenPresupuestos };
