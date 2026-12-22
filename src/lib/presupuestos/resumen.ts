import { formatoCop } from "./dinero";
import type { ItemPlan, Plan } from "./tipos";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** «2026-12-22» → «22 de diciembre de 2026» (sin zonas horarias: es una fecha de calendario). */
export function fechaLargaIso(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  if (!m) return "";
  return `${Number(m[3])} de ${MESES[Number(m[2]) - 1]} de ${m[1]}`;
}

export function tituloPlan(p: Pick<Plan, "numero" | "version">): string {
  return `Presupuesto N.º ${p.numero}${p.version > 1 ? ` (versión ${p.version})` : ""}`;
}

export const LETRAS_SUPERFICIE: Record<string, string> = { V: "vestibular", L: "lingual o palatina", M: "mesial", D: "distal", O: "oclusal o incisal" };

/** «Diente 16 · oclusal» o vacío. Es el único dato dental que viaja en el presupuesto (no hay condición ni diagnóstico). */
export function ubicacionItem(i: Pick<ItemPlan, "diente" | "superficie">): string {
  if (!i.diente) return "";
  return `Diente ${i.diente}${i.superficie ? ` · ${LETRAS_SUPERFICIE[i.superficie]}` : ""}`;
}

export function activos<T extends { estado: string }>(items: readonly T[]): T[] {
  return items.filter((i) => i.estado !== "anulado");
}

/**
 * Texto para compartir por WhatsApp (enlace wa.me). Solo lo necesario para el paciente: primer nombre, número, servicios con su
 * valor y el total. Nunca incluye notas, dientes, diagnósticos ni datos clínicos.
 */
export function mensajeWhatsappPlan(d: { clinica: string; paciente: string; plan: Pick<Plan, "numero" | "version" | "total" | "vigencia_hasta" | "convenio_nombre">; items: readonly Pick<ItemPlan, "descripcion" | "cantidad" | "total" | "estado">[] }): string {
  const nombre = d.paciente.trim().split(/\s+/)[0] ?? "";
  const lista = activos(d.items);
  const maximo = 12;
  const lineas = lista.slice(0, maximo).map((i) => `• ${i.descripcion}${i.cantidad > 1 ? ` (x${i.cantidad})` : ""}: ${formatoCop(i.total)}`);
  if (lista.length > maximo) lineas.push(`• y ${lista.length - maximo} más`);
  return [
    `Hola${nombre ? `, ${nombre}` : ""}. Te compartimos tu ${tituloPlan(d.plan).toLowerCase()} de ${d.clinica}.`,
    "",
    ...lineas,
    "",
    `Total: ${formatoCop(d.plan.total)}`,
    ...(d.plan.convenio_nombre ? [`Convenio: ${d.plan.convenio_nombre}`] : []),
    `Vigente hasta el ${fechaLargaIso(d.plan.vigencia_hasta)}.`,
    "Si tienes preguntas, responde este mensaje.",
  ].join("\n");
}

/** Texto del documento que firma el paciente al aceptar (va dentro del PDF de PascalSign). */
export function textoAceptacion(d: { clinica: string; paciente: string; documento: string; plan: Pick<Plan, "numero" | "version" | "total" | "vigencia_hasta" | "convenio_nombre" | "subtotal" | "descuento_total">; items: readonly ItemPlan[] }): string {
  const lista = activos(d.items);
  const lineas = lista.map((i, n) => {
    const ub = ubicacionItem(i);
    const desc = i.descuento_monto > 0 ? `, descuento ${formatoCop(i.descuento_monto)}` : "";
    return `${n + 1}. ${i.descripcion}${ub ? ` (${ub})` : ""} - ${i.cantidad} x ${formatoCop(i.precio_unitario)}${desc} = ${formatoCop(i.total)}`;
  });
  return [
    `Yo, ${d.paciente}, identificado(a) con documento ${d.documento}, acepto el ${tituloPlan(d.plan).toLowerCase()} de ${d.clinica}, con los servicios y valores siguientes:`,
    "",
    ...lineas,
    "",
    `Subtotal: ${formatoCop(d.plan.subtotal)}`,
    ...(d.plan.descuento_total > 0 ? [`Descuentos: ${formatoCop(d.plan.descuento_total)}`] : []),
    `TOTAL A PAGAR: ${formatoCop(d.plan.total)}`,
    ...(d.plan.convenio_nombre ? [`Convenio aplicado: ${d.plan.convenio_nombre}`] : []),
    "",
    `Los valores se mantienen hasta el ${fechaLargaIso(d.plan.vigencia_hasta)}. El presupuesto puede cambiar si el tratamiento cambia; cualquier servicio adicional se informará y se registrará aparte.`,
    "Esta aceptación no es un consentimiento informado: antes de cada procedimiento se firma el consentimiento correspondiente.",
  ].join("\n");
}
