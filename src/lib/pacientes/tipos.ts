import type { EstadoPaciente, PacienteDatos } from "./constantes";

/** Fila de pascaldent.patients tal como la usa la interfaz. */
export interface PacienteFila extends PacienteDatos {
  id: string;
  clinic_id: string;
  consentimiento_fecha: string | null;
  estado: EstadoPaciente;
  created_at: string;
  updated_at: string;
  /** Texto normalizado para ordenar (columna generada). */
  orden: string;
  /** Datos para RIPS (opcionales; se editan solo con la feature «rips»). */
  tipo_usuario_rips?: string | null;
  pais_residencia?: string | null;
  pais_origen?: string | null;
}

/** Último elemento de la página anterior (paginación por cursor). */
export interface CursorPacientes {
  orden: string;
  id: string;
}

export type FiltroEstado = "activo" | "inactivo" | "todos";

export const TAMANO_PAGINA = 30;

export type ResultadoAccion<T = object> = ({ ok: true } & T) | { ok: false; error: string; errores?: Record<string, string> };

export function filtroEstadoDe(valor: string | string[] | undefined): FiltroEstado {
  const v = Array.isArray(valor) ? valor[0] : valor;
  return v === "inactivo" || v === "todos" ? v : "activo";
}
