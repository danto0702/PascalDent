import { diaSemanaISO, sumarDias } from "./tiempo";

/** Domingo de Pascua (algoritmo de Meeus/Jones/Butcher). */
export function domingoDePascua(anio: number): string {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/** Ley Emiliani: si el festivo no cae en lunes, pasa al lunes siguiente. */
export function aLunes(fecha: string): string {
  const w = diaSemanaISO(fecha);
  return w === 1 ? fecha : sumarDias(fecha, 8 - w);
}

export interface Festivo {
  fecha: string;
  nombre: string;
}

/** Festivos de Colombia de un año (Ley 51 de 1983). Coincide con la tabla pascaldent.holidays_co de 2026 y 2027. */
export function festivosColombia(anio: number): Festivo[] {
  const f = (m: number, d: number) => `${anio}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const pascua = domingoDePascua(anio);
  const lista: Festivo[] = [
    { fecha: f(1, 1), nombre: "Año Nuevo" },
    { fecha: aLunes(f(1, 6)), nombre: "Día de los Reyes Magos" },
    { fecha: aLunes(f(3, 19)), nombre: "Día de San José" },
    { fecha: sumarDias(pascua, -3), nombre: "Jueves Santo" },
    { fecha: sumarDias(pascua, -2), nombre: "Viernes Santo" },
    { fecha: f(5, 1), nombre: "Día del Trabajo" },
    { fecha: aLunes(sumarDias(pascua, 39)), nombre: "Ascensión del Señor" },
    { fecha: aLunes(sumarDias(pascua, 60)), nombre: "Corpus Christi" },
    { fecha: aLunes(sumarDias(pascua, 68)), nombre: "Sagrado Corazón de Jesús" },
    { fecha: aLunes(f(6, 29)), nombre: "San Pedro y San Pablo" },
    { fecha: f(7, 20), nombre: "Día de la Independencia" },
    { fecha: f(8, 7), nombre: "Batalla de Boyacá" },
    { fecha: aLunes(f(8, 15)), nombre: "Asunción de la Virgen" },
    { fecha: aLunes(f(10, 12)), nombre: "Día de la Raza" },
    { fecha: aLunes(f(11, 1)), nombre: "Día de Todos los Santos" },
    { fecha: aLunes(f(11, 11)), nombre: "Independencia de Cartagena" },
    { fecha: f(12, 8), nombre: "Inmaculada Concepción" },
    { fecha: f(12, 25), nombre: "Navidad" },
  ];
  return lista.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/** Nombre del festivo de esa fecha local, o null si es un día normal. */
export function nombreFestivo(fecha: string): string | null {
  const anio = Number(fecha.slice(0, 4));
  return festivosColombia(anio).find((x) => x.fecha === fecha)?.nombre ?? null;
}
