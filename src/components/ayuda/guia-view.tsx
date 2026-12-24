"use client";

import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { terminarGuia } from "@/app/(app)/ayuda/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { Guia } from "@/lib/ayuda/guias";
import { mostrar } from "@/lib/ayuda/senalar";
import { Captura } from "./captura";
import { Flor } from "./flor";

/** Una guía paso a paso. En computador se ven todos los pasos; en celular, uno a la vez. */
export function GuiaView({ guia }: { guia: Guia }) {
  const [i, setI] = useState(0);
  const total = guia.pasos.length;
  const paso = guia.pasos[i];
  const ultimo = i === total - 1;
  // Llegar al último paso cuenta como terminado. Si la red falla no se avisa: solo es el avance.
  useEffect(() => { if (ultimo) terminarGuia(guia.id).catch(() => undefined); }, [ultimo, guia.id]);
  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[21rem_minmax(0,1fr)] lg:gap-8">
      <div className="grid gap-4">
        <ol className="grid gap-1">
          {guia.pasos.map((p, n) => {
            const activo = n === i;
            return (
              <li key={p.titulo} className={activo ? undefined : "max-lg:hidden"}>
                <button type="button" aria-current={activo ? "step" : undefined} onClick={() => setI(n)} className={cn("flex w-full items-start gap-3 rounded-lg p-3 text-left", activo ? "bg-amarillo-100" : "hover:bg-marino-50")}>
                  <span aria-hidden="true" className={cn("datos flex size-9 shrink-0 items-center justify-center rounded-full text-base font-bold", activo ? "bg-marino-900 text-white" : n < i ? "bg-exito-fondo text-exito" : "bg-superficie-2 text-tinta-suave")}>{n < i ? <Check className="size-5" /> : n + 1}</span>
                  <span className="min-w-0 pt-1">
                    <span className="block text-lg font-bold text-marino-900">{p.titulo}</span>
                    {activo ? <span className="mt-1 block text-base text-tinta">{p.texto}</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <p aria-live="polite" className="sr-only">Paso {i + 1} de {total}: {paso.titulo}. {paso.texto}</p>
        <div className="flex items-center gap-2 max-lg:sticky max-lg:top-16 max-lg:z-10 max-lg:-mx-4 max-lg:bg-hueso max-lg:px-4 max-lg:py-2">
          <Button variant="secundario" disabled={i === 0} onClick={() => setI(i - 1)} aria-label="Paso anterior"><ArrowLeft aria-hidden="true" className="size-5" /><span className="max-sm:sr-only">Anterior</span></Button>
          <span className="datos flex-1 text-center text-base text-tinta-suave lg:hidden">{i + 1} de {total}</span>
          {ultimo ? <Button onClick={() => mostrar(guia.ir)}>Hacerlo ahora</Button> : <Button onClick={() => setI(i + 1)}>Siguiente<ArrowRight aria-hidden="true" className="size-5" /></Button>}
        </div>
        {ultimo ? (
          <div role="status" className="superficie-marino flex items-center gap-3 rounded-lg bg-marino-900 py-2 pr-4 pl-2 text-white">
            <Flor pose="celebra" className="size-20 shrink-0" />
            <p className="text-base"><strong className="block text-lg">¡Muy bien, terminaste!</strong>Ya sabes cómo se hace.</p>
          </div>
        ) : null}
      </div>
      <figure>
        <Captura id={paso.captura} tipo="d" alt={`Pantalla de PascalDent: ${paso.titulo}`} className="max-lg:hidden" />
        <Captura id={paso.captura} tipo="m" alt={`Pantalla de PascalDent en el celular: ${paso.titulo}`} className="mx-auto max-w-80 lg:hidden" />
        <figcaption className="mt-3 text-sm text-tinta-suave max-lg:text-center">Clínica y personas inventadas.</figcaption>
      </figure>
    </div>
  );
}
