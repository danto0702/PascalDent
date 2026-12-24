import type { BadgeTone } from "@/components/ui/badge";
import type { EstadoItem, EstadoPlan } from "./tipos";

export const ESTADO_PLAN_LABEL: Record<EstadoPlan, string> = {
  borrador: "Borrador",
  presentado: "Presentado",
  aceptado: "Aceptado",
  rechazado: "Rechazado",
  vencido: "Vencido",
  en_curso: "En curso",
  terminado: "Terminado",
  anulado: "Anulado",
};

export const ESTADO_PLAN_TONO: Record<EstadoPlan, BadgeTone> = {
  borrador: "neutro",
  presentado: "info",
  aceptado: "exito",
  rechazado: "peligro",
  vencido: "aviso",
  en_curso: "marino",
  terminado: "exito",
  anulado: "peligro",
};

export const ESTADO_ITEM_LABEL: Record<EstadoItem, string> = { pendiente: "Pendiente", realizado: "Realizado", anulado: "Anulado" };

export const ESTADOS_PLAN: readonly EstadoPlan[] = ["borrador", "presentado", "aceptado", "rechazado", "vencido", "en_curso", "terminado", "anulado"];

/** Espejo de pascaldent.plan_transition_ok(): la base de datos decide; esto solo ofrece los botones que sí pueden funcionar. */
const TRANSICIONES: Record<EstadoPlan, readonly EstadoPlan[]> = {
  borrador: ["presentado", "aceptado", "anulado"],
  presentado: ["borrador", "aceptado", "rechazado", "vencido", "anulado"],
  rechazado: ["borrador", "presentado", "anulado"],
  vencido: ["borrador", "anulado"],
  aceptado: ["en_curso", "terminado", "anulado"],
  en_curso: ["terminado", "anulado"],
  terminado: [],
  anulado: [],
};

export function transicionPosible(de: EstadoPlan, a: EstadoPlan): boolean {
  return TRANSICIONES[de].includes(a);
}

/** Roles (espejo de can_read_budgets / can_write_budgets / can_execute_budgets). */
export const ROLES_LEER_PRESUPUESTOS = ["owner", "admin", "profesional", "recepcion", "auxiliar", "caja"] as const;
export const ROLES_CREAR_PRESUPUESTOS = ["owner", "admin", "profesional", "recepcion", "auxiliar"] as const;
export const ROLES_EJECUTAR_PRESUPUESTOS = ["owner", "admin", "profesional"] as const;
export const ROLES_CATALOGO = ["owner", "admin"] as const;

export interface AccesoPresupuestos {
  puedeLeer: boolean;
  puedeCrear: boolean;
  puedeEjecutar: boolean;
  /** Edita servicios, precios y convenios. */
  puedeCatalogo: boolean;
  convenios: boolean;
}

export function calcularAccesoPresupuestos(rol: string | null | undefined, f: { presupuestos: boolean; convenios: boolean }): AccesoPresupuestos {
  const en = (lista: readonly string[]) => !!rol && lista.includes(rol) && f.presupuestos;
  return {
    puedeLeer: en(ROLES_LEER_PRESUPUESTOS),
    puedeCrear: en(ROLES_CREAR_PRESUPUESTOS),
    puedeEjecutar: en(ROLES_EJECUTAR_PRESUPUESTOS),
    puedeCatalogo: en(ROLES_CATALOGO),
    convenios: f.convenios,
  };
}

export const ESTADOS_EDITABLES: readonly EstadoPlan[] = ["borrador"];
export const ESTADOS_CON_ADICIONALES: readonly EstadoPlan[] = ["aceptado", "en_curso"];
