import type { Rango } from "@/lib/agenda/grilla";
import type { Bloqueo, Cita } from "@/lib/agenda/tipos";

/** Una columna de la grilla: un profesional o sillón (vista Día) o un día (vista Semana). */
export interface Columna {
  clave: string;
  /** Fecha local «YYYY-MM-DD» de lo que se dibuja en la columna. */
  fecha: string;
  titulo: string;
  subtitulo?: string;
  color?: string;
  professionalId: string | null;
  chairId: string | null;
  /** Tramos de atención de la columna (minutos). */
  tramos: Rango[];
  festivo: string | null;
  citas: Cita[];
  bloqueos: Array<{ bloqueo: Bloqueo; inicio: number; fin: number }>;
  /** Enlace del encabezado (en la semana lleva al día). */
  href?: string;
  /** En el celular solo se ve la columna seleccionada. */
  ocultaEnMovil?: boolean;
}

export interface CambioCita {
  cita: Cita;
  inicio: number;
  fin: number;
  columna: Columna;
}
