import { espaciosIguales } from "@/lib/espacios";

const ZONA = "America/Bogota";

export function fechaHora(iso: string): string {
  return espaciosIguales(new Intl.DateTimeFormat("es-CO", { timeZone: ZONA, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)));
}

export function soloFecha(iso: string): string {
  return new Intl.DateTimeFormat("es-CO", { timeZone: ZONA, day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
}
