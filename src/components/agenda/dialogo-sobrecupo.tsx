"use client";

import { TriangleAlert } from "lucide-react";
import { useEffect, useId } from "react";
import { Button } from "@/components/ui/button";

export interface DatosDialogo {
  /** «preguntar»: Sí / Elegir otra hora. «bloqueado»: solo informa. «revisar»: algo no cuadra, pero se puede seguir. */
  modo: "preguntar" | "bloqueado" | "revisar";
  mensajes: string[];
  verbo: "agendar" | "mover";
  /** Solo en «revisar»: la pregunta y los dos botones. */
  textos?: { pregunta: string; si: string; no: string };
  cargando?: boolean;
  onSi: () => void;
  onOtra: () => void;
}

/** Diálogo modal de choque de horario. Sin salida por clic fuera: hay que decidir. */
export function DialogoSobrecupo({ datos }: { datos: DatosDialogo }) {
  const titulo = useId();
  const descripcion = useId();

  useEffect(() => {
    const alt = (e: KeyboardEvent) => {
      if (e.key === "Escape") datos.onOtra();
    };
    window.addEventListener("keydown", alt);
    return () => window.removeEventListener("keydown", alt);
  }, [datos]);

  const [principal, ...resto] = datos.mensajes;
  const titular = datos.modo === "revisar" ? "Revisa antes de seguir" : datos.modo === "preguntar" ? "Ese horario ya está ocupado" : "No se puede usar ese horario";
  const pregunta = datos.modo === "revisar" ? datos.textos?.pregunta : datos.modo === "preguntar" ? `¿${datos.verbo === "mover" ? "Mover" : "Agendar"} como sobrecupo?` : "Esta clínica no permite sobrecupo. Elige otra hora.";
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-marino-950/60 p-4 sm:items-center" role="presentation">
      <div role="alertdialog" aria-modal="true" aria-labelledby={titulo} aria-describedby={descripcion} className="w-full max-w-md rounded-xl border border-aviso-borde bg-superficie p-5 shadow-lg">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-aviso-fondo text-aviso"><TriangleAlert aria-hidden="true" className="size-6" /></span>
          <div>
            <h2 id={titulo} className="text-xl font-bold text-marino-900">{titular}</h2>
            <p id={descripcion} className="mt-1.5 text-base text-tinta">
              {principal} {datos.modo === "revisar" && resto.length ? null : <strong className="font-bold">{pregunta}</strong>}
            </p>
            {datos.modo === "revisar" ? (
              resto.length ? <>{resto.map((m) => <p key={m} className="mt-1.5 text-base text-tinta">{m}</p>)}<p className="mt-1.5 text-base font-bold text-tinta">{pregunta}</p></> : null
            ) : resto.length ? <p className="mt-1 text-sm text-tinta-suave">Además: {resto.join(" ")}</p> : null}
          </div>
        </div>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {datos.modo !== "bloqueado" ? (
            <>
              <Button autoFocus variant="secundario" onClick={datos.onOtra} disabled={datos.cargando}>{datos.textos?.no ?? "Elegir otra hora"}</Button>
              <Button onClick={datos.onSi} loading={datos.cargando} loadingText="Guardando…">{datos.textos?.si ?? "Sí"}</Button>
            </>
          ) : (
            <button autoFocus type="button" onClick={datos.onOtra} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-amarillo-500 bg-amarillo-400 px-5 text-base font-semibold text-marino-900 hover:bg-amarillo-300">Elegir otra hora</button>
          )}
        </div>
      </div>
    </div>
  );
}
