"use client";

import { useId } from "react";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { FDI_LOWER, FDI_UPPER } from "@/lib/fdi";
import { FDI_TEMPORAL_INF, FDI_TEMPORAL_SUP } from "@/lib/historia/odontograma";

export const clasesTextarea = "min-h-24 w-full rounded-lg border border-linea-fuerte bg-superficie px-3.5 py-2 text-base text-tinta hover:border-marino-400";

export function AreaTexto({ etiqueta, valor, onChange, max, filas = 3, ayuda }: { etiqueta: string; valor: string; onChange: (v: string) => void; max: number; filas?: number; ayuda?: string }) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id}>{etiqueta}</Label>
      {ayuda ? <p className="mb-1 text-sm text-tinta-suave">{ayuda}</p> : null}
      <textarea id={id} rows={filas} maxLength={max} value={valor} onChange={(e) => onChange(e.target.value)} className={clasesTextarea} />
    </div>
  );
}

/** Lista de dientes FDI (permanentes y temporales) para elegir uno; vacío = sin diente específico. */
export function SelectDiente({ etiqueta = "Diente (opcional)", valor, onChange }: { etiqueta?: string; valor: number | null; onChange: (d: number | null) => void }) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id}>{etiqueta}</Label>
      <Select id={id} value={valor ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
        <option value="">Sin diente específico</option>
        <optgroup label="Permanentes">{[...FDI_UPPER, ...FDI_LOWER].map((d) => <option key={d} value={d}>Diente {d}</option>)}</optgroup>
        <optgroup label="Temporales">{[...FDI_TEMPORAL_SUP, ...FDI_TEMPORAL_INF].map((d) => <option key={d} value={d}>Diente {d}</option>)}</optgroup>
      </Select>
    </div>
  );
}
