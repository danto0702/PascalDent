"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";

export interface Duda { id: string; p: string; r: string }
const POSE = ["", "-saluda", "-celebra"] as const;

/** Muestra de Pascalia con sus respuestas de verdad (las mismas de la ayuda). */
export function Charla({ dudas }: { dudas: readonly Duda[] }) {
  const [i, setI] = useState(0);
  const d = dudas[i];
  return (
    <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-14">
      {/* eslint-disable-next-line @next/next/no-img-element -- ya viene en WebP y a su tamaño */}
      <img key={i} src={`/brand/pascalia-grande${POSE[i % POSE.length]}.webp`} alt="Pascalia, una flor amarilla que sonríe" width={640} height={640} loading="lazy" className="flor-saluda mx-auto w-full max-w-60 lg:max-w-none" />
      <div>
        <h2 id="pascalia-t" className="text-3xl font-bold text-balance text-marino-900 lg:text-[2.75rem] lg:leading-[1.1]">Pascalia responde mientras trabajas</h2>
        <p className="mt-3 max-w-[60ch] text-lg text-tinta">Está en todas las pantallas. Le escribes con tus palabras, te explica y te muestra dónde está el botón. Pruébala:</p>
        <ul className="mt-5 flex flex-wrap gap-2" aria-label="Preguntas de ejemplo">
          {dudas.map((x, n) => (
            <li key={x.id}><button type="button" aria-pressed={n === i} onClick={() => setI(n)} className={cn("min-h-12 rounded-lg border px-4 py-2 text-left text-base font-semibold text-marino-900", n === i ? "border-marino-900 bg-amarillo-400" : "border-linea-fuerte bg-superficie hover:bg-amarillo-50")}>{x.p}</button></li>
          ))}
        </ul>
        <p aria-live="polite" className="mt-5 min-h-36 max-w-[60ch] rounded-lg bg-superficie p-5 text-lg whitespace-pre-line text-tinta shadow-md">{d.r}</p>
      </div>
    </div>
  );
}
