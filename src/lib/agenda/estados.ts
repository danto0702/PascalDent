import type { BadgeTone } from "@/components/ui/badge";
import type { EstadoCita } from "./tipos";

export const ESTADO_LABEL: Record<EstadoCita, string> = {
  agendada: "Agendada",
  confirmada: "Confirmada",
  en_sala: "En sala",
  en_atencion: "En atención",
  atendida: "Atendida",
  no_asistio: "No asistió",
  cancelada: "Cancelada",
  reprogramada: "Reprogramada",
};

export const ESTADO_TONO: Record<EstadoCita, BadgeTone> = {
  agendada: "info",
  confirmada: "exito",
  en_sala: "aviso",
  en_atencion: "marino",
  atendida: "neutro",
  no_asistio: "peligro",
  cancelada: "neutro",
  reprogramada: "neutro",
};

/** Clases del bloque de la cita en la grilla: el color acompaña al texto del estado, nunca lo reemplaza. */
export const ESTADO_BLOQUE: Record<EstadoCita, string> = {
  agendada: "border-info-borde bg-info-fondo text-tinta",
  confirmada: "border-exito-borde bg-exito-fondo text-tinta",
  en_sala: "border-aviso-borde bg-aviso-fondo text-tinta",
  en_atencion: "border-marino-900 bg-marino-100 text-tinta",
  atendida: "border-linea bg-superficie-2 text-tinta-suave",
  no_asistio: "border-peligro-borde bg-peligro-fondo text-tinta",
  cancelada: "border-linea bg-superficie text-tinta-suave line-through",
  reprogramada: "border-linea bg-superficie text-tinta-suave",
};

export type AccionRapida = "confirmar" | "llego" | "atender" | "atendida" | "no_asistio" | "cancelar";

export interface DefAccion {
  id: AccionRapida;
  etiqueta: string;
  destino: EstadoCita;
}

const TODAS: Record<AccionRapida, DefAccion> = {
  confirmar: { id: "confirmar", etiqueta: "Confirmar", destino: "confirmada" },
  llego: { id: "llego", etiqueta: "Llegó", destino: "en_sala" },
  atender: { id: "atender", etiqueta: "Atender", destino: "en_atencion" },
  atendida: { id: "atendida", etiqueta: "Atendida", destino: "atendida" },
  no_asistio: { id: "no_asistio", etiqueta: "No asistió", destino: "no_asistio" },
  cancelar: { id: "cancelar", etiqueta: "Cancelar cita", destino: "cancelada" },
};

/** Acciones rápidas que tienen sentido desde cada estado. */
export function accionesPara(estado: EstadoCita): DefAccion[] {
  switch (estado) {
    case "agendada": return [TODAS.confirmar, TODAS.llego, TODAS.no_asistio, TODAS.cancelar];
    case "confirmada": return [TODAS.llego, TODAS.no_asistio, TODAS.cancelar];
    case "en_sala": return [TODAS.atender, TODAS.no_asistio, TODAS.cancelar];
    case "en_atencion": return [TODAS.atendida];
    default: return [];
  }
}

/** Una cita se puede reprogramar mientras no se haya atendido ni cancelado. */
export function sePuedeMover(estado: EstadoCita): boolean {
  return estado === "agendada" || estado === "confirmada" || estado === "en_sala";
}
