"use client";

import { cn } from "@/lib/cn";

/** Pregunta Sí/No con botones grandes (≥ 48 px) aptos para tablet. El estado se ve por forma y texto, no solo por color. */
export function SiNo({ nombre, valor, onChange, disabled }: { nombre: string; valor: boolean | null; onChange: (v: boolean) => void; disabled?: boolean }) {
  const base = "min-h-12 min-w-24 rounded-lg border-2 px-5 text-lg font-bold disabled:cursor-not-allowed disabled:opacity-60";
  return (
    <div role="radiogroup" aria-label={nombre} className="flex gap-2">
      <button type="button" role="radio" aria-checked={valor === true} disabled={disabled} onClick={() => onChange(true)}
        className={cn(base, valor === true ? "border-marino-900 bg-marino-900 text-white" : "border-linea-fuerte bg-superficie text-marino-900 hover:bg-marino-50")}>
        {valor === true ? "✓ Sí" : "Sí"}
      </button>
      <button type="button" role="radio" aria-checked={valor === false} disabled={disabled} onClick={() => onChange(false)}
        className={cn(base, valor === false ? "border-marino-900 bg-marino-100 text-marino-900 ring-2 ring-marino-900" : "border-linea-fuerte bg-superficie text-marino-900 hover:bg-marino-50")}>
        {valor === false ? "✓ No" : "No"}
      </button>
    </div>
  );
}
