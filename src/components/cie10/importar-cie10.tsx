"use client";

import { Upload } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { cargarLoteCie10, terminarCargaCie10 } from "@/app/admin/cie10/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { camposCie10Faltantes, COLUMNAS_CIE10, enLotes, mapearEncabezadosCie10, parsearFilasCie10, TAMANO_LOTE_CIE10 } from "@/lib/cie10/importar";
import { leerArchivo } from "@/lib/pacientes/importar/archivo";
import { conRespuesta, MS_LOTE } from "@/lib/respuesta";

type Paso = "archivo" | "vista" | "cargando" | "listo";

/** Carga del catálogo CIE-10 desde la Tabla de Referencia del SISPRO (CSV), en lotes de 500. */
export function ImportarCie10() {
  const id = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const [paso, setPaso] = useState<Paso>("archivo");
  const [leyendo, setLeyendo] = useState(false);
  const [nombre, setNombre] = useState("");
  const [matriz, setMatriz] = useState<string[][]>([]);
  const [error, setError] = useState<string | null>(null);
  const [progreso, setProgreso] = useState({ hecho: 0, total: 0 });
  const siguiente = useRef(0);

  const mapeo = useMemo(() => mapearEncabezadosCie10(matriz[0] ?? []), [matriz]);
  const faltan = camposCie10Faltantes(mapeo);
  const parseo = useMemo(() => (matriz.length && !faltan.length ? parsearFilasCie10(matriz.slice(1), mapeo) : null), [matriz, mapeo, faltan.length]);
  const validas = parseo?.validas.map((v) => v.datos) ?? [];

  async function alElegir(archivo: File | undefined) {
    if (!archivo) return;
    setError(null);
    setLeyendo(true);
    try {
      const filas = await leerArchivo(archivo);
      if (filas.length < 2) throw new Error("El archivo no tiene datos. La primera fila debe tener los encabezados.");
      setMatriz(filas);
      setNombre(archivo.name);
      setPaso("vista");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos leer el archivo.");
    } finally {
      setLeyendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  async function cargar() {
    setError(null);
    setPaso("cargando");
    const lotes = enLotes(validas, TAMANO_LOTE_CIE10);
    setProgreso({ hecho: siguiente.current, total: lotes.length });
    for (let i = siguiente.current; i < lotes.length; i++) {
      const r = await conRespuesta(cargarLoteCie10(lotes[i]), MS_LOTE, "Se perdió la conexión o el servidor no respondió. Puedes reintentar: lo ya cargado no se repite.");
      if (!r.ok) return setError(r.error);
      siguiente.current = i + 1;
      setProgreso({ hecho: i + 1, total: lotes.length });
    }
    // Solo refresca la página: si no responde, lo cargado ya quedó guardado.
    await conRespuesta(terminarCargaCie10().then(() => ({ ok: true as const })));
    setPaso("listo");
  }

  function reiniciar() {
    setPaso("archivo");
    setMatriz([]);
    setNombre("");
    setError(null);
    siguiente.current = 0;
  }

  return (
    <section aria-labelledby="importar-cie10" className="grid gap-4 rounded-lg border border-linea bg-superficie p-5">
      <h2 id="importar-cie10" className="text-xl font-bold text-marino-900">Cargar el catálogo CIE-10</h2>

      {paso === "archivo" ? (
        <div className="grid gap-4">
          <p className="text-base text-tinta-suave">
            Sube la Tabla de Referencia CIE-10 del SISPRO en CSV, con exactamente estas columnas: <span className="datos">{COLUMNAS_CIE10.join(", ")}</span>.
            Se carga en lotes de {TAMANO_LOTE_CIE10}; si se corta, puedes reintentar sin duplicar. Volver a cargar el archivo actualiza los códigos existentes; nunca borra.
          </p>
          <div>
            <input ref={entrada} id={`${id}-archivo`} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void alElegir(e.target.files?.[0])} />
            <label htmlFor={`${id}-archivo`} className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-marino-400 bg-marino-50/50 p-5 text-center hover:bg-marino-50 has-[:focus-visible]:outline">
              <Upload aria-hidden="true" className="size-8 text-marino-700" />
              <span className="text-base font-semibold text-marino-900">{leyendo ? "Leyendo el archivo…" : "Elegir archivo .csv"}</span>
              <span className="text-sm text-tinta-suave">Hasta 10 MB</span>
            </label>
          </div>
          {error ? <Alert tone="peligro">{error}</Alert> : null}
        </div>
      ) : null}

      {paso === "vista" ? (
        <div className="grid gap-4">
          <p className="text-base text-tinta-suave">Archivo <span className="font-semibold text-tinta">{nombre}</span></p>
          {faltan.length ? (
            <Alert tone="aviso">Al archivo le faltan las columnas: {faltan.join(" y ")}. Usa el archivo del SISPRO con los encabezados indicados.</Alert>
          ) : (
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[["Se cargarán", validas.length], ["Odontológicos", validas.filter((v) => v.es_odontologico).length], ["Con error", parseo?.errores.length ?? 0], ["Repetidos", parseo?.repetidas.length ?? 0]].map(([t, n]) => (
                <div key={t as string} className="rounded-lg border border-linea bg-superficie-2 p-3"><dd className="datos text-2xl font-bold text-marino-900">{(n as number).toLocaleString("es-CO")}</dd><dt className="text-base font-semibold">{t}</dt></div>
              ))}
            </dl>
          )}
          {parseo?.errores.length ? (
            <details className="rounded-lg border border-linea p-3"><summary className="min-h-11 cursor-pointer text-base font-semibold">Ver las primeras filas con error</summary>
              <ul className="mt-2 grid gap-1 text-base">{parseo.errores.slice(0, 20).map((e) => <li key={e.fila}><span className="datos font-semibold">Fila {e.fila}:</span> {e.mensajes.join(" ")}</li>)}</ul>
            </details>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => void cargar()} disabled={!validas.length}>Cargar {validas.length.toLocaleString("es-CO")} códigos</Button>
            <Button variant="fantasma" onClick={reiniciar}>Elegir otro archivo</Button>
          </div>
        </div>
      ) : null}

      {paso === "cargando" ? (
        <div role="status" className="grid gap-3">
          <p className="datos text-base font-semibold">Cargando… lote {progreso.hecho} de {progreso.total}</p>
          <progress className="h-3 w-full" value={progreso.hecho} max={progreso.total} aria-label="Avance de la carga" />
          {error ? (<><Alert tone="peligro">{error}</Alert><div><Button onClick={() => void cargar()}>Reintentar desde el lote {progreso.hecho + 1}</Button></div></>) : null}
        </div>
      ) : null}

      {paso === "listo" ? (
        <div className="grid gap-3">
          <Alert tone="exito" title="Catálogo cargado"><span className="datos">{validas.length.toLocaleString("es-CO")}</span> códigos CIE-10. Ya se pueden elegir en las evoluciones.</Alert>
          <div><Button variant="secundario" onClick={reiniciar}>Cargar otro archivo</Button></div>
        </div>
      ) : null}
    </section>
  );
}
