import type { PacienteDatos } from "./constantes";

/** «Pérez Gómez, José Ángel» */
export function nombreLista(p: Pick<PacienteDatos, "nombres" | "apellidos">): string {
  return `${p.apellidos}, ${p.nombres}`;
}

/** «José Ángel Pérez Gómez» */
export function nombreCompleto(p: Pick<PacienteDatos, "nombres" | "apellidos">): string {
  return `${p.nombres} ${p.apellidos}`;
}

/** «1.020.304.050» para cédulas y similares; el resto tal cual. */
export function documentoLegible(numero: string): string {
  return /^\d{7,}$/.test(numero) ? numero.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : numero;
}
