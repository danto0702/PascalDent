import { fechaLarga, fechaEnZona, horaLegible, minutosDelDia } from "./tiempo";

export const PLANTILLA_POR_DEFECTO =
  "Hola {nombre}, te recordamos tu cita en {clinica} el {dia} a las {hora} con {profesional}. Responde SÍ para confirmar.";

export const VARIABLES_PLANTILLA = ["nombre", "clinica", "dia", "hora", "profesional"] as const;
export type VariablePlantilla = (typeof VARIABLES_PLANTILLA)[number];

/** Reemplaza {variable}; las variables desconocidas se dejan tal cual para que se noten. */
export function renderPlantilla(plantilla: string, valores: Partial<Record<VariablePlantilla, string>>): string {
  return plantilla.replace(/\{(\w+)\}/g, (todo, k: string) => (k in valores && valores[k as VariablePlantilla] !== undefined ? (valores[k as VariablePlantilla] as string) : todo));
}

/** Variables no válidas escritas en una plantilla (para avisar en la configuración). */
export function variablesDesconocidas(plantilla: string): string[] {
  const vistas = new Set<string>();
  for (const m of plantilla.matchAll(/\{(\w+)\}/g)) if (!(VARIABLES_PLANTILLA as readonly string[]).includes(m[1])) vistas.add(m[1]);
  return [...vistas];
}

/** Celular colombiano de 10 dígitos (3XXXXXXXXX) → 57XXXXXXXXXX. Acepta +57, espacios y guiones. Otro formato → null. */
export function normalizarCelular(telefono: string | null | undefined): string | null {
  const d = (telefono ?? "").replace(/\D/g, "");
  if (/^3\d{9}$/.test(d)) return `57${d}`;
  if (/^573\d{9}$/.test(d)) return d;
  return null;
}

export function urlWhatsapp(telefono: string | null | undefined, mensaje: string): string | null {
  const n = normalizarCelular(telefono);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(mensaje)}` : null;
}

export interface DatosRecordatorio {
  plantilla: string;
  paciente: string;
  clinica: string;
  profesional: string;
  inicio: string;
  tz: string;
}

/** Mensaje del recordatorio de una cita: primer nombre del paciente, día largo y hora en la zona de la clínica. */
export function mensajeRecordatorio(d: DatosRecordatorio): string {
  const primerNombre = d.paciente.trim().split(/\s+/)[0] ?? "";
  return renderPlantilla(d.plantilla, {
    nombre: primerNombre,
    clinica: d.clinica,
    dia: fechaLarga(fechaEnZona(d.inicio, d.tz)),
    hora: horaLegible(minutosDelDia(d.inicio, d.tz)),
    profesional: d.profesional,
  });
}
