import { z } from "zod";
import { INTERVALOS, POLITICAS_SOBRECUPO, TIPOS_BLOQUEO } from "./tipos";
import { hhmmAMinutos } from "./tiempo";
import { variablesDesconocidas } from "./whatsapp";

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Identificador no válido.");
const instante = z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Fecha u hora no válida.");
const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Elige un color.");
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora no válida.");

export const esquemaCita = z.object({
  patient_id: uuid,
  professional_id: uuid,
  chair_id: uuid.nullable(),
  visit_reason_id: uuid.nullable(),
  inicio: instante,
  fin: instante,
  notas: z.string().max(2000, "Las notas son demasiado largas.").nullable(),
  sobrecupo: z.boolean(),
}).refine((c) => Date.parse(c.fin) > Date.parse(c.inicio), { message: "La hora de fin debe ser posterior a la de inicio.", path: ["fin"] })
  .refine((c) => Date.parse(c.fin) - Date.parse(c.inicio) <= 12 * 3600_000, { message: "Una cita no puede durar más de 12 horas.", path: ["fin"] });

export const esquemaAjustes = z.object({
  duracion_cita_min: z.number().int().min(5, "Mínimo 5 minutos.").max(480, "Máximo 8 horas."),
  intervalo_min: z.number().refine((n) => (INTERVALOS as readonly number[]).includes(n), "Elige 5, 10, 15, 20 o 30 minutos."),
  politica_sobrecupo: z.enum(POLITICAS_SOBRECUPO),
  plantilla_whatsapp: z.string().trim().min(1, "Escribe el mensaje.").max(1000, "El mensaje es demasiado largo.")
    .refine((t) => variablesDesconocidas(t).length === 0, "Hay variables que no existen. Usa solo {nombre}, {clinica}, {dia}, {hora} y {profesional}."),
});

export const esquemaHorarios = z.object({
  professional_id: uuid.nullable(),
  tramos: z.array(z.object({ dia_semana: z.number().int().min(1).max(7), hora_inicio: hora, hora_fin: hora })).max(70)
    .refine((ts) => ts.every((t) => hhmmAMinutos(t.hora_fin) > hhmmAMinutos(t.hora_inicio)), "La hora de cierre debe ser posterior a la de apertura."),
});

export const esquemaMotivo = z.object({
  id: uuid.nullable(),
  nombre: z.string().trim().min(1, "Escribe el nombre.").max(80, "Máximo 80 caracteres."),
  duracion_min: z.number().int().min(5, "Mínimo 5 minutos.").max(480, "Máximo 8 horas."),
  color: hex,
  activo: z.boolean(),
});

export const esquemaProfesional = z.object({
  id: uuid.nullable(),
  nombre: z.string().trim().min(1, "Escribe el nombre.").max(120, "Máximo 120 caracteres."),
  especialidad: z.string().trim().max(120, "Máximo 120 caracteres.").nullable(),
  /** Registro o tarjeta profesional: sale impreso en recetas, evoluciones y consentimientos. Ausente = no se cambia. */
  registro_profesional: z.string().trim().max(60, "Máximo 60 caracteres.").nullable().optional(),
  color: hex,
  profile_id: uuid.nullable(),
  activo: z.boolean(),
});

export const esquemaBloqueo = z.object({
  professional_id: uuid.nullable(),
  inicio: instante,
  fin: instante,
  tipo: z.enum(TIPOS_BLOQUEO),
  motivo: z.string().trim().max(200, "Máximo 200 caracteres.").nullable(),
}).refine((b) => Date.parse(b.fin) > Date.parse(b.inicio), { message: "El fin debe ser posterior al inicio.", path: ["fin"] });

export const esquemaSillon = z.object({
  id: uuid.nullable(),
  name: z.string().trim().min(1, "Escribe el nombre.").max(60, "Máximo 60 caracteres."),
  activa: z.boolean(),
});

export const COLORES = ["#2A5C91", "#0F766E", "#7A5100", "#6B3FA0", "#A12F29", "#1D6A44", "#B45309", "#475A6E"] as const;

/** Primer error legible de un resultado de zod, por campo. */
export function erroresDe(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of error.issues) out[String(i.path[0] ?? "_")] ??= i.message;
  return out;
}
