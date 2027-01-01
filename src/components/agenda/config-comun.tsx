"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import type { ResultadoAgenda } from "@/lib/agenda/tipos";
import { conRespuesta } from "@/lib/respuesta";

/** Ejecuta una acción del servidor, muestra el resultado junto al botón y refresca los datos. */
export function useGuardar() {
  const router = useRouter();
  const [pendiente, empezar] = useTransition();
  const [mensaje, setMensaje] = useState<{ tono: "exito" | "peligro"; texto: string } | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  function ejecutar(accion: () => Promise<ResultadoAgenda>, textoOk = "Cambios guardados.", alExito?: () => void, alFallar?: (r: ResultadoAgenda & { ok: false }) => boolean) {
    setMensaje(null);
    empezar(async () => {
      const r = await conRespuesta(accion());
      if (r.ok) {
        setErrores({});
        setMensaje({ tono: "exito", texto: textoOk });
        alExito?.();
        router.refresh();
      } else if (!alFallar?.(r)) {
        // alFallar devuelve true cuando la pantalla muestra el resultado a su manera.
        setErrores(r.errores ?? {});
        setMensaje({ tono: "peligro", texto: r.error });
      }
    });
  }
  return { pendiente, mensaje, errores, ejecutar };
}

export function Seccion({ id, titulo, descripcion, children }: { id: string; titulo: string; descripcion?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-lg border border-linea bg-superficie p-4 shadow-sm md:p-6">
      <h2 id={id} className="text-xl font-bold text-marino-900">{titulo}</h2>
      {descripcion ? <p className="mt-1 max-w-3xl text-base text-tinta-suave">{descripcion}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function Resultado({ mensaje }: { mensaje: { tono: "exito" | "peligro"; texto: string } | null }) {
  return <div aria-live="polite" className="empty:hidden">{mensaje ? <Alert tone={mensaje.tono}>{mensaje.texto}</Alert> : null}</div>;
}
