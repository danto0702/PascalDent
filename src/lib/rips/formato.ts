import { espaciosIguales } from "@/lib/espacios";

export const pesos = (n: number): string => `$${Math.round(n).toLocaleString("es-CO")}`;

/** «aaaa-mm-dd» → «5 de may de 2026», sin cambiar de día por la zona horaria. */
export function fechaCorta(f: string): string {
  return new Date(`${f.slice(0, 10)}T12:00:00Z`).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
export const fechaHora = (iso: string): string => espaciosIguales(new Date(iso).toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Bogota" }));
