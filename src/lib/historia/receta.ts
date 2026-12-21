/** Reglas de una receta nueva. Una receta no se edita: se crea otra, o se anula con motivo. */

export interface ItemRecetaEntrada {
  medicamento: string;
  presentacion?: string | null;
  dosis?: string | null;
  frecuencia?: string | null;
  via?: string | null;
  duracion?: string | null;
  cantidad?: string | null;
  indicaciones?: string | null;
}

export interface RecetaEntrada {
  evolution_id?: string | null;
  diagnostico?: string | null;
  indicaciones_generales?: string | null;
  items: ItemRecetaEntrada[];
}

export type ResultadoReceta =
  | { ok: true; datos: { evolution_id: string | null; diagnostico: string | null; indicaciones_generales: string | null; items: Array<Required<ItemRecetaEntrada>> } }
  | { ok: false; error: string };

export const VIAS_RECETA = ["Oral", "Tópica", "Sublingual", "Enjuague bucal", "Intramuscular", "Intravenosa", "Otra"] as const;

const t = (x: string | null | undefined) => (x ?? "").trim();
const UUID = /^[0-9a-f-]{36}$/i;
const LIMITES = { medicamento: 200, presentacion: 200, dosis: 200, frecuencia: 200, via: 100, duracion: 200, cantidad: 100, indicaciones: 1000 } as const;
const ROTULOS: Record<keyof typeof LIMITES, string> = { medicamento: "Medicamento", presentacion: "Presentación", dosis: "Dosis", frecuencia: "Frecuencia", via: "Vía", duracion: "Duración", cantidad: "Cantidad", indicaciones: "Indicaciones" };

export function validarReceta(r: RecetaEntrada): ResultadoReceta {
  if (r.evolution_id && !UUID.test(r.evolution_id)) return { ok: false, error: "La evolución no es válida." };
  if (t(r.diagnostico).length > 500) return { ok: false, error: "El diagnóstico admite hasta 500 caracteres." };
  if (t(r.indicaciones_generales).length > 2000) return { ok: false, error: "Las indicaciones generales admiten hasta 2000 caracteres." };
  const items = r.items.filter((i) => Object.values(i).some((v) => t(v as string)));
  if (!items.length) return { ok: false, error: "Agrega al menos un medicamento." };
  if (items.length > 20) return { ok: false, error: "Máximo 20 medicamentos por receta." };
  const limpios: Array<Required<ItemRecetaEntrada>> = [];
  for (const [n, i] of items.entries()) {
    if (!t(i.medicamento)) return { ok: false, error: `Falta el nombre del medicamento en la fila ${n + 1}.` };
    for (const k of Object.keys(LIMITES) as Array<keyof typeof LIMITES>) {
      if (t(i[k]).length > LIMITES[k]) return { ok: false, error: `${ROTULOS[k]} (fila ${n + 1}): máximo ${LIMITES[k]} caracteres.` };
    }
    limpios.push({ medicamento: t(i.medicamento), presentacion: t(i.presentacion), dosis: t(i.dosis), frecuencia: t(i.frecuencia), via: t(i.via), duracion: t(i.duracion), cantidad: t(i.cantidad), indicaciones: t(i.indicaciones) });
  }
  return { ok: true, datos: { evolution_id: r.evolution_id || null, diagnostico: t(r.diagnostico) || null, indicaciones_generales: t(r.indicaciones_generales) || null, items: limpios } };
}

/** Texto de una línea con lo esencial de un ítem: «Ibuprofeno · Tableta 400 mg · 1 tableta cada 8 horas · Oral · 3 días». */
export function resumenItem(i: { medicamento: string; presentacion?: string | null; dosis?: string | null; frecuencia?: string | null; via?: string | null; duracion?: string | null }): string {
  return [i.medicamento, i.presentacion, [i.dosis, i.frecuencia].filter(Boolean).join(" "), i.via, i.duracion].filter((x) => x && String(x).trim()).join(" · ");
}
