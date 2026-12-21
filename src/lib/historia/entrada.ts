import { esDienteValido, TIPOS_ENTRADA, SUPERFICIES, type CondicionOdonto, type Superficie, type TipoEntrada } from "./odontograma";

export interface NuevaEntrada {
  diente: number;
  superficie: Superficie | null;
  condition_code: string;
  tipo: TipoEntrada;
  cups_codigo?: string | null;
  observacion?: string | null;
}

export type ResultadoEntrada = { ok: true; datos: Required<NuevaEntrada> } | { ok: false; error: string };

/** Reglas de una entrada nueva del odontograma (la base las vuelve a exigir con triggers y restricciones). */
export function validarNuevaEntrada(e: NuevaEntrada, condiciones: readonly CondicionOdonto[], cupsConDatos: boolean): ResultadoEntrada {
  if (!esDienteValido(e.diente)) return { ok: false, error: "Ese diente no existe en la numeración FDI." };
  if (e.superficie !== null && !SUPERFICIES.includes(e.superficie)) return { ok: false, error: "Esa superficie no es válida." };
  if (!TIPOS_ENTRADA.includes(e.tipo)) return { ok: false, error: "Elige el tipo de registro." };
  const c = condiciones.find((x) => x.code === e.condition_code);
  if (!c) return { ok: false, error: "Elige una condición del catálogo." };
  if (c.ambito === "diente" && e.superficie !== null) return { ok: false, error: `«${c.nombre}» se registra en el diente completo, no en una superficie.` };
  if (c.ambito === "superficie" && e.superficie === null) return { ok: false, error: `«${c.nombre}» necesita una superficie.` };
  const cups = (e.cups_codigo ?? "").trim().toUpperCase();
  const lleva = e.tipo === "tratamiento_realizado" || e.tipo === "plan";
  if (cups && !lleva) return { ok: false, error: "El código CUPS solo aplica a tratamientos realizados o planeados." };
  if (cups && !/^[0-9A-Z]{6}$/.test(cups)) return { ok: false, error: "El código CUPS debe tener 6 caracteres." };
  if (e.tipo === "tratamiento_realizado" && !cups && cupsConDatos) return { ok: false, error: "Elige el código CUPS del tratamiento realizado." };
  const obs = (e.observacion ?? "").trim();
  if (obs.length > 1000) return { ok: false, error: "La observación admite hasta 1000 caracteres." };
  return { ok: true, datos: { diente: e.diente, superficie: e.superficie, condition_code: e.condition_code, tipo: e.tipo, cups_codigo: cups || null, observacion: obs || null } };
}

export function validarMotivo(texto: string, etiqueta = "motivo"): string | null {
  const t = texto.trim();
  if (t.length < 5) return `Escribe el ${etiqueta} (mínimo 5 caracteres).`;
  if (t.length > 1000) return `El ${etiqueta} admite hasta 1000 caracteres.`;
  return null;
}

export function validarNota(texto: string): string | null {
  const t = texto.trim();
  if (t.length < 5) return "Escribe la nota aclaratoria (mínimo 5 caracteres).";
  if (t.length > 4000) return "La nota admite hasta 4000 caracteres.";
  return null;
}
