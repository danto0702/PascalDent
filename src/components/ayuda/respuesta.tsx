"use client";

import { MessageCircle, MousePointerClick, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { PERSONA, TELEFONO } from "@/lib/ayuda/contacto";
import { alcance, quienes, type Acceso, type Pregunta } from "@/lib/ayuda/preguntas";
import { mostrar } from "@/lib/ayuda/senalar";

/** La salida a una persona. En el computador se puede no tener WhatsApp: por eso también va el número. */
export function EscribirPersona({ variant = "secundario" }: { variant?: "primario" | "secundario" }) {
  return (
    <div className="grid justify-items-start gap-1.5">
      <LinkButton variant={variant} className="px-4" href={PERSONA} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" className="size-5" />Escribirle a una persona</LinkButton>
      <p className="text-base text-tinta-suave">WhatsApp <span className="datos whitespace-nowrap">{TELEFONO}</span>. No mandes datos de pacientes.</p>
    </div>
  );
}

/** Una respuesta según lo que la persona puede hacer: con botones si puede; si no, dice a quién pedírselo. */
export function RespuestaAyuda({ q, acceso, guias, alIr }: { q: Pregunta; acceso: Acceso; guias: readonly string[]; alIr?: () => void }) {
  const a = alcance(q, acceso);
  const ir = q.ir;
  return (
    <div className="grid gap-2">
      {a === "sin_permiso" ? <p className="font-semibold text-marino-900">Tu usuario no hace esto. Pídeselo a: {quienes(q)}.</p> : null}
      {a === "apagada" ? <p className="font-semibold text-marino-900">Tu usuario no tiene encendida esta función. Habla con el dueño de la clínica si la necesitas.</p> : null}
      {q.r.split("\n").map((t) => <p key={t}>{t}</p>)}
      {a === "si" && (ir || (q.guia && guias.includes(q.guia))) ? (
        <div className="mt-1 flex flex-wrap gap-2">
          {ir ? <Button className="px-4" onClick={() => { alIr?.(); mostrar(ir); }}><MousePointerClick aria-hidden="true" className="size-5" />Muéstrame dónde</Button> : null}
          {q.guia && guias.includes(q.guia) ? <LinkButton variant="secundario" className="px-4" href={`/ayuda/${q.guia}`} onClick={alIr}><Play aria-hidden="true" className="size-5" />Ver tutorial</LinkButton> : null}
        </div>
      ) : null}
      {q.contacto && a === "si" ? <div className="mt-1"><EscribirPersona variant={q.id === "persona" ? "primario" : "secundario"} /></div> : null}
    </div>
  );
}
