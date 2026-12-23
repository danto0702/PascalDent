import type { BadgeTone } from "@/components/ui/badge";
import { fechaLarga, sumarDias } from "./agenda/tiempo";

export type EstadoSuscripcion = "sin_iniciar" | "al_dia" | "por_vencer" | "en_gracia" | "vencida";

export interface Suscripcion {
  clinic_id: string;
  clinica: string;
  estado_clinica: "activa" | "suspendida" | "cancelada";
  plan: string;
  precio_base: number | null;
  incluidos: number;
  precio_adicional: number | null;
  profesionales: number;
  adicionales: number;
  valor_mes: number | null;
  vence: string | null;
  gracia_dias: number;
  dias: number | null;
  estado: EstadoSuscripcion;
}

export interface PagoSuscripcion {
  id: string;
  meses: number;
  desde: string;
  hasta: string;
  plan_nombre: string;
  adicionales: number;
  valor_calculado: number;
  valor: number;
  medio: string;
  referencia: string | null;
  pagado_el: string;
  anulado_at: string | null;
  motivo_anulacion: string | null;
}
export const COLUMNAS_PAGO = "id, meses, desde, hasta, plan_nombre, adicionales, valor_calculado, valor, medio, referencia, pagado_el, anulado_at, motivo_anulacion";

export const ESTADO_SUSCRIPCION: Record<EstadoSuscripcion, { texto: string; tono: BadgeTone }> = {
  sin_iniciar: { texto: "Sin fecha", tono: "neutro" },
  al_dia: { texto: "Al día", tono: "exito" },
  por_vencer: { texto: "Por vencer", tono: "aviso" },
  en_gracia: { texto: "En días de gracia", tono: "aviso" },
  vencida: { texto: "Solo consulta", tono: "peligro" },
};

export const MEDIOS_SUSCRIPCION = { transferencia: "Transferencia", nequi: "Nequi", daviplata: "Daviplata", bre_b: "Bre-B", efectivo: "Efectivo", otro: "Otro" } as const;
export const medioTexto = (m: string): string => MEDIOS_SUSCRIPCION[m as keyof typeof MEDIOS_SUSCRIPCION] ?? m;

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (f: string) => new Date(`${f}T00:00:00Z`);

/** Último día cubierto. Igual que la base: suma los meses (31 ene + 1 mes = fin de feb) y resta un día. */
export function hastaPeriodo(desde: string, meses: number): string {
  const d = utc(desde);
  const dia = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + meses);
  d.setUTCDate(Math.min(dia, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return sumarDias(iso(d), -1);
}

/** Inicio sugerido: el día después del vencimiento, o hoy si no hay fecha. */
export const desdeSugerido = (vence: string | null, hoy: string): string => (vence ? sumarDias(vence, 1) : hoy);

const enDias = (n: number) => (n === 0 ? "hoy" : n === 1 ? "mañana" : `en ${n} días`);

/** Aviso para el dueño o administrador de la clínica. null = nada que avisar. */
export function avisoSuscripcion(s: Pick<Suscripcion, "estado" | "dias" | "vence" | "gracia_dias"> | null): { tono: "aviso" | "peligro"; titulo: string } | null {
  if (!s?.vence || s.dias == null) return null;
  if (s.estado === "por_vencer") return { tono: "aviso", titulo: `La suscripción de PascalDent vence ${enDias(s.dias)}.` };
  if (s.estado === "en_gracia") return { tono: "aviso", titulo: `La suscripción venció el ${fechaLarga(s.vence)}. Tienes plazo hasta el ${fechaLarga(sumarDias(s.vence, s.gracia_dias))}; después quedará en solo consulta.` };
  if (s.estado === "vencida") return { tono: "peligro", titulo: `La suscripción venció el ${fechaLarga(s.vence)}. Tu clínica está en solo consulta: puedes ver e imprimir todo, pero no guardar cambios. Al registrarse el pago, todo vuelve de inmediato.` };
  return null;
}

const ERRORES: Record<string, string> = {
  meses_invalidos: "Elige entre 1 y 24 meses.",
  valor_invalido: "Escribe el valor recibido, sin decimales.",
  fecha_pago: "La fecha del pago no puede ser futura.",
  sin_precio: "El plan de esta clínica no tiene precio. Defínelo en «Planes».",
  periodo_cruzado: "El periodo debe empezar después del vencimiento actual y a menos de un año.",
  motivo_requerido: "Escribe el motivo (mínimo 5 letras).",
  ya_anulado: "Ese pago ya estaba anulado. Actualiza la página.",
  no_es_el_ultimo: "Solo se anula el pago que fijó el vencimiento actual. Si cambiaste la fecha después, ajústala a mano.",
  fecha_vence: "Elige una fecha entre hace un año y dentro de tres años.",
  gracia_invalida: "Los días de gracia van de 0 a 60.",
  texto_largo: "El texto es muy largo (máximo 600 caracteres).",
};
export function errorSuscripcion(e: { code?: string; hint?: string | null }): string {
  if (e.hint && ERRORES[e.hint]) return ERRORES[e.hint];
  if (e.code === "42501") return "No tienes permiso para hacer este cambio. Vuelve a ingresar.";
  return "No pudimos guardar. Inténtalo de nuevo.";
}
