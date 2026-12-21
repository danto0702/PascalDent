/** Fechas y horas en la zona horaria de la clínica (nunca la del navegador). Fechas locales: «YYYY-MM-DD». */

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export const ZONA_POR_DEFECTO = "America/Bogota";

const cacheFormato = new Map<string, Intl.DateTimeFormat>();
function formato(tz: string): Intl.DateTimeFormat {
  let f = cacheFormato.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
    cacheFormato.set(tz, f);
  }
  return f;
}

export interface PartesFecha {
  anio: number;
  mes: number;
  dia: number;
  hora: number;
  minuto: number;
}

/** Año, mes, día, hora y minuto de un instante vistos en la zona dada. */
export function partesEnZona(instante: Date | number | string, tz: string): PartesFecha {
  const d = instante instanceof Date ? instante : new Date(instante);
  const p: Record<string, number> = {};
  for (const x of formato(tz).formatToParts(d)) if (x.type !== "literal") p[x.type] = Number(x.value);
  return { anio: p.year, mes: p.month, dia: p.day, hora: p.hour % 24, minuto: p.minute };
}

const dos = (n: number) => String(n).padStart(2, "0");

export function fechaEnZona(instante: Date | number | string, tz: string): string {
  const p = partesEnZona(instante, tz);
  return `${p.anio}-${dos(p.mes)}-${dos(p.dia)}`;
}

/** Minutos transcurridos desde la medianoche local. */
export function minutosDelDia(instante: Date | number | string, tz: string): number {
  const p = partesEnZona(instante, tz);
  return p.hora * 60 + p.minuto;
}

function desfaseMs(ms: number, tz: string): number {
  const p = partesEnZona(ms, tz);
  const comoUtc = Date.UTC(p.anio, p.mes - 1, p.dia, p.hora, p.minuto, 0);
  return comoUtc - Math.floor(ms / 60000) * 60000;
}

export function esFechaValida(fecha: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

/** El instante (UTC) en que el reloj de la zona marca `minutos` desde la medianoche de `fecha`. */
export function aInstante(fecha: string, minutos: number, tz: string): Date {
  const [y, m, d] = fecha.split("-").map(Number);
  const local = Date.UTC(y, m - 1, d, 0, minutos, 0);
  let ms = local - desfaseMs(local, tz);
  ms = local - desfaseMs(ms, tz); // segunda pasada: cambios de horario de verano
  return new Date(ms);
}

export function sumarDias(fecha: string, n: number): string {
  const [y, m, d] = fecha.split("-").map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return `${x.getUTCFullYear()}-${dos(x.getUTCMonth() + 1)}-${dos(x.getUTCDate())}`;
}

/** 1 = lunes … 7 = domingo. */
export function diaSemanaISO(fecha: string): number {
  const [y, m, d] = fecha.split("-").map(Number);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return w === 0 ? 7 : w;
}

export function lunesDe(fecha: string): string {
  return sumarDias(fecha, 1 - diaSemanaISO(fecha));
}

/** Los siete días de la semana (lunes a domingo) que contiene la fecha. */
export function diasDeSemana(fecha: string): string[] {
  const lunes = lunesDe(fecha);
  return Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));
}

export function nombreDia(fecha: string, corto = false): string {
  const [y, m, d] = fecha.split("-").map(Number);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return corto ? DIAS_CORTOS[w] : DIAS[w];
}

export const NOMBRES_DIA_ISO = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

/** «martes 22 de diciembre» (con año si se pide). */
export function fechaLarga(fecha: string, conAnio = false): string {
  const [y, m, d] = fecha.split("-").map(Number);
  return `${nombreDia(fecha)} ${d} de ${MESES[m - 1]}${conAnio ? ` de ${y}` : ""}`;
}

export function fechaCorta(fecha: string): string {
  const [, m, d] = fecha.split("-").map(Number);
  return `${d} ${MESES_CORTOS[m - 1]}`;
}

/** «9:00 a. m.», «12:30 p. m.», «12:00 a. m.». */
export function horaLegible(minutos: number): string {
  const h = Math.floor(minutos / 60) % 24;
  const mi = minutos % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${dos(mi)} ${h < 12 ? "a. m." : "p. m."}`;
}

/** «HH:MM» de 24 horas. */
export function horaCorta(minutos: number): string {
  return `${dos(Math.floor(minutos / 60))}:${dos(minutos % 60)}`;
}

/** «HH:MM» o «HH:MM:SS» → minutos desde la medianoche. */
export function hhmmAMinutos(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}

export function horaLegibleDe(instante: Date | number | string, tz: string): string {
  return horaLegible(minutosDelDia(instante, tz));
}
