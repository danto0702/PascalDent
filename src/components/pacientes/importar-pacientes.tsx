"use client";

import { ArrowLeft, CircleCheck, Download, FileSpreadsheet, Upload } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { importarLote } from "@/app/(app)/pacientes/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { Select } from "@/components/ui/select";
import { descargarArchivo, MIME_XLSX } from "@/lib/descargar";
import type { CampoPaciente, ConfigCampos } from "@/lib/pacientes/constantes";
import { crearXlsx, leerArchivo } from "@/lib/pacientes/importar/archivo";
import { COLUMNAS_IMPORTACION, mapearEncabezados, type Mapeo } from "@/lib/pacientes/importar/encabezados";
import { camposObligatoriosSinColumna, enLotes, parsearFilas, TAMANO_LOTE, type ResultadoParseo } from "@/lib/pacientes/importar/filas";
import { crearPlantilla } from "@/lib/pacientes/importar/plantilla";
import { conRespuesta, MS_LOTE } from "@/lib/respuesta";

type Paso = "subir" | "mapear" | "revisar" | "importando" | "listo";

interface Informe {
  insertados: number;
  omitidosExistentes: Array<{ fila: number; tipo: string; numero: string }>;
  rechazadosServidor: Array<{ fila: number; mensaje: string }>;
}

const PASOS: Array<{ id: Paso; etiqueta: string }> = [
  { id: "subir", etiqueta: "Archivo" },
  { id: "mapear", etiqueta: "Columnas" },
  { id: "revisar", etiqueta: "Revisión" },
  { id: "listo", etiqueta: "Resultado" },
];

function letraColumna(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function Tarjeta({ valor, etiqueta, tono }: { valor: number; etiqueta: string; tono: "exito" | "peligro" | "neutro" | "aviso" }) {
  const clases = { exito: "border-exito-borde bg-exito-fondo text-exito", peligro: "border-peligro-borde bg-peligro-fondo text-peligro", aviso: "border-aviso-borde bg-aviso-fondo text-aviso", neutro: "border-linea bg-superficie-2 text-tinta" }[tono];
  return (
    <div className={`rounded-lg border p-4 ${clases}`}>
      <p className="datos text-3xl font-bold">{valor.toLocaleString("es-CO")}</p>
      <p className="text-base font-semibold">{etiqueta}</p>
    </div>
  );
}

export function ImportarPacientes({ config }: { config: ConfigCampos }) {
  const base = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const [paso, setPaso] = useState<Paso>("subir");
  const [nombreArchivo, setNombreArchivo] = useState("");
  const [matriz, setMatriz] = useState<string[][]>([]);
  const [mapeo, setMapeo] = useState<Mapeo>({});
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [progreso, setProgreso] = useState({ hecho: 0, total: 0 });
  const [errorLote, setErrorLote] = useState<string | null>(null);
  const [informe, setInforme] = useState<Informe>({ insertados: 0, omitidosExistentes: [], rechazadosServidor: [] });
  const siguienteLote = useRef(0);
  const informeRef = useRef<Informe>(informe);

  const encabezados = matriz[0] ?? [];
  const datos = useMemo(() => matriz.slice(1), [matriz]);
  const faltan = useMemo(() => camposObligatoriosSinColumna(mapeo, config), [mapeo, config]);
  const parseo: ResultadoParseo | null = useMemo(() => (paso === "subir" || paso === "mapear" ? null : parsearFilas(datos, mapeo, config)), [paso, datos, mapeo, config]);
  const etiqueta = (c: CampoPaciente) => COLUMNAS_IMPORTACION.find((x) => x.campo === c)?.etiqueta ?? c;

  async function alElegir(archivo: File | undefined) {
    if (!archivo) return;
    setErrorArchivo(null);
    setLeyendo(true);
    try {
      const filas = await leerArchivo(archivo);
      const encab = filas[0] ?? [];
      if (filas.length < 2 || encab.every((h) => !String(h).trim())) throw new Error("El archivo no tiene datos. La primera fila debe tener los encabezados y debajo los pacientes.");
      setNombreArchivo(archivo.name);
      setMatriz(filas);
      setMapeo(mapearEncabezados(encab));
      setPaso("mapear");
    } catch (e) {
      setErrorArchivo(e instanceof Error ? e.message : "No pudimos leer el archivo.");
    } finally {
      setLeyendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  async function importar() {
    if (!parseo) return;
    const lotes = enLotes(parseo.validas, TAMANO_LOTE);
    if (paso !== "importando") {
      siguienteLote.current = 0;
      informeRef.current = { insertados: 0, omitidosExistentes: [], rechazadosServidor: [] };
      setInforme(informeRef.current);
    }
    setErrorLote(null);
    setPaso("importando");
    setProgreso({ hecho: siguienteLote.current, total: lotes.length });
    for (let i = siguienteLote.current; i < lotes.length; i++) {
      const lote = lotes[i];
      const r = await conRespuesta(importarLote(lote.map((f) => f.datos)), MS_LOTE, "Se perdió la conexión o el servidor no respondió. Puedes reintentar: lo ya importado no se repite.");
      if (!r.ok) {
        setErrorLote(r.error);
        return;
      }
      const filaDe = new Map(lote.map((f) => [`${f.datos.tipo_documento}|${f.datos.numero_documento}`, f.fila]));
      const prev = informeRef.current;
      informeRef.current = {
        insertados: prev.insertados + r.insertados,
        omitidosExistentes: [...prev.omitidosExistentes, ...r.omitidos.map((o) => ({ fila: filaDe.get(`${o.tipo_documento}|${o.numero_documento}`) ?? 0, tipo: o.tipo_documento, numero: o.numero_documento }))],
        rechazadosServidor: [...prev.rechazadosServidor, ...r.rechazados.map((x) => ({ fila: lote[x.indice]?.fila ?? 0, mensaje: x.mensaje }))],
      };
      setInforme(informeRef.current);
      siguienteLote.current = i + 1;
      setProgreso({ hecho: i + 1, total: lotes.length });
    }
    setPaso("listo");
  }

  function descargarPlantilla() {
    descargarArchivo(crearPlantilla(config), "plantilla-pacientes.xlsx", MIME_XLSX);
  }

  function descargarInforme() {
    if (!parseo) return;
    const filasErr = [
      ["Fila", "Motivo", ...encabezados],
      ...parseo.errores.map((e) => [e.fila, e.mensajes.join(" | "), ...e.valores]),
      ...informe.rechazadosServidor.map((e) => [e.fila, e.mensaje, ...(datos[e.fila - 2] ?? [])]),
    ];
    const filasOmit = [
      ["Fila", "Tipo de documento", "Número de documento", "Motivo"],
      ...informe.omitidosExistentes.map((o) => [o.fila, o.tipo, o.numero, "Ya existe en la clínica"]),
      ...parseo.duplicadasEnArchivo.map((o) => [o.fila, o.tipo_documento, o.numero_documento, `Repetido en el archivo (primera vez en la fila ${o.filaOriginal})`]),
    ];
    const resumen = [
      ["Concepto", "Cantidad"],
      ["Archivo", nombreArchivo],
      ["Pacientes importados", informe.insertados],
      ["Omitidos: ya existían en la clínica", informe.omitidosExistentes.length],
      ["Omitidos: repetidos en el archivo", parseo.duplicadasEnArchivo.length],
      ["Filas con errores (no importadas)", parseo.errores.length + informe.rechazadosServidor.length],
      ["Filas vacías ignoradas", parseo.vacias],
    ];
    descargarArchivo(
      crearXlsx([
        { nombre: "Resumen", filas: resumen, anchos: [44, 28] },
        { nombre: "Errores", filas: filasErr, anchos: [8, 70, ...encabezados.map(() => 22)] },
        { nombre: "Omitidos", filas: filasOmit, anchos: [8, 20, 24, 60] },
      ]),
      "informe-importacion-pacientes.xlsx",
      MIME_XLSX,
    );
  }

  function reiniciar() {
    setPaso("subir");
    setMatriz([]);
    setMapeo({});
    setNombreArchivo("");
    setErrorLote(null);
    siguienteLote.current = 0;
  }

  const indicePaso = PASOS.findIndex((p) => p.id === (paso === "importando" ? "revisar" : paso));

  return (
    <div className="grid gap-5">
      <ol aria-label="Pasos" className="grid grid-cols-4 gap-2">
        {PASOS.map((p, i) => (
          <li key={p.id} aria-current={i === indicePaso ? "step" : undefined} className={`rounded-lg border px-3 py-2 text-center text-sm font-semibold ${i === indicePaso ? "border-marino-900 bg-marino-900 text-white" : i < indicePaso ? "border-exito-borde bg-exito-fondo text-exito" : "border-linea bg-superficie text-tinta-suave"}`}>
            <span className="datos">{i + 1}.</span> {p.etiqueta}
          </li>
        ))}
      </ol>

      {paso === "subir" ? (
        <section className="grid gap-5 rounded-lg border border-linea bg-superficie p-5 lg:grid-cols-2">
          <div>
            <h2 className="text-lg font-bold text-marino-900">1. Descarga la plantilla (opcional)</h2>
            <p className="mt-1 text-base text-tinta-suave">Trae las columnas listas y una hoja con las instrucciones. También puedes subir tu propio archivo: reconocemos los encabezados más comunes.</p>
            <Button variant="secundario" className="mt-4" onClick={descargarPlantilla}><Download aria-hidden="true" className="size-5" />Descargar plantilla .xlsx</Button>
          </div>
          <div>
            <h2 className="text-lg font-bold text-marino-900">2. Sube tu archivo</h2>
            <p className="mt-1 text-base text-tinta-suave">Excel (.xlsx) o CSV, hasta 10 MB. Se procesa en tu equipo; solo se envían los pacientes ya revisados.</p>
            <input ref={entrada} id={`${base}-archivo`} type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={(e) => void alElegir(e.target.files?.[0])} />
            <label htmlFor={`${base}-archivo`} className="mt-4 flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-marino-400 bg-marino-50/50 p-5 text-center hover:bg-marino-50 has-[:focus-visible]:outline">
              <Upload aria-hidden="true" className="size-8 text-marino-700" />
              <span className="text-base font-semibold text-marino-900">{leyendo ? "Leyendo el archivo…" : "Elegir archivo .xlsx o .csv"}</span>
            </label>
            {errorArchivo ? <Alert tone="peligro" className="mt-3">{errorArchivo}</Alert> : null}
          </div>
        </section>
      ) : null}

      {paso === "mapear" ? (
        <section className="grid gap-4 rounded-lg border border-linea bg-superficie p-5">
          <div className="flex flex-wrap items-center gap-3">
            <FileSpreadsheet aria-hidden="true" className="size-6 text-marino-700" />
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold text-marino-900">Revisa a qué dato corresponde cada columna</h2>
              <p className="datos truncate text-sm text-tinta-suave">{nombreArchivo} · {datos.length.toLocaleString("es-CO")} filas</p>
            </div>
          </div>
          <div className="grid gap-x-6 gap-y-3 md:grid-cols-2">
            {COLUMNAS_IMPORTACION.map((c) => {
              const idx = mapeo[c.campo];
              const obligatoria = faltan.includes(c.campo) || ["numero_documento", "nombres", "apellidos"].includes(c.campo);
              const muestra = idx != null ? datos.find((f) => (f[idx] ?? "").trim())?.[idx] : undefined;
              return (
                <div key={c.campo} className="rounded-lg border border-linea p-3">
                  <label htmlFor={`${base}-${c.campo}`} className="block text-base font-semibold text-tinta">
                    {c.etiqueta}{obligatoria ? <span aria-hidden="true" className="ml-1 text-peligro">*</span> : null}
                  </label>
                  <Select id={`${base}-${c.campo}`} value={idx ?? ""} invalid={faltan.includes(c.campo)} onChange={(e) => setMapeo((m) => ({ ...m, [c.campo]: e.target.value === "" ? null : Number(e.target.value) }))} className="mt-1.5">
                    <option value="">No importar este dato</option>
                    {encabezados.map((h, i) => <option key={i} value={i}>{letraColumna(i)} · {String(h).trim() || "(sin título)"}</option>)}
                  </Select>
                  {muestra ? <p className="datos mt-1 truncate text-sm text-tinta-suave">Ejemplo: {muestra}</p> : null}
                </div>
              );
            })}
          </div>
          {faltan.length > 0 ? <Alert tone="aviso" title="Falta elegir columnas obligatorias">{faltan.map(etiqueta).join(", ")}.</Alert> : null}
          <div className="flex flex-wrap gap-3">
            <Button variant="fantasma" onClick={reiniciar}><ArrowLeft aria-hidden="true" className="size-5" />Cambiar archivo</Button>
            <Button disabled={faltan.length > 0} onClick={() => setPaso("revisar")}>Ver vista previa</Button>
          </div>
        </section>
      ) : null}

      {paso === "revisar" && parseo ? (
        <section className="grid gap-5 rounded-lg border border-linea bg-superficie p-5">
          <h2 className="text-lg font-bold text-marino-900">Vista previa</h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tarjeta valor={parseo.validas.length} etiqueta="Listos para importar" tono="exito" />
            <Tarjeta valor={parseo.errores.length} etiqueta="Con errores" tono={parseo.errores.length ? "peligro" : "neutro"} />
            <Tarjeta valor={parseo.duplicadasEnArchivo.length} etiqueta="Repetidos en el archivo" tono={parseo.duplicadasEnArchivo.length ? "aviso" : "neutro"} />
            <Tarjeta valor={parseo.vacias} etiqueta="Filas vacías" tono="neutro" />
          </div>
          <p className="text-base text-tinta-suave">Solo se importan las filas listas. Si un documento ya existe en tu clínica, esa fila se omite y queda en el informe.</p>

          {parseo.errores.length > 0 ? (
            <div>
              <h3 className="text-base font-bold text-peligro">Filas con errores (no se importarán)</h3>
              <div className="mt-2 max-h-80 overflow-auto rounded-lg border border-peligro-borde">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-peligro-fondo text-peligro"><tr><th scope="col" className="w-20 px-3 py-2">Fila</th><th scope="col" className="px-3 py-2">Qué corregir</th></tr></thead>
                  <tbody className="divide-y divide-linea">
                    {parseo.errores.slice(0, 200).map((e) => (
                      <tr key={e.fila}><td className="datos px-3 py-2 font-bold">{e.fila}</td><td className="px-3 py-2">{e.mensajes.join(" ")}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {parseo.errores.length > 200 ? <p className="mt-1 text-sm text-tinta-suave">Mostrando 200 de {parseo.errores.length.toLocaleString("es-CO")}. El informe final trae todas.</p> : null}
            </div>
          ) : null}

          {parseo.validas.length > 0 ? (
            <div>
              <h3 className="text-base font-bold text-marino-900">Primeros pacientes que se importarán</h3>
              <div className="mt-2 overflow-x-auto rounded-lg border border-linea">
                <table className="w-full text-left text-sm">
                  <thead className="bg-superficie-2 text-marino-900"><tr><th scope="col" className="px-3 py-2">Fila</th><th scope="col" className="px-3 py-2">Documento</th><th scope="col" className="px-3 py-2">Paciente</th><th scope="col" className="px-3 py-2">Celular</th></tr></thead>
                  <tbody className="divide-y divide-linea">
                    {parseo.validas.slice(0, 5).map((v) => (
                      <tr key={v.fila}><td className="datos px-3 py-2">{v.fila}</td><td className="datos px-3 py-2">{v.datos.tipo_documento} {v.datos.numero_documento}</td><td className="px-3 py-2">{v.datos.apellidos}, {v.datos.nombres}</td><td className="datos px-3 py-2">{v.datos.telefono_movil ?? "—"}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <Alert tone="aviso">No hay filas válidas para importar. Corrige el archivo o ajusta las columnas.</Alert>
          )}

          <div className="flex flex-wrap gap-3">
            <Button variant="fantasma" onClick={() => setPaso("mapear")}><ArrowLeft aria-hidden="true" className="size-5" />Ajustar columnas</Button>
            <Button disabled={parseo.validas.length === 0} onClick={() => void importar()}>
              Importar {parseo.validas.length.toLocaleString("es-CO")} {parseo.validas.length === 1 ? "paciente" : "pacientes"}
            </Button>
          </div>
        </section>
      ) : null}

      {paso === "importando" ? (
        <section className="grid gap-4 rounded-lg border border-linea bg-superficie p-5" aria-live="polite">
          <h2 className="text-lg font-bold text-marino-900">Importando…</h2>
          <div role="progressbar" aria-valuemin={0} aria-valuemax={progreso.total} aria-valuenow={progreso.hecho} aria-label="Avance de la importación" className="h-4 overflow-hidden rounded-full bg-marino-100">
            <div className="h-full bg-marino-900 transition-all" style={{ width: `${progreso.total ? (progreso.hecho / progreso.total) * 100 : 0}%` }} />
          </div>
          <p className="datos text-base text-tinta-suave">Lote {Math.min(progreso.hecho + 1, progreso.total)} de {progreso.total} · {informe.insertados.toLocaleString("es-CO")} pacientes guardados</p>
          {errorLote ? (
            <>
              <Alert tone="peligro" title="Se detuvo la importación">{errorLote}</Alert>
              <div><Button onClick={() => void importar()}>Reintentar desde el lote {progreso.hecho + 1}</Button></div>
            </>
          ) : <p className="text-sm text-tinta-suave">No cierres esta página hasta que termine.</p>}
        </section>
      ) : null}

      {paso === "listo" && parseo ? (
        <section className="grid gap-5 rounded-lg border border-linea bg-superficie p-5">
          <div className="flex items-center gap-3">
            <CircleCheck aria-hidden="true" className="size-8 text-exito" />
            <h2 className="text-xl font-bold text-marino-900">Importación terminada</h2>
          </div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tarjeta valor={informe.insertados} etiqueta="Pacientes importados" tono="exito" />
            <Tarjeta valor={informe.omitidosExistentes.length + parseo.duplicadasEnArchivo.length} etiqueta="Omitidos por documento repetido" tono={informe.omitidosExistentes.length + parseo.duplicadasEnArchivo.length ? "aviso" : "neutro"} />
            <Tarjeta valor={parseo.errores.length + informe.rechazadosServidor.length} etiqueta="Filas con errores" tono={parseo.errores.length + informe.rechazadosServidor.length ? "peligro" : "neutro"} />
            <Tarjeta valor={parseo.vacias} etiqueta="Filas vacías" tono="neutro" />
          </div>
          <div className="flex flex-wrap gap-3">
            <Button variant="secundario" onClick={descargarInforme}><Download aria-hidden="true" className="size-5" />Descargar informe (.xlsx)</Button>
            <LinkButton href="/pacientes">Ver pacientes</LinkButton>
            <Button variant="fantasma" onClick={reiniciar}>Importar otro archivo</Button>
          </div>
          <p className="text-sm text-tinta-suave">El informe lista cada fila con error y cada documento omitido para que lo corrijas y lo vuelvas a subir.</p>
        </section>
      ) : null}
    </div>
  );
}
