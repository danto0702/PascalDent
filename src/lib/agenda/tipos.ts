/** Tipos de la agenda. Las fechas viajan como ISO (timestamptz) y se interpretan siempre en la zona horaria de la clínica. */

export const ESTADOS_CITA = ["agendada", "confirmada", "en_sala", "en_atencion", "atendida", "no_asistio", "cancelada", "reprogramada"] as const;
export type EstadoCita = (typeof ESTADOS_CITA)[number];

export const POLITICAS_SOBRECUPO = ["preguntar", "permitir", "bloquear"] as const;
export type PoliticaSobrecupo = (typeof POLITICAS_SOBRECUPO)[number];

export const INTERVALOS = [5, 10, 15, 20, 30] as const;
export type Intervalo = (typeof INTERVALOS)[number];

export const TIPOS_BLOQUEO = ["festivo", "vacaciones", "almuerzo", "reunion", "otro"] as const;
export type TipoBloqueo = (typeof TIPOS_BLOQUEO)[number];

export interface ConfigAgenda {
  timezone: string;
  duracion_cita_min: number;
  intervalo_min: number;
  politica_sobrecupo: PoliticaSobrecupo;
  plantilla_whatsapp: string;
}

export interface Profesional {
  id: string;
  nombre: string;
  color: string;
  especialidad: string | null;
  registro_profesional: string | null;
  activo: boolean;
  profile_id: string | null;
}

export interface Sillon {
  id: string;
  name: string;
  branch_id: string;
  activa: boolean;
}

export interface Motivo {
  id: string;
  nombre: string;
  duracion_min: number;
  color: string;
  activo: boolean;
  orden: number;
}

/** Un tramo del horario semanal. dia_semana ISO: 1 = lunes … 7 = domingo. Horas «HH:MM». */
export interface TramoHorario {
  id?: string;
  professional_id: string | null;
  branch_id: string | null;
  dia_semana: number;
  hora_inicio: string;
  hora_fin: string;
}

export interface Bloqueo {
  id: string;
  professional_id: string | null;
  branch_id: string | null;
  inicio: string;
  fin: string;
  tipo: TipoBloqueo;
  motivo: string | null;
  activo: boolean;
}

export interface Cita {
  id: string;
  branch_id: string;
  chair_id: string | null;
  professional_id: string;
  patient_id: string;
  visit_reason_id: string | null;
  inicio: string;
  fin: string;
  estado: EstadoCita;
  notas: string | null;
  sobrecupo: boolean;
  motivo_cancelacion: string | null;
  paciente: { nombre: string; telefono: string | null };
}

export interface PacienteBusqueda {
  id: string;
  nombre: string;
  documento: string;
  telefono: string | null;
}

/** Una cita que queda dentro de un horario que se va a bloquear. */
export interface CitaAfectada { id: string; inicio: string; paciente: string; profesional: string }

/** `avisos`: no se guardó todavía; se muestran y, si la persona sigue adelante, se repite con la confirmación. */
export type ResultadoAgenda<T = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string; errores?: Record<string, string>; avisos?: string[]; citas?: CitaAfectada[]; conflicto?: { tipo: "conflicto" | "bloqueado"; mensaje: string } };
