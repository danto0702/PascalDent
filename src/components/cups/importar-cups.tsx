"use client";

import { Upload } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { cargarLoteBorradorCups, crearBorradorCups, descartarBorradorCups, diffBorradorCups, publicarVersionCups, type DiffCups } from "@/app/admin/cups/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { COLUMNAS_CUPS, camposCupsFaltantes, enLotes, mapearEncabezadosCups, metadatosDelArchivo, parsearFilasCups, TAMANO_LOTE_CUPS, type CampoCups, type FilaCups, type MapeoCups } from "@/lib/cups/importar";
import { leerArchivo } from "@/lib/pacientes/importar/archivo";
import { conRespuesta, MS_LOTE, SIN_CARGA } from "@/lib/respuesta";

type Paso = "datos" | "mapear" | "cargando" | "vista" | "publicado";

function letra(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const ROTULO = { nuevo: "Nuevo", cambiado: "Descripción cambiada", eliminado: "Se dará de baja" } as const;

/**
 * Carga de una resolución nueva del catálogo CUPS: archivo (CSV, XLSX o el PDF de la resolución) → borrador →
 * vista previa frente a la versión vigente → «Publicar como vigente». Los códigos que desaparecen no se borran.
 */
export function ImportarCups({ hayVigente }: { hayVigente: boolean }) {
  const base = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const [paso, setPaso] = useState<Paso>("datos");
  const [resolucion, setResolucion] = useState("");
  const [vigencia, setVigencia] = useState("");
  const [nombre, setNombre] = useState("");
  const [matriz, setMatriz] = useState<string[][]>([]);
  const [filasPdf, setFilasPdf] = useState<FilaCups[] | null>(null);
  const [mapeo, setMapeo] = useState<MapeoCups>({});
  const [textoOdonto, setTextoOdonto] = useState("odont");
  const [error, setError] = useState<string | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [progreso, setProgreso] = useState({ hecho: 0, total: 0 });
  const [versionId, setVersionId] = useState<string | null>(null);
  const [diff, setDiff] = useState<{ diff: DiffCups; total: number } | null>(null);
  const [publicando, setPublicando] = useState(false);
  const [resumen, setResumen] = useState<{ total: number; nuevos: number; cambiados: number; dados_de_baja: number } | null>(null);
  const siguiente = useRef(0);

  const encabezados = matriz[0] ?? [];
  const datos = useMemo(() => matriz.slice(1), [matriz]);
  const faltan = camposCupsFaltantes(mapeo);
  const parseo = useMemo(() => (paso === "mapear" && faltan.length === 0 ? parsearFilasCups(datos, mapeo, { textoOdontologico: textoOdonto }) : null), [paso, faltan.length, datos, mapeo, textoOdonto]);
  const validas: FilaCups[] = useMemo(() => filasPdf ?? parseo?.validas.map((v) => v.datos) ?? [], [filasPdf, parseo]);

  async function alElegir(archivo: File | undefined) {
    if (!archivo) return;
    setError(null);
    setLeyendo(true);
    try {
      if (archivo.name.toLowerCase().endsWith(".pdf")) {
        const fd = new FormData();
        fd.set("archivo", archivo);
        const res = await fetch("/admin/cups/pdf", { method: "POST", body: fd, signal: AbortSignal.timeout(MS_LOTE) }).catch(() => {
          throw new Error(SIN_CARGA);
        });
        const j = (await res.json().catch(() => null)) as { ok: boolean; error?: string; filas?: FilaCups[] } | null;
        if (!res.ok || !j?.ok || !j.filas) throw new Error(j?.error ?? "No pudimos leer el PDF. Sube el archivo CSV con las columnas codigo y descripcion.");
        const aguja = textoOdonto.trim();
        setFilasPdf(aguja ? j.filas.map((f) => ({ ...f, es_odontologico: f.descripcion.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(aguja.toLowerCase()) })) : j.filas);
        setNombre(archivo.name);
        setMatriz([]);
        setPaso("mapear");
      } else {
        const filas = await leerArchivo(archivo);
        const encab = filas[0] ?? [];
        if (filas.length < 2 || encab.every((h) => !String(h).trim())) throw new Error("El archivo no tiene datos. La primera fila debe tener los encabezados.");
        setFilasPdf(null);
        const meta = metadatosDelArchivo(filas);
        if (!resolucion.trim() && meta.resolucion) setResolucion(meta.resolucion);
        if (!vigencia && meta.vigencia) setVigencia(meta.vigencia);
        setNombre(archivo.name);
        setMatriz(filas);
        setMapeo(mapearEncabezadosCups(encab));
        setPaso("mapear");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos leer el archivo.");
    } finally {
      setLeyendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  async function cargarBorrador() {
    setError(null);
    setPaso("cargando");
    let id = versionId;
    if (!id) {
      const c = await conRespuesta(crearBorradorCups({ resolucion, vigencia_desde: vigencia, archivo: nombre }), MS_LOTE);
      if (!c.ok) {
        setError(c.error);
        return setPaso("mapear");
      }
      id = c.versionId;
      setVersionId(id);
      siguiente.current = 0;
    }
    const lotes = enLotes(validas, TAMANO_LOTE_CUPS);
    setProgreso({ hecho: siguiente.current, total: lotes.length });
    for (let i = siguiente.current; i < lotes.length; i++) {
      const r = await conRespuesta(cargarLoteBorradorCups(id, lotes[i]), MS_LOTE, "Se perdió la conexión o el servidor no respondió. Puedes reintentar: lo ya cargado no se repite.");
      if (!r.ok) return setError(r.error);
      siguiente.current = i + 1;
      setProgreso({ hecho: i + 1, total: lotes.length });
    }
    const d = await conRespuesta(diffBorradorCups(id), MS_LOTE, SIN_CARGA);
    if (!d.ok) return setError(d.error);
    setDiff({ diff: d.diff, total: d.total });
    setPaso("vista");
  }

  async function publicar() {
    if (!versionId) return;
    setPublicando(true);
    setError(null);
    const r = await conRespuesta(publicarVersionCups(versionId), MS_LOTE);
    setPublicando(false);
    if (!r.ok) return setError(r.error);
    setResumen(r.resumen);
    setPaso("publicado");
  }

  async function descartar() {
    if (versionId) await conRespuesta(descartarBorradorCups(versionId));
    reiniciar();
  }

  function reiniciar() {
    setPaso("datos");
    setMatriz([]);
    setFilasPdf(null);
    setMapeo({});
    setNombre("");
    setVersionId(null);
    setDiff(null);
    setError(null);
    siguiente.current = 0;
  }

  return (
    <section aria-labelledby="importar-cups" className="grid gap-4 rounded-lg border border-linea bg-superficie p-5">
      <h2 id="importar-cups" className="text-xl font-bold text-marino-900">Cargar una resolución nueva</h2>

      {paso === "datos" ? (
        <div className="grid gap-4">
          <p className="text-base text-tinta-suave">
            Cuando el Ministerio actualice los CUPS, sube aquí la resolución: el archivo con las columnas <span className="datos">codigo, descripcion, capitulo, grupo, subgrupo, categoria, es_odontologico, notas</span> (.csv o .xlsx) o el PDF de la resolución.
            Si el archivo trae las columnas version y vigencia_desde, se prellenan. Primero se guarda como borrador, ves qué cambia frente a la versión vigente y solo entonces la publicas.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor={`${base}-res`}>Resolución</Label>
              <Input id={`${base}-res`} value={resolucion} onChange={(e) => setResolucion(e.target.value)} placeholder="Res. 2706 de 2025" maxLength={200} />
            </div>
            <div>
              <Label htmlFor={`${base}-vig`}>Rige desde</Label>
              <Input id={`${base}-vig`} type="date" value={vigencia} onChange={(e) => setVigencia(e.target.value)} />
            </div>
          </div>
          <div>
            <input ref={entrada} id={`${base}-archivo`} type="file" accept=".xlsx,.csv,.pdf,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={(e) => void alElegir(e.target.files?.[0])} />
            <label htmlFor={`${base}-archivo`} className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-marino-400 bg-marino-50/50 p-5 text-center hover:bg-marino-50 has-[:focus-visible]:outline">
              <Upload aria-hidden="true" className="size-8 text-marino-700" />
              <span className="text-base font-semibold text-marino-900">{leyendo ? "Leyendo el archivo…" : "Elegir archivo .csv, .xlsx o .pdf"}</span>
              <span className="text-sm text-tinta-suave">Hasta 10 MB (CSV/Excel) o 25 MB (PDF)</span>
            </label>
          </div>
          {error ? <Alert tone="peligro">{error}</Alert> : null}
        </div>
      ) : null}

      {paso === "mapear" ? (
        <div className="grid gap-4">
          <p className="text-base text-tinta-suave"><span className="font-semibold text-tinta">{resolucion}</span> · rige desde <span className="datos">{vigencia}</span> · archivo <span className="font-semibold text-tinta">{nombre}</span></p>
          {filasPdf ? (
            <Alert tone="info">Leímos el PDF: <span className="datos font-semibold">{filasPdf.length.toLocaleString("es-CO")}</span> códigos con su descripción. Revisa la vista previa antes de publicar.</Alert>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {COLUMNAS_CUPS.map((c) => (
                <div key={c.campo}>
                  <Label htmlFor={`${base}-${c.campo}`}>{c.etiqueta}{c.obligatorio ? " *" : ""}</Label>
                  <Select id={`${base}-${c.campo}`} value={mapeo[c.campo] ?? ""} onChange={(e) => setMapeo((m) => ({ ...m, [c.campo as CampoCups]: e.target.value === "" ? null : Number(e.target.value) }))}>
                    <option value="">{c.obligatorio ? "Elige una columna…" : "No usar"}</option>
                    {encabezados.map((h, i) => <option key={i} value={i}>{`${letra(i)} · ${String(h).trim() || "(sin título)"}`}</option>)}
                  </Select>
                </div>
              ))}
            </div>
          )}
          {!filasPdf ? (
            <div className="max-w-xl">
              <Label htmlFor={`${base}-odonto`}>Marcar como odontológico si el capítulo, grupo o descripción contiene</Label>
              <Input id={`${base}-odonto`} value={textoOdonto} onChange={(e) => setTextoOdonto(e.target.value)} disabled={mapeo.es_odontologico !== null && mapeo.es_odontologico !== undefined} />
              <p className="mt-1 text-sm text-tinta-suave">Se ignora si el archivo trae la columna es_odontologico. Vacío = no marcar ninguno.</p>
            </div>
          ) : null}
          {resolucion.trim().length < 3 || !vigencia ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label htmlFor={`${base}-res2`}>Resolución *</Label><Input id={`${base}-res2`} value={resolucion} onChange={(e) => setResolucion(e.target.value)} placeholder="Res. 2706 de 2025" maxLength={200} /></div>
              <div><Label htmlFor={`${base}-vig2`}>Rige desde *</Label><Input id={`${base}-vig2`} type="date" value={vigencia} onChange={(e) => setVigencia(e.target.value)} /></div>
            </div>
          ) : null}
          {faltan.length && !filasPdf ? (
            <Alert tone="aviso">Falta elegir la columna de: {faltan.map((f) => COLUMNAS_CUPS.find((c) => c.campo === f)?.etiqueta).join(" y ")}.</Alert>
          ) : (
            <div className="grid gap-3">
              <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[["Se cargarán", validas.length], ["Odontológicos", validas.filter((v) => v.es_odontologico).length], ["Con error", parseo?.errores.length ?? 0], ["Repetidos", parseo?.repetidas.length ?? 0]].map(([t, n]) => (
                  <div key={t as string} className="rounded-lg border border-linea bg-superficie-2 p-3"><dd className="datos text-2xl font-bold text-marino-900">{(n as number).toLocaleString("es-CO")}</dd><dt className="text-base font-semibold">{t}</dt></div>
                ))}
              </dl>
              {parseo?.conCerosCompletados ? <Alert tone="info">A {parseo.conCerosCompletados.toLocaleString("es-CO")} códigos les completamos ceros a la izquierda (Excel los quita en columnas numéricas). Revisa que sea lo correcto.</Alert> : null}
              {parseo?.errores.length ? (
                <details className="rounded-lg border border-linea p-3"><summary className="min-h-11 cursor-pointer text-base font-semibold">Ver las primeras filas con error</summary>
                  <ul className="mt-2 grid gap-1 text-base">{parseo.errores.slice(0, 20).map((e) => <li key={e.fila}><span className="datos font-semibold">Fila {e.fila}:</span> {e.mensajes.join(" ")}</li>)}</ul>
                </details>
              ) : null}
              {error ? <Alert tone="peligro">{error}</Alert> : null}
              <div className="flex flex-wrap gap-3">
                <Button onClick={() => void cargarBorrador()} disabled={validas.length === 0 || resolucion.trim().length < 3 || !vigencia}>Guardar como borrador y comparar</Button>
                <Button variant="fantasma" onClick={reiniciar}>Elegir otro archivo</Button>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {paso === "cargando" ? (
        <div role="status" className="grid gap-3">
          <p className="datos text-base font-semibold">Guardando el borrador… lote {progreso.hecho} de {progreso.total}</p>
          <progress className="h-3 w-full" value={progreso.hecho} max={progreso.total} aria-label="Avance de la carga" />
          {error ? (<><Alert tone="peligro">{error}</Alert><div><Button onClick={() => void cargarBorrador()}>Reintentar desde el lote {progreso.hecho + 1}</Button></div></>) : null}
        </div>
      ) : null}

      {paso === "vista" && diff ? (
        <div className="grid gap-4">
          <p className="text-base text-tinta-suave"><span className="font-semibold text-tinta">{resolucion}</span> · borrador con <span className="datos font-semibold">{diff.total.toLocaleString("es-CO")}</span> códigos{hayVigente ? ", comparado con la versión vigente" : ". Aún no hay versión vigente: todo será nuevo"}.</p>
          <dl className="grid grid-cols-3 gap-3">
            {[["Códigos nuevos", diff.diff.nuevos], ["Descripción cambiada", diff.diff.cambiados], ["Se darán de baja", diff.diff.eliminados]].map(([t, n]) => (
              <div key={t as string} className="rounded-lg border border-linea bg-superficie-2 p-3"><dd className="datos text-2xl font-bold text-marino-900">{(n as number).toLocaleString("es-CO")}</dd><dt className="text-base font-semibold">{t}</dt></div>
            ))}
          </dl>
          {diff.diff.eliminados > 0 ? <Alert tone="aviso">Los {diff.diff.eliminados.toLocaleString("es-CO")} códigos que ya no están no se borran: quedan inactivos con su fecha de fin, porque las historias, presupuestos y RIPS antiguos los usan. Ya no se podrán elegir en registros nuevos.</Alert> : null}
          {diff.diff.muestra.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-base">
                <caption className="sr-only">Primeros cambios de cada tipo</caption>
                <thead><tr className="border-b border-linea-fuerte text-sm text-tinta-suave"><th scope="col" className="py-2 pr-4">Cambio</th><th scope="col" className="pr-4">Código</th><th scope="col" className="pr-4">Antes</th><th scope="col">Ahora</th></tr></thead>
                <tbody className="divide-y divide-linea">
                  {diff.diff.muestra.map((m) => (
                    <tr key={`${m.cambio}-${m.codigo}`}><td className="py-2 pr-4 font-semibold">{ROTULO[m.cambio]}</td><td className="datos pr-4">{m.codigo}</td><td className="pr-4 text-tinta-suave">{m.descripcion_anterior ?? "—"}</td><td>{m.descripcion_nueva ?? "—"}</td></tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-sm text-tinta-suave">Se muestran hasta 40 de cada tipo.</p>
            </div>
          ) : null}
          {error ? <Alert tone="peligro">{error}</Alert> : null}
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => void publicar()} loading={publicando} loadingText="Publicando…">Publicar como vigente</Button>
            <Button variant="fantasma" onClick={() => void descartar()} disabled={publicando}>Descartar borrador</Button>
          </div>
        </div>
      ) : null}

      {paso === "publicado" && resumen ? (
        <div className="grid gap-3">
          <Alert tone="exito" title="Catálogo publicado"><span className="datos">{resumen.total.toLocaleString("es-CO")}</span> códigos vigentes · {resumen.nuevos.toLocaleString("es-CO")} nuevos · {resumen.cambiados.toLocaleString("es-CO")} cambiados · {resumen.dados_de_baja.toLocaleString("es-CO")} dados de baja.</Alert>
          <div><Button variant="secundario" onClick={() => { reiniciar(); window.location.reload(); }}>Cargar otra resolución</Button></div>
        </div>
      ) : null}
    </section>
  );
}
