import { hhmmAMinutos } from "./tiempo";
import type { TramoHorario } from "./tipos";

export interface Rango {
  inicio: number;
  fin: number;
}

export const RANGO_POR_DEFECTO: Rango = { inicio: 8 * 60, fin: 18 * 60 };

/** Une tramos que se tocan o se cruzan y los ordena. */
export function unirTramos(tramos: readonly Rango[]): Rango[] {
  const orden = [...tramos].filter((t) => t.fin > t.inicio).sort((a, b) => a.inicio - b.inicio);
  const out: Rango[] = [];
  for (const t of orden) {
    const ultimo = out[out.length - 1];
    if (ultimo && t.inicio <= ultimo.fin) ultimo.fin = Math.max(ultimo.fin, t.fin);
    else out.push({ ...t });
  }
  return out;
}

/**
 * Tramos de atención de un día de la semana para un profesional.
 * Prioridad: horario propio del profesional (si tiene alguno) → horario de la sede → horario general.
 * Si el profesional tiene horario propio, el día que no aparece en él está cerrado para ese profesional.
 */
export function tramosDelDia(horarios: readonly TramoHorario[], opciones: { diaSemana: number; profesionalId?: string | null; sedeId?: string | null }): Rango[] {
  const { diaSemana, profesionalId = null, sedeId = null } = opciones;
  const propios = profesionalId ? horarios.filter((h) => h.professional_id === profesionalId) : [];
  const delSede = sedeId ? horarios.filter((h) => h.professional_id === null && h.branch_id === sedeId) : [];
  const generales = horarios.filter((h) => h.professional_id === null && h.branch_id === null);
  const base = propios.length ? propios : delSede.length ? delSede : generales;
  return unirTramos(base.filter((h) => h.dia_semana === diaSemana).map((h) => ({ inicio: hhmmAMinutos(h.hora_inicio), fin: hhmmAMinutos(h.hora_fin) })));
}

/**
 * Rango vertical de la grilla: de la hora en punto anterior al primer tramo a la hora en punto posterior al último.
 * Las citas fuera de horario también caben. Sin horarios, usa 8:00 a 18:00.
 */
export function rangoVisible(tramos: readonly Rango[], extra: readonly Rango[] = []): Rango {
  const todos = [...tramos, ...extra].filter((t) => t.fin > t.inicio);
  if (!todos.length) return { ...RANGO_POR_DEFECTO };
  const ini = Math.min(...todos.map((t) => t.inicio));
  const fin = Math.max(...todos.map((t) => t.fin));
  return { inicio: Math.max(0, Math.floor(ini / 60) * 60), fin: Math.min(24 * 60, Math.ceil(fin / 60) * 60) };
}

/** Inicio de cada fila de la grilla (en minutos desde la medianoche). */
export function generarFilas(rango: Rango, intervalo: number): number[] {
  const filas: number[] = [];
  for (let m = rango.inicio; m < rango.fin; m += intervalo) filas.push(m);
  return filas;
}

/** Píxeles por minuto: el intervalo más fino no hace las filas más bajas que ~28 px, y el de 30 min tiene 45 px. */
export function pxPorMinuto(intervalo: number): number {
  return Math.max(1.5, 28 / intervalo);
}

/** Con el dedo, cada espacio mide al menos 44 px. */
const TOQUE = 44;

/** Escala para pantallas táctiles: 44 px por espacio, sin pasar de 3 px por minuto para que el día no se vuelva eterno. */
export function pxPorMinutoTactil(intervalo: number): number {
  return Math.min(3, Math.max(1.5, TOQUE / intervalo));
}

/** Minutos de cada espacio tocable: con intervalos muy finos (5 o 10) se juntan varios hasta llegar a 44 px. La hora exacta se ajusta al agendar. */
export function pasoTactil(intervalo: number): number {
  const px = pxPorMinutoTactil(intervalo);
  let paso = intervalo;
  while (paso * px < TOQUE - 0.01 || (60 % paso && paso < 60)) paso += intervalo;
  return paso;
}

/**
 * Minuto que debe quedar arriba al abrir la agenda para que se vea una cita. `ahora` es null si no se mira el día de hoy.
 * Hoy: la cita en curso o la siguiente, sin perder de vista la hora actual si caben las dos. Si ya no quedan, la última.
 */
export function minutoInicial(citas: readonly Rango[], ahora: number | null, minutosVisibles: number): number {
  const orden = [...citas].sort((a, b) => a.inicio - b.inicio);
  const margen = 10;
  if (ahora === null) return orden.length ? orden[0].inicio - margen : 0;
  const sigue = orden.find((c) => c.fin > ahora) ?? orden.at(-1);
  if (!sigue) return ahora - 60;
  if (sigue.inicio <= ahora) return sigue.inicio - margen;
  return sigue.inicio + 45 - (ahora - margen) <= minutosVisibles - 30 ? ahora - margen : sigue.inicio - margen;
}

export function posicionBloque(inicio: number, fin: number, rango: Rango, pxMin: number): { top: number; height: number } {
  const i = Math.max(inicio, rango.inicio);
  const f = Math.min(fin, rango.fin);
  return { top: (i - rango.inicio) * pxMin, height: Math.max(0, f - i) * pxMin };
}

/** Ajusta una hora al intervalo más cercano. */
export function ajustarAIntervalo(minutos: number, intervalo: number): number {
  return Math.round(minutos / intervalo) * intervalo;
}

/** Minutos desde el inicio del rango que corresponden a una posición vertical. */
export function minutosDesdePosicion(y: number, rango: Rango, pxMin: number): number {
  return rango.inicio + y / pxMin;
}

export function estaEnHorario(minutos: number, tramos: readonly Rango[]): boolean {
  return tramos.some((t) => minutos >= t.inicio && minutos < t.fin);
}

/** Zonas fuera de horario dentro del rango visible (para sombrearlas). */
export function huecosFueraDeHorario(rango: Rango, tramos: readonly Rango[]): Rango[] {
  const out: Rango[] = [];
  let cursor = rango.inicio;
  for (const t of unirTramos(tramos)) {
    if (t.inicio > cursor) out.push({ inicio: cursor, fin: Math.min(t.inicio, rango.fin) });
    cursor = Math.max(cursor, t.fin);
  }
  if (cursor < rango.fin) out.push({ inicio: cursor, fin: rango.fin });
  return out.filter((h) => h.fin > h.inicio);
}

export interface ConCarril<T> {
  item: T;
  carril: number;
  carriles: number;
}

/** Reparte en carriles las citas que se cruzan (sobrecupos) para dibujarlas lado a lado. */
export function distribuirCarriles<T extends Rango>(items: readonly T[]): Array<ConCarril<T>> {
  const orden = [...items].sort((a, b) => a.inicio - b.inicio || a.fin - b.fin);
  const salida: Array<ConCarril<T>> = [];
  let grupo: Array<ConCarril<T>> = [];
  let finGrupo = -Infinity;
  const cerrar = () => {
    const n = Math.max(1, ...grupo.map((g) => g.carril + 1));
    for (const g of grupo) g.carriles = n;
    salida.push(...grupo);
    grupo = [];
  };
  const finCarril: number[] = [];
  for (const item of orden) {
    if (item.inicio >= finGrupo) {
      cerrar();
      finCarril.length = 0;
    }
    let c = finCarril.findIndex((f) => f <= item.inicio);
    if (c === -1) c = finCarril.length;
    finCarril[c] = item.fin;
    grupo.push({ item, carril: c, carriles: 1 });
    finGrupo = Math.max(finGrupo, item.fin);
  }
  cerrar();
  return salida;
}
