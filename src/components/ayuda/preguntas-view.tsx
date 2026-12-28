"use client";

import { ChevronDown, Search } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { buscar } from "@/lib/ayuda/buscar";
import { alcance, PREGUNTAS, TEMAS, type Acceso, type Pregunta } from "@/lib/ayuda/preguntas";
import { preguntarAFlor } from "@/lib/ayuda/senalar";
import { EscribirPersona, RespuestaAyuda } from "./respuesta";

interface Props { acceso: Acceso; guias: readonly string[] }

function Lista({ preguntas, ...p }: Props & { preguntas: readonly Pregunta[] }) {
  return (
    <ul className="divide-y divide-linea overflow-hidden rounded-lg border border-linea-fuerte bg-superficie">
      {preguntas.map((q) => (
        <li key={q.id}>
          <details className="group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2 text-lg font-semibold text-marino-900 hover:bg-amarillo-50 [&::-webkit-details-marker]:hidden">
              <span className="flex-1">{q.p}</span><ChevronDown aria-hidden="true" className="size-5 shrink-0 group-open:rotate-180" />
            </summary>
            <div className="max-w-[68ch] px-4 pb-4 text-base text-tinta"><RespuestaAyuda q={q} {...p} /></div>
          </details>
        </li>
      ))}
    </ul>
  );
}

/** Buscador de Ayuda: al escribir, las respuestas reemplazan a los tutoriales. */
export function BuscadorAyuda({ children, ...p }: Props & { children: React.ReactNode }) {
  const [texto, setTexto] = useState("");
  const t = texto.trim();
  const r = t.length > 2 ? buscar(t) : [];
  const hallazgos = r.filter((x) => x.puntaje >= r[0].puntaje * 0.55).slice(0, 6).map((x) => x.q);
  return (
    <>
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-tinta-suave" />
        <Input type="search" value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={200} aria-label="Buscar en la ayuda" placeholder="Por ejemplo: cambiar una cita" className="min-h-14 pl-11 text-lg" />
      </div>
      <p aria-live="polite" className="sr-only">{t.length > 2 ? `${hallazgos.length} respuestas` : ""}</p>
      {t.length <= 2 ? children : hallazgos.length ? <Lista preguntas={hallazgos} {...p} /> : (
        <div className="grid justify-items-start gap-3">
          <p className="text-lg text-tinta">No encontramos «{t}». Prueba con otras palabras o pregúntale a Pascalia: si no sabe, lo deja anotado para el equipo de PascalDent.</p>
          <Button onClick={() => preguntarAFlor(t)}>Preguntarle a Pascalia</Button>
          <EscribirPersona />
        </div>
      )}
    </>
  );
}

/** Todas las preguntas por tema. Primero las que la persona puede hacer; las apagadas no se muestran. */
export function PreguntasFrecuentes(p: Props) {
  const [tema, setTema] = useState<string>(TEMAS[0]);
  const de = (t: string) => PREGUNTAS.filter((q) => q.tema === t && alcance(q, p.acceso) === "si");
  const temas = TEMAS.filter((t) => de(t).length > 0);
  const actual = temas.find((t) => t === tema) ?? temas[0];
  return (
    <section id="preguntas" aria-labelledby="preguntas-t" className="grid scroll-mt-20 gap-3">
      <h2 id="preguntas-t" className="text-xl font-bold text-marino-900">Preguntas frecuentes</h2>
      <div role="group" aria-label="Temas" className="flex flex-wrap gap-2">
        {temas.map((t) => <Button key={t} variant={t === actual ? "primario" : "secundario"} aria-pressed={t === actual} className="px-4" onClick={() => setTema(t)}>{t}</Button>)}
      </div>
      {actual ? <Lista key={actual} preguntas={de(actual)} {...p} /> : null}
    </section>
  );
}
