"use client";

import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { cargarLoteRips, terminarCargaRips } from "@/app/admin/rips/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { enLotes } from "@/lib/pacientes/importar/filas";
import { conRespuesta, MS_LOTE } from "@/lib/respuesta";
import { leerArchivoRef, TAMANO_LOTE_RIPS, type ResultadoArchivoRef } from "@/lib/rips/importar";

type Lista = ResultadoArchivoRef & { carga: string; estado?: { tono: "exito" | "peligro"; texto: string } | "guardando" };

/** Carga de uno o varios archivos «TablaReferencia_*»: vista previa primero y después se guarda cada tabla completa. */
export function ImportarRips() {
  const id = useId();
  const router = useRouter();
  const entrada = useRef<HTMLInputElement>(null);
  const [archivos, setArchivos] = useState<Lista[]>([]);
  const [leyendo, setLeyendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [encima, setEncima] = useState(false);

  async function alElegir(elegidos: FileList | null) {
    if (!elegidos?.length || guardando) return;
    setLeyendo(true);
    const nuevos: Lista[] = [];
    for (const archivo of Array.from(elegidos)) nuevos.push({ ...(await leerArchivoRef(archivo)), carga: crypto.randomUUID() });
    // Una tabla por vez: si dos archivos traen la misma, el segundo no se admite.
    const vistas = new Set<string>();
    setArchivos(nuevos.map((a) => {
      if (!a.ok) return a;
      if (vistas.has(a.tabla)) return { ok: false, archivo: a.archivo, carga: a.carga, error: `Ya elegiste otro archivo para la tabla «${a.tabla}». Deja solo uno.` };
      vistas.add(a.tabla);
      return a;
    }));
    setLeyendo(false);
    if (entrada.current) entrada.current.value = "";
  }

  const listos = archivos.filter((a) => a.ok && !a.errores.length && !(typeof a.estado === "object" && a.estado.tono === "exito"));
  const marcar = (carga: string, estado: Lista["estado"]) => setArchivos((l) => l.map((a) => (a.carga === carga ? { ...a, estado } : a)));

  async function guardar() {
    setGuardando(true);
    for (const a of listos) {
      if (!a.ok) continue;
      marcar(a.carga, "guardando");
      const lotes = enLotes(a.filas, TAMANO_LOTE_RIPS);
      for (let i = 0; i < lotes.length; i++) {
        const r = await conRespuesta(cargarLoteRips({ tabla: a.tabla, carga: a.carga, filas: lotes[i], final: i === lotes.length - 1, archivo: a.archivo, total: a.filas.length }), MS_LOTE, "Se perdió la conexión o el servidor no respondió. Reintenta: no se duplica nada.");
        if (!r.ok) {
          marcar(a.carga, { tono: "peligro", texto: r.error });
          break;
        }
        if (r.aplicada) marcar(a.carga, { tono: "exito", texto: `Guardada: ${r.cantidad.toLocaleString("es-CO")} códigos activos (${r.nuevos.toLocaleString("es-CO")} nuevos, ${r.inactivados.toLocaleString("es-CO")} quedaron inactivos).` });
      }
    }
    setGuardando(false);
    await conRespuesta(terminarCargaRips().then(() => ({ ok: true as const })));
    router.refresh();
  }

  return (
    <section aria-labelledby={`${id}-titulo`} className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-lg border border-linea bg-superficie p-5">
      <h2 id={`${id}-titulo`} className="text-xl font-bold text-marino-900">Cargar tablas</h2>
      <p className="text-base text-tinta-suave">
        Puedes elegir o soltar varios archivos «TablaReferencia_…» (.xlsx o .csv) a la vez. Primero verás lo que trae cada uno. Al guardar, la tabla se actualiza y los códigos que ya no vengan quedan inactivos; nunca se borran.
      </p>
      <div
        onDragOver={(e) => { e.preventDefault(); setEncima(true); }}
        onDragLeave={() => setEncima(false)}
        onDrop={(e) => { e.preventDefault(); setEncima(false); void alElegir(e.dataTransfer.files); }}
      >
        <input ref={entrada} id={`${id}-archivos`} type="file" multiple accept=".xlsx,.csv,text/csv" className="peer sr-only" onChange={(e) => void alElegir(e.target.files)} />
        <label htmlFor={`${id}-archivos`} className={`flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-marino-400 p-5 text-center hover:bg-marino-50 peer-focus-visible:outline ${encima ? "bg-marino-100" : "bg-marino-50/50"}`}>
          <Upload aria-hidden="true" className="size-8 text-marino-700" />
          <span className="text-base font-semibold text-marino-900">{leyendo ? "Leyendo los archivos…" : "Elegir o soltar archivos"}</span>
          <span className="text-sm text-tinta-suave">Hasta 10 MB cada uno</span>
        </label>
      </div>

      {archivos.length ? (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {archivos.map((a) => (
            <li key={a.carga} className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-lg border border-linea bg-superficie-2 p-4 [overflow-wrap:anywhere]">
              <p className="text-sm text-tinta-suave">{a.archivo}</p>
              {!a.ok ? <Alert tone="peligro">{a.error}</Alert> : (
                <>
                  <p className="text-lg font-bold text-marino-900">Tabla {a.tabla}: <span className="datos">{a.filas.length.toLocaleString("es-CO")}</span> códigos</p>
                  <ol className="grid gap-1 text-base" aria-label={`Primeros códigos de ${a.tabla}`}>
                    {a.filas.slice(0, 5).map((f) => <li key={f.codigo}><span className="datos font-bold">{f.codigo}</span> {f.nombre}{f.activo ? "" : " (inactivo)"}</li>)}
                  </ol>
                  {a.avisos.map((m) => <Alert key={m} tone="aviso">{m}</Alert>)}
                  {a.errores.length ? (
                    <Alert tone="peligro" title={`${a.errores.length} filas con error: este archivo no se puede guardar`}>
                      <ul>{a.errores.slice(0, 10).map((m) => <li key={m}>{m}</li>)}</ul>
                    </Alert>
                  ) : null}
                  {a.estado === "guardando" ? <p role="status" className="text-base font-semibold">Guardando…</p> : a.estado ? <Alert tone={a.estado.tono}>{a.estado.texto}</Alert> : null}
                </>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {archivos.length ? (
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => void guardar()} disabled={!listos.length} loading={guardando} loadingText="Guardando…">
            {listos.length === 1 ? "Guardar 1 tabla" : `Guardar ${listos.length} tablas`}
          </Button>
          <Button variant="fantasma" onClick={() => setArchivos([])} disabled={guardando}>Quitar los archivos</Button>
        </div>
      ) : null}
    </section>
  );
}
