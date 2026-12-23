"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import type { Hallazgo } from "@/lib/rips/validar";

const ENLACE = "inline-flex min-h-11 items-center text-left font-semibold text-marino-800 underline underline-offset-2";
const PRIMEROS = 8;

/** Lo que encontró la revisión, con un enlace a donde se arregla cada cosa. */
export function LoQueFaltaDocumento({ hallazgos, onLinea }: { hallazgos: Hallazgo[]; onLinea: (id: string) => void }) {
  const [todos, setTodos] = useState(false);
  const rechazos = hallazgos.filter((h) => h.nivel === "rechazo").length;
  const avisos = hallazgos.length - rechazos;
  const irA = (id: string) => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "smooth" });
  const enlace = (h: Hallazgo) => {
    if (h.destino === "ficha" && h.pacienteId) return <a className={ENLACE} href={`/pacientes/${h.pacienteId}?pestana=datos`}>Abrir la ficha</a>;
    if (h.destino === "config") return <a className={ENLACE} href="/configuracion/rips">Ir a Configuración</a>;
    if (h.destino === "encabezado") return <button type="button" className={ENLACE} onClick={() => irA("factura")}>Ver la factura</button>;
    if (h.destino === "paciente" && h.pacienteId) return <button type="button" className={ENLACE} onClick={() => irA(`paciente-${h.pacienteId}`)}>Ver el paciente</button>;
    if (h.destino === "linea" && h.lineaId) return <button type="button" className={ENLACE} onClick={() => { onLinea(h.lineaId!); requestAnimationFrame(() => irA(`linea-${h.lineaId}`)); }}>Editar la atención</button>;
    return null;
  };
  return (
    <section aria-labelledby="t-falta" className="grid gap-3 rounded-lg border border-linea bg-superficie p-4">
      <h2 id="t-falta" className="text-xl font-bold text-marino-900">Lo que falta</h2>
      {!hallazgos.length ? <Alert tone="exito">Todo listo. Ya puedes generar el archivo.</Alert> : (
        <p className="text-base text-tinta-suave">
          {rechazos ? `${rechazos} ${rechazos === 1 ? "cosa impide" : "cosas impiden"} generar.` : "Nada impide generar."}
          {avisos ? ` ${avisos} ${avisos === 1 ? "aviso" : "avisos"} para revisar.` : ""}
        </p>
      )}
      <ul className="divide-y divide-linea">
        {(todos ? hallazgos : hallazgos.slice(0, PRIMEROS)).map((h, i) => (
          <li key={i} className="py-3">
            <p className="flex flex-wrap items-center gap-2"><Badge tone={h.nivel === "rechazo" ? "peligro" : "aviso"}>{h.nivel === "rechazo" ? "Corregir" : "Aviso"}</Badge><span className="text-sm text-tinta-suave">Regla {h.regla}</span></p>
            <p className="mt-1 text-base font-semibold text-tinta">{h.mensaje}</p>
            <p className="text-base text-tinta-suave">{h.arreglo}</p>
            {enlace(h)}
          </li>
        ))}
      </ul>
      {hallazgos.length > PRIMEROS ? <button type="button" className={ENLACE} onClick={() => setTodos(!todos)}>{todos ? "Ver menos" : `Ver las ${hallazgos.length}`}</button> : null}
    </section>
  );
}
