import { fechaEnZona, fechaLarga, horaLegibleDe, sumarDias } from "./tiempo";
import type { EstadoCita } from "./tipos";

// Avisos que no impiden guardar: la persona los lee y decide (como los festivos y los cruces de horario).

/** Más lejos que esto casi siempre es un año mal escrito. */
const DIAS_LEJANA = 366;

/** La fecha ya pasó o queda a más de un año. Un turno de hoy nunca avisa: se registra al paciente que ya llegó. */
export function avisoDeFecha(inicio: string, hoy: string, tz: string): string | null {
  const dia = fechaEnZona(inicio, tz);
  const f = fechaLarga(dia, true);
  const larga = f[0].toUpperCase() + f.slice(1);
  if (Date.parse(dia) < Date.parse(hoy)) return `${larga} ya pasó.`;
  if (Date.parse(dia) <= Date.parse(sumarDias(hoy, DIAS_LEJANA))) return null;
  return `${larga} es dentro de más de un año. Revisa que el año esté bien.`;
}

export const avisoInactivo = (nombre: string): string => `${nombre} está como paciente inactivo.`;

export interface CitaCruzada { inicio: string; fin: string; profesional: string }

export const avisoMismoPaciente = (nombre: string, c: CitaCruzada, tz: string): string =>
  `${nombre} ya tiene una cita con ${c.profesional} de ${horaLegibleDe(c.inicio, tz)} a ${horaLegibleDe(c.fin, tz)}`;

/** Estados que solo tienen sentido cuando el día de la cita ya llegó. */
const DEL_DIA: readonly EstadoCita[] = ["en_sala", "en_atencion", "atendida", "no_asistio"];
export const exigeQueLlegueElDia = (estado: EstadoCita): boolean => DEL_DIA.includes(estado);

export function avisoDeEstado(inicio: string, hoy: string, tz: string): string | null {
  const dia = fechaEnZona(inicio, tz);
  return Date.parse(dia) > Date.parse(hoy) ? `Esta cita es para el ${fechaLarga(dia, true)} y ese día no ha llegado.` : null;
}
