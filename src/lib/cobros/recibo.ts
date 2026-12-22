import { formatoCop } from "@/lib/presupuestos/dinero";
import type { DatosRecibo, MedioPago } from "./tipos";

export const TEXTO_NO_FACTURA = "Este es un recibo de caja. No reemplaza la factura electrónica.";

export function etiquetaRecibo(numero: number): string {
  return `N.º ${numero}`;
}

export function nombreMedio(code: string, medios: readonly Pick<MedioPago, "code" | "nombre">[]): string {
  return medios.find((m) => m.code === code)?.nombre ?? code.replace(/_/g, " ");
}

/**
 * Texto para compartir el recibo por WhatsApp (enlace wa.me). Solo lo necesario para el paciente: primer nombre, clínica, número,
 * valor, medios y saldo. Nunca servicios, dientes ni nada clínico.
 */
export function mensajeWhatsappRecibo(d: Pick<DatosRecibo, "clinica" | "paciente" | "total" | "medios" | "deuda_despues" | "favor_despues">, numero: number): string {
  const nombre = d.paciente.trim().split(/\s+/)[0] ?? "";
  const medios = d.medios.map((m) => m.nombre).join(" + ");
  return [
    `Hola${nombre ? `, ${nombre}` : ""}. Recibimos tu abono de ${formatoCop(d.total)} en ${d.clinica}.`,
    `Recibo de caja ${etiquetaRecibo(numero)}${medios ? ` · ${medios}` : ""}.`,
    d.deuda_despues > 0 ? `Saldo pendiente: ${formatoCop(d.deuda_despues)}.` : "No tienes saldo pendiente.",
    ...(d.favor_despues > 0 ? [`Saldo a tu favor: ${formatoCop(d.favor_despues)}.`] : []),
    "Gracias por tu pago. Este recibo no reemplaza la factura electrónica.",
  ].join("\n");
}

/** Recordatorio de saldo pendiente (cuentas por cobrar): sin datos clínicos. */
export function mensajeWhatsappRecordatorio(d: { clinica: string; paciente: string; deuda: number; cuotasVencidas: number }): string {
  const nombre = d.paciente.trim().split(/\s+/)[0] ?? "";
  return [
    `Hola${nombre ? `, ${nombre}` : ""}. Te escribimos de ${d.clinica}.`,
    `Tu saldo pendiente es de ${formatoCop(d.deuda)}${d.cuotasVencidas > 0 ? ` y tienes ${d.cuotasVencidas} ${d.cuotasVencidas === 1 ? "cuota vencida" : "cuotas vencidas"}` : ""}.`,
    "Si ya pagaste, ignora este mensaje. Si tienes dudas, responde aquí.",
  ].join("\n");
}
