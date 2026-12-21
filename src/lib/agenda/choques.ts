import type { Bloqueo, Cita, PoliticaSobrecupo } from "./tipos";

/** Estados que ocupan horario (igual que pascaldent.appointment_conflicts). */
export const ESTADOS_QUE_OCUPAN = ["agendada", "confirmada", "en_sala", "en_atencion", "atendida"] as const;

export interface Candidata {
  professionalId: string;
  chairId: string | null;
  /** Milisegundos desde la época (instante UTC). */
  inicio: number;
  fin: number;
  /** Al mover una cita existente: su id, para no chocar consigo misma. */
  excluirId?: string | null;
}

export type Choque =
  | { tipo: "cita_profesional" | "cita_sillon"; id: string; desde: number; hasta: number; cita: Cita }
  | { tipo: "bloqueo"; id: string; desde: number; hasta: number; bloqueo: Bloqueo };

/** Mismas reglas que la función SQL: se cruzan si inicio < fin ajeno y fin > inicio ajeno (contiguas no chocan). */
export function detectarChoques(c: Candidata, citas: readonly Cita[], bloqueos: readonly Bloqueo[]): Choque[] {
  const out: Choque[] = [];
  for (const a of citas) {
    if (a.id === c.excluirId) continue;
    if (!(ESTADOS_QUE_OCUPAN as readonly string[]).includes(a.estado)) continue;
    const desde = Date.parse(a.inicio);
    const hasta = Date.parse(a.fin);
    if (!(desde < c.fin && hasta > c.inicio)) continue;
    if (a.professional_id === c.professionalId) out.push({ tipo: "cita_profesional", id: a.id, desde, hasta, cita: a });
    else if (c.chairId && a.chair_id === c.chairId) out.push({ tipo: "cita_sillon", id: a.id, desde, hasta, cita: a });
  }
  for (const b of bloqueos) {
    if (!b.activo) continue;
    if (b.professional_id !== null && b.professional_id !== c.professionalId) continue;
    const desde = Date.parse(b.inicio);
    const hasta = Date.parse(b.fin);
    if (desde < c.fin && hasta > c.inicio) out.push({ tipo: "bloqueo", id: b.id, desde, hasta, bloqueo: b });
  }
  return out.sort((x, y) => x.desde - y.desde);
}

export type DecisionSobrecupo = "libre" | "preguntar" | "automatico" | "bloqueado";

/** Qué hace la interfaz ante los choques según la política de la clínica. */
export function decidirSobrecupo(politica: PoliticaSobrecupo, choques: readonly Choque[]): DecisionSobrecupo {
  if (!choques.length) return "libre";
  if (politica === "bloquear") return "bloqueado";
  if (politica === "permitir") return "automatico";
  return "preguntar";
}

export interface Nombres {
  profesional: (id: string) => string;
  sillon: (id: string | null) => string;
}

/** Texto del diálogo: «Ya hay una cita de X a esa hora con Dra. Y.» */
export function mensajeChoque(choque: Choque, nombres: Nombres): string {
  if (choque.tipo === "bloqueo") {
    const motivo = choque.bloqueo.motivo?.trim() || choque.bloqueo.tipo;
    return `Ese horario está bloqueado (${motivo}).`;
  }
  const quien = choque.cita.paciente.nombre || "otro paciente";
  if (choque.tipo === "cita_sillon") return `Ya hay una cita de ${quien} a esa hora en ${nombres.sillon(choque.cita.chair_id)}.`;
  return `Ya hay una cita de ${quien} a esa hora con ${nombres.profesional(choque.cita.professional_id)}.`;
}
