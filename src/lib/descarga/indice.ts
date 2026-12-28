import { TIPO_DOCUMENTO_LABEL } from "@/lib/pacientes/constantes";
import type { Apertura, Fila, Tablas } from "./leer";

export const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
export const numero = (v: unknown): number => Number(v ?? 0) || 0;

const HORA = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** «2026-12-26 15:05», hora de Colombia: en Excel se ordena bien como texto. */
export function momento(iso: unknown): string {
  if (!iso) return "";
  const p = Object.fromEntries(HORA.formatToParts(new Date(String(iso))).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

export function agrupar(filas: readonly Fila[] | undefined, clave: string): Map<string, Fila[]> {
  const m = new Map<string, Fila[]>();
  for (const f of filas ?? []) {
    const k = texto(f[clave]);
    const l = m.get(k);
    if (l) l.push(f); else m.set(k, [f]);
  }
  return m;
}
export const porFecha = (a: Fila, b: Fila) => texto(a.created_at).localeCompare(texto(b.created_at));

const COBRABLES = ["aceptado", "en_curso", "terminado"];

/** Búsquedas que comparten el Excel y las historias. */
export function indexar(a: Apertura, t: Tablas) {
  const porId = (tabla: string, id = "id") => new Map((t[tabla] ?? []).map((f) => [texto(f[id]), f]));
  const pacientes = porId("patients"), usuarios = porId("profiles", "user_id"), planes = porId("treatment_plans");
  const pagadoItem = new Map<string, number>(), deudaPlan = new Map<string, number>(), debe = new Map<string, number>(), favor = new Map<string, number>();
  const sumar = (m: Map<string, number>, k: unknown, v: number) => void m.set(texto(k), (m.get(texto(k)) ?? 0) + v);
  for (const x of t.payment_allocations ?? []) if (x.estado === "activa") sumar(pagadoItem, x.item_id, numero(x.monto));
  // La misma regla de la base (_cobro_items): ítems no anulados de presupuestos aceptados, menos lo abonado.
  for (const i of t.treatment_plan_items ?? []) {
    if (i.estado === "anulado" || !COBRABLES.includes(texto(planes.get(texto(i.plan_id))?.estado))) continue;
    const saldo = numero(i.total) - (pagadoItem.get(texto(i.id)) ?? 0);
    sumar(deudaPlan, i.plan_id, saldo);
    sumar(debe, i.patient_id, saldo);
  }
  for (const c of t.credit_ledger ?? []) sumar(favor, c.patient_id, numero(c.monto));
  return {
    pacientes, planes, pagadoItem, deudaPlan, debe, favor, porId,
    usuario: (id: unknown) => (id ? texto(usuarios.get(texto(id))?.full_name) || "Usuario" : ""),
    paciente: (id: unknown) => { const p = pacientes.get(texto(id)); return p ? `${texto(p.apellidos)}, ${texto(p.nombres)}` : ""; },
    documento: (id: unknown) => { const p = pacientes.get(texto(id)); return p ? `${texto(p.tipo_documento)} ${texto(p.numero_documento)}` : ""; },
    tipoDocumento: (v: unknown) => TIPO_DOCUMENTO_LABEL[v as keyof typeof TIPO_DOCUMENTO_LABEL] ?? texto(v),
    municipio: (v: unknown) => (v ? a.municipios[texto(v)] ?? texto(v) : ""),
    medio: (v: unknown) => a.medios[texto(v)] ?? texto(v),
    condicion: (v: unknown) => a.condiciones[texto(v)] ?? texto(v),
    cups: (v: unknown) => a.cups[texto(v)] ?? "",
  };
}
export type Indice = ReturnType<typeof indexar>;
