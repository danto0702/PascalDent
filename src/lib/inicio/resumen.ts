import type { EstadoCita } from "@/lib/agenda/tipos";
import { formatoCop } from "@/lib/presupuestos/dinero";

/** Lo que devuelve home_summary() (20261222000004_panel_reportes.sql). Un bloque ausente = esa persona no lo ve. */
export interface Resumen {
  fecha: string;
  agenda?: {
    solo_mias: boolean;
    sin_profesional: boolean;
    total: number;
    por_estado: Partial<Record<EstadoCita, number>>;
    proximas: Array<{ id: string; hora: string; paciente: string; profesional: string; motivo: string | null; estado: EstadoCita }>;
    manana_sin_confirmar: number;
  };
  caja?: { solo_mi_caja: boolean; recaudo_hoy: number; caja_abierta: boolean; por_verificar?: { cantidad: number; total: number } };
  cartera?: { deuda_total: number; pacientes_con_deuda: number; cuotas_vencidas: number; valor_vencido: number };
  presupuestos?: { esperando_respuesta: number; por_vencer: number };
  mes?: { desde: string; hasta: string; anterior_desde: string; anterior_hasta: string; recaudo?: number; recaudo_anterior?: number; pacientes_nuevos?: number };
  pasos?: { profesionales?: boolean; servicios?: boolean; pacientes?: boolean; citas?: boolean; membrete?: boolean };
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Suma días a una fecha AAAA-MM-DD (sin zonas horarias de por medio). */
export function sumarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export interface Pendiente {
  clave: "verificar" | "confirmar" | "cuotas" | "presupuestos";
  texto: string;
  detalle: string;
  href: string;
}

/** «Qué necesita atención»: solo lo que de verdad está pendiente, en orden de urgencia. */
export function pendientes(r: Resumen): Pendiente[] {
  const out: Pendiente[] = [];
  const pv = r.caja?.por_verificar;
  if (pv && pv.cantidad > 0) {
    out.push({ clave: "verificar", texto: plural(pv.cantidad, "pago por verificar", "pagos por verificar"), detalle: `${formatoCop(pv.total)}. Revisa que el dinero haya llegado a la cuenta.`, href: "/caja?pestana=verificar" });
  }
  const sin = r.agenda?.manana_sin_confirmar ?? 0;
  if (sin > 0) {
    out.push({ clave: "confirmar", texto: plural(sin, "cita de mañana sin confirmar", "citas de mañana sin confirmar"), detalle: "Escríbeles o llámalos para confirmar.", href: `/agenda?fecha=${sumarDias(r.fecha, 1)}` });
  }
  const c = r.cartera;
  if (c && c.cuotas_vencidas > 0) {
    out.push({ clave: "cuotas", texto: plural(c.cuotas_vencidas, "cuota vencida", "cuotas vencidas"), detalle: `${formatoCop(c.valor_vencido)} sin pagar.`, href: "/caja?pestana=cuentas" });
  }
  const p = r.presupuestos?.por_vencer ?? 0;
  if (p > 0) {
    out.push({ clave: "presupuestos", texto: plural(p, "presupuesto por vencer", "presupuestos por vencer"), detalle: "Vencen en 7 días o menos y el paciente no ha respondido.", href: "/presupuestos?estado=presentado" });
  }
  return out;
}

/** ¿Esta persona tiene algo que vigilar? (si no, no se muestra ni el «todo al día»). */
export function vigila(r: Resumen): boolean {
  return !!(r.caja?.por_verificar || r.agenda || r.cartera || r.presupuestos);
}

export interface Paso {
  clave: keyof NonNullable<Resumen["pasos"]>;
  titulo: string;
  detalle: string;
  href: string;
  /** Guía de Ayuda que lo explica. */
  guia?: string;
  listo: boolean;
}

const PASOS: ReadonlyArray<Omit<Paso, "listo">> = [
  { clave: "profesionales", titulo: "Agrega a los profesionales", detalle: "Quienes atienden. También revisa aquí el horario de la agenda.", href: "/configuracion/agenda" },
  { clave: "servicios", titulo: "Escribe los servicios y sus precios", detalle: "Con ellos se arman los presupuestos.", href: "/configuracion/servicios" },
  { clave: "membrete", titulo: "Sube tu logotipo y tus datos", detalle: "Salen en los recibos, presupuestos, fórmulas e historias.", href: "/configuracion/clinica" },
  { clave: "pacientes", titulo: "Registra el primer paciente", detalle: "También puedes importar tu lista desde Excel.", href: "/pacientes/nuevo", guia: "paciente" },
  { clave: "citas", titulo: "Agenda la primera cita", detalle: "Elige profesional, hora y paciente.", href: "/agenda", guia: "agendar" },
];

/** Primeros pasos de la clínica. Lista vacía cuando ya no falta nada. */
export function primerosPasos(r: Resumen): Paso[] {
  const hechos = r.pasos;
  if (!hechos) return [];
  const lista = PASOS.flatMap((p) => (hechos[p.clave] === undefined ? [] : [{ ...p, listo: hechos[p.clave] === true }]));
  return lista.some((p) => !p.listo) ? lista : [];
}

export function saludo(hora: number): string {
  return hora < 12 ? "Buenos días" : hora < 19 ? "Buenas tardes" : "Buenas noches";
}

/** «Dra. Laura Gómez» → «Dra. Laura»; «Laura Gómez» → «Laura». */
export function nombreCorto(nombre: string | null | undefined): string {
  const partes = (nombre ?? "").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "";
  return partes[0].endsWith(".") && partes[1] ? `${partes[0]} ${partes[1]}` : partes[0];
}

const EN_FRASE: Record<EstadoCita, [string, string]> = {
  atendida: ["atendida", "atendidas"], en_atencion: ["en atención", "en atención"], en_sala: ["en sala", "en sala"], confirmada: ["confirmada", "confirmadas"],
  agendada: ["sin confirmar", "sin confirmar"], no_asistio: ["no asistió", "no asistieron"], cancelada: ["cancelada", "canceladas"], reprogramada: ["reprogramada", "reprogramadas"],
};

/** «2 atendidas · 1 sin confirmar». */
export function fraseEstados(porEstado: NonNullable<Resumen["agenda"]>["por_estado"]): string {
  return (Object.keys(EN_FRASE) as EstadoCita[]).flatMap((e) => {
    const n = porEstado[e] ?? 0;
    return n > 0 ? [plural(n, EN_FRASE[e][0], EN_FRASE[e][1])] : [];
  }).join(" · ");
}
