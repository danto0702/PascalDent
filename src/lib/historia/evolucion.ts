import { esDienteValido } from "./odontograma";
import { espaciosPorLlenar } from "./textos";

/** Reglas de una evolución clínica nueva (la base las vuelve a exigir con restricciones y triggers). */

export type FormatoEvolucion = "soap" | "libre";

export interface DiagnosticoEntrada {
  tipo: "principal" | "relacionado";
  cie10_codigo?: string | null;
  descripcion?: string | null;
}

export interface ProcedimientoEntrada {
  cups_codigo?: string | null;
  descripcion?: string | null;
  diente?: number | null;
  cantidad?: number | null;
  observacion?: string | null;
}

export interface EvolucionEntrada {
  formato: FormatoEvolucion;
  subjetivo?: string | null;
  objetivo?: string | null;
  analisis?: string | null;
  plan_manejo?: string | null;
  nota_libre?: string | null;
  diagnosticos: DiagnosticoEntrada[];
  procedimientos: ProcedimientoEntrada[];
}

export interface EvolucionLista {
  formato: FormatoEvolucion;
  subjetivo: string | null;
  objetivo: string | null;
  analisis: string | null;
  plan_manejo: string | null;
  nota_libre: string | null;
  diagnosticos: Array<{ tipo: "principal" | "relacionado"; cie10_codigo: string | null; descripcion: string }>;
  procedimientos: Array<{ cups_codigo: string | null; descripcion: string; diente: number | null; cantidad: number; observacion: string | null }>;
}

export type ResultadoEvolucion = { ok: true; datos: EvolucionLista } | { ok: false; error: string };

const t = (x: string | null | undefined) => (x ?? "").trim();
const CIE10 = /^[A-Z][0-9]{2}[0-9A-Z]{0,2}$/;
const CUPS = /^[0-9A-Z]{6}$/;

export function normalizarCie10(codigo: string | null | undefined): string | null {
  const c = t(codigo).toUpperCase().replace(/\./g, "");
  return c || null;
}

/** K02.1 → «K02.1» para mostrar (el catálogo y los RIPS lo guardan sin punto). */
export function formatoCie10(codigo: string | null | undefined): string {
  const c = normalizarCie10(codigo);
  return c && c.length > 3 ? `${c.slice(0, 3)}.${c.slice(3)}` : (c ?? "");
}

export function validarEvolucion(e: EvolucionEntrada, catalogos: { cie10ConDatos: boolean; cupsConDatos: boolean }): ResultadoEvolucion {
  if (e.formato !== "soap" && e.formato !== "libre") return { ok: false, error: "Elige el formato de la nota." };
  const limite = (x: string | null | undefined, max: number, nombre: string) => (t(x).length > max ? `${nombre}: máximo ${max} caracteres.` : null);
  if (e.formato === "soap") {
    if (![e.subjetivo, e.objetivo, e.analisis, e.plan_manejo].some((x) => t(x))) return { ok: false, error: "Escribe al menos una parte de la nota (subjetivo, objetivo, análisis o plan)." };
    for (const [v, n] of [[e.subjetivo, "Subjetivo"], [e.objetivo, "Objetivo"], [e.analisis, "Análisis"], [e.plan_manejo, "Plan"]] as const) {
      const f = limite(v, 4000, n);
      if (f) return { ok: false, error: f };
    }
  } else {
    if (!t(e.nota_libre)) return { ok: false, error: "Escribe la nota de la evolución." };
    const f = limite(e.nota_libre, 8000, "Nota");
    if (f) return { ok: false, error: f };
  }

  const huecos = espaciosPorLlenar({ formato: e.formato, subjetivo: t(e.subjetivo), objetivo: t(e.objetivo), analisis: t(e.analisis), plan_manejo: t(e.plan_manejo), nota_libre: t(e.nota_libre) });
  if (huecos) return { ok: false, error: `${huecos === 1 ? "Queda 1 espacio" : `Quedan ${huecos} espacios`} «___» sin completar en la nota. Complétalos o bórralos.` };

  const dx = e.diagnosticos.map((d) => ({ tipo: d.tipo, cie10_codigo: normalizarCie10(d.cie10_codigo), descripcion: t(d.descripcion) }));
  if (dx.filter((d) => d.tipo === "principal").length !== 1) return { ok: false, error: "Indica un diagnóstico principal (solo uno)." };
  for (const d of dx) {
    if (d.cie10_codigo && !CIE10.test(d.cie10_codigo)) return { ok: false, error: `El código CIE-10 «${d.cie10_codigo}» no es válido.` };
    if (!d.cie10_codigo && !d.descripcion) return { ok: false, error: "Falta un diagnóstico: elígelo del catálogo CIE-10 o escríbelo." };
    if (!d.cie10_codigo && catalogos.cie10ConDatos) return { ok: false, error: "Elige el diagnóstico del catálogo CIE-10 (busca por código o por nombre)." };
    if (d.descripcion.length > 1000) return { ok: false, error: "La descripción del diagnóstico admite hasta 1000 caracteres." };
  }
  const codigosDx = dx.map((d) => d.cie10_codigo).filter(Boolean);
  if (new Set(codigosDx).size !== codigosDx.length) return { ok: false, error: "Ese diagnóstico ya está en la lista." };
  if (dx.length > 10) return { ok: false, error: "Máximo 10 diagnósticos por evolución." };

  const pr: EvolucionLista["procedimientos"] = [];
  for (const p of e.procedimientos) {
    const cups = t(p.cups_codigo).toUpperCase() || null;
    const descripcion = t(p.descripcion);
    if (cups && !CUPS.test(cups)) return { ok: false, error: "El código CUPS debe tener 6 caracteres." };
    if (!cups && catalogos.cupsConDatos) return { ok: false, error: "Cada procedimiento realizado necesita su código CUPS: búscalo por código o por nombre." };
    if (!cups && !descripcion) return { ok: false, error: "Describe el procedimiento." };
    const diente = p.diente ?? null;
    if (diente !== null && !esDienteValido(diente)) return { ok: false, error: "Ese diente no existe en la numeración FDI." };
    const cantidad = p.cantidad ?? 1;
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 99) return { ok: false, error: "La cantidad debe estar entre 1 y 99." };
    if (t(p.observacion).length > 1000) return { ok: false, error: "La observación del procedimiento admite hasta 1000 caracteres." };
    pr.push({ cups_codigo: cups, descripcion, diente, cantidad, observacion: t(p.observacion) || null });
  }
  if (pr.length > 30) return { ok: false, error: "Máximo 30 procedimientos por evolución." };

  return {
    ok: true,
    datos: {
      formato: e.formato,
      subjetivo: e.formato === "soap" ? t(e.subjetivo) || null : null,
      objetivo: e.formato === "soap" ? t(e.objetivo) || null : null,
      analisis: e.formato === "soap" ? t(e.analisis) || null : null,
      plan_manejo: e.formato === "soap" ? t(e.plan_manejo) || null : null,
      nota_libre: e.formato === "libre" ? t(e.nota_libre) || null : null,
      diagnosticos: dx,
      procedimientos: pr,
    },
  };
}
