"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { agregarNota } from "@/app/(app)/pacientes/historia-actions";
import { guardarEvolucion } from "@/app/(app)/pacientes/clinica-actions";
import { AvisoRecuperado, confirmarDescarte, useGuardarBorrador, useRecuperado } from "@/components/borrador/borradores";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatoCie10, type DiagnosticoEntrada, type ProcedimientoEntrada } from "@/lib/historia/evolucion";
import { notaVacia, type NotaEvolucion } from "@/lib/historia/textos";
import { fechaHora } from "@/lib/historia/formato";
import type { DatosHistoria, Evolucion, OpcionCie10, OpcionCups } from "@/lib/historia/tipos";
import { AreaTexto, SelectDiente } from "./campos";
import { BuscarCie10 } from "./buscar-cie10";
import { BuscarCups } from "./buscar-cups";
import { BotonNota, NotasDe } from "./nota-aclaratoria";
import { TextosListos } from "./textos-listos";
import { nuevaLlave, SIN_RESPUESTA_REPETIBLE } from "@/lib/envio";
import { conRespuesta } from "@/lib/respuesta";

interface DxFila { tipo: "principal" | "relacionado"; opcion: OpcionCie10 | null; texto: string }
interface ProcFila { cups: OpcionCups | null; descripcion: string; diente: number | null; cantidad: number; observacion: string }
interface BorradorEvolucion { nota: NotaEvolucion; dx: DxFila[]; procs: ProcFila[]; libreProc: string; llave?: string }

const NOTA_VACIA: NotaEvolucion = { formato: "soap", subjetivo: "", objetivo: "", analisis: "", plan_manejo: "", nota_libre: "" };
const DX_VACIO: DxFila[] = [{ tipo: "principal", opcion: null, texto: "" }];

/** Una evolución ya guardada (solo lectura): nota, diagnósticos con código y nombre, procedimientos con CUPS y descripción. */
export function EvolucionTarjeta({ e, datos, onDatos, patientId }: { e: Evolucion; datos: DatosHistoria; onDatos?: (d: DatosHistoria) => void; patientId?: string }) {
  const notas = datos.notas.filter((n) => n.target_table === "clinical_evolutions" && n.target_id === e.id);
  const partes: Array<[string, string | null]> = e.formato === "soap"
    ? [["Subjetivo (lo que cuenta el paciente)", e.subjetivo], ["Objetivo (lo que se observa)", e.objetivo], ["Análisis", e.analisis], ["Plan", e.plan_manejo]]
    : [["Nota", e.nota_libre]];
  return (
    <article className="rounded-lg border border-linea bg-superficie p-4">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="datos text-lg font-bold text-marino-900">{fechaHora(e.created_at)}</h3>
        <span className="text-base">{e.profesional_nombre ?? "Usuario"}{e.profesional_registro ? <span className="datos text-tinta-suave"> · Reg. {e.profesional_registro}</span> : null}</span>
        <Badge tone="neutro">{e.formato === "soap" ? "SOAP" : "Nota libre"}</Badge>
      </header>
      <dl className="mt-3 grid grid-cols-1 gap-2 text-base">
        {partes.filter(([, v]) => v).map(([t, v]) => (
          <div key={t}><dt className="text-sm font-semibold text-tinta-suave">{t}</dt><dd className="whitespace-pre-line">{v}</dd></div>
        ))}
      </dl>
      {e.diagnosticos.length ? (
        <section aria-label="Diagnósticos" className="mt-3">
          <h4 className="text-base font-bold text-marino-900">Diagnósticos</h4>
          <ul className="mt-1 grid grid-cols-1 gap-1">
            {e.diagnosticos.map((d) => (
              <li key={d.id} className="flex flex-wrap items-baseline gap-x-2 text-base">
                {d.cie10_codigo ? <span className="datos font-bold text-marino-900">{formatoCie10(d.cie10_codigo)}</span> : null}
                <span>{d.descripcion}</span>
                <Badge tone={d.tipo === "principal" ? "marino" : "neutro"}>{d.tipo === "principal" ? "Principal" : "Relacionado"}</Badge>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {e.procedimientos.length ? (
        <section aria-label="Procedimientos realizados" className="mt-3">
          <h4 className="text-base font-bold text-marino-900">Procedimientos realizados</h4>
          <ul className="mt-1 grid grid-cols-1 gap-1">
            {e.procedimientos.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline gap-x-2 text-base">
                {p.cups_codigo ? <span className="datos font-bold text-marino-900">CUPS {p.cups_codigo}</span> : null}
                <span>{p.descripcion}</span>
                {p.diente ? <span className="datos text-tinta-suave">· diente {p.diente}</span> : null}
                {p.cantidad > 1 ? <span className="datos text-tinta-suave">· x{p.cantidad}</span> : null}
                {p.observacion ? <span className="text-tinta-suave">· {p.observacion}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <NotasDe notas={notas} />
      {datos.puedeEscribir && onDatos && patientId ? (
        <div className="mt-2">
          <BotonNota onGuardar={async (texto) => { const r = await conRespuesta(agregarNota(patientId, { tabla: "clinical_evolutions", id: e.id }, texto)); if (!r.ok) return r.error; onDatos(r.datos); return null; }} />
        </div>
      ) : null}
    </article>
  );
}

export function EvolucionesPanel({ patientId, datos, onDatos }: { patientId: string; datos: DatosHistoria; onDatos: (d: DatosHistoria) => void }) {
  const clave = `evolucion:${patientId}`;
  const recuperado = useRecuperado<BorradorEvolucion>(clave);
  const inicio = datos.puedeEscribir ? recuperado?.valor : undefined;
  const [abierto, setAbierto] = useState(!!inicio);
  const [recuperada, setRecuperada] = useState(!!inicio);
  const [nota, setNota] = useState<NotaEvolucion>(inicio?.nota ?? NOTA_VACIA);
  const [dx, setDx] = useState<DxFila[]>(inicio?.dx ?? DX_VACIO);
  const [procs, setProcs] = useState<ProcFila[]>(inicio?.procs ?? []);
  const [claveBuscador, setClaveBuscador] = useState(0);
  const [libreProc, setLibreProc] = useState(inicio?.libreProc ?? "");
  const [guardando, setGuardando] = useState(false);
  // Una por evolución, y viaja con el borrador: repetir el guardado no la duplica.
  const [llave, setLlave] = useState(() => inicio?.llave ?? nuevaLlave());
  const [error, setError] = useState<string | null>(null);
  const zonaNota = useRef<HTMLDivElement>(null);
  const { formato } = nota;
  const hay = abierto && (!notaVacia(nota) || dx.some((d) => d.opcion || d.texto.trim()) || procs.length > 0 || !!libreProc.trim());
  const olvidar = useGuardarBorrador(clave, { nota, dx, procs, libreProc, llave } satisfies BorradorEvolucion, hay);

  function limpiar() {
    setRecuperada(false);
    setLlave(nuevaLlave());
    setNota(NOTA_VACIA);
    setDx(DX_VACIO);
    setProcs([]);
    setLibreProc("");
    setError(null);
    setClaveBuscador((k) => k + 1);
  }

  async function guardar() {
    setGuardando(true);
    setError(null);
    const diagnosticos: DiagnosticoEntrada[] = dx.map((d) => ({ tipo: d.tipo, cie10_codigo: d.opcion?.codigo ?? null, descripcion: d.opcion ? null : d.texto }));
    const procedimientos: ProcedimientoEntrada[] = procs.map((p) => ({ cups_codigo: p.cups?.codigo ?? null, descripcion: p.cups ? null : p.descripcion, diente: p.diente, cantidad: p.cantidad, observacion: p.observacion }));
    const r = await conRespuesta(guardarEvolucion(patientId, { ...nota, diagnosticos, procedimientos }, llave), undefined, SIN_RESPUESTA_REPETIBLE);
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    olvidar();
    onDatos(r.datos);
    limpiar();
    setAbierto(false);
  }

  const relacionados = dx.filter((d) => d.tipo === "relacionado");
  const cambiaDx = (i: number, parcial: Partial<DxFila>) => setDx((l) => l.map((d, j) => (j === i ? { ...d, ...parcial } : d)));

  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-bold text-marino-900">Evoluciones</h2>
        {datos.puedeEscribir && !abierto ? <Button className="ml-auto" onClick={() => setAbierto(true)}><Plus aria-hidden="true" className="size-5" />Nueva evolución</Button> : null}
      </div>
      {!datos.puedeEscribir ? <Alert tone="info">Tu rol puede consultar las evoluciones, pero no registrarlas.</Alert> : null}

      {abierto ? (
        <section aria-labelledby="nueva-evo" className="grid grid-cols-1 gap-5 rounded-lg border-2 border-marino-900 bg-superficie p-4">
          <h3 id="nueva-evo" className="text-lg font-bold text-marino-900">Nueva evolución</h3>
          {recuperada ? <AvisoRecuperado onDescartar={limpiar} /> : null}

          <div role="group" aria-label="Formato de la nota" className="flex w-fit rounded-lg border border-marino-900">
            {([["soap", "Nota SOAP"], ["libre", "Texto libre"]] as const).map(([id, t]) => (
              <button key={id} type="button" aria-pressed={formato === id} onClick={() => setNota((n) => ({ ...n, formato: id }))} className={`min-h-11 px-4 text-base font-semibold first:rounded-l-md last:rounded-r-md ${formato === id ? "bg-marino-900 text-white" : "bg-superficie text-marino-900 hover:bg-marino-50"}`}>{t}</button>
            ))}
          </div>

          <TextosListos nota={nota} onNota={setNota} zona={zonaNota} propios={datos.textosEvolucion} onPropios={(textosEvolucion) => onDatos({ ...datos, textosEvolucion })} />

          <div ref={zonaNota}>
          {formato === "soap" ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <AreaTexto etiqueta="S · Subjetivo" ayuda="Lo que cuenta el paciente: motivo, dolor, molestias." valor={nota.subjetivo} onChange={(v) => setNota((n) => ({ ...n, subjetivo: v }))} max={4000} />
              <AreaTexto etiqueta="O · Objetivo" ayuda="Lo que usted observa y encuentra al examinar." valor={nota.objetivo} onChange={(v) => setNota((n) => ({ ...n, objetivo: v }))} max={4000} />
              <AreaTexto etiqueta="A · Análisis" ayuda="Su impresión diagnóstica." valor={nota.analisis} onChange={(v) => setNota((n) => ({ ...n, analisis: v }))} max={4000} />
              <AreaTexto etiqueta="P · Plan" ayuda="Qué se hará y las indicaciones." valor={nota.plan_manejo} onChange={(v) => setNota((n) => ({ ...n, plan_manejo: v }))} max={4000} />
            </div>
          ) : (
            <AreaTexto etiqueta="Nota de la evolución" valor={nota.nota_libre} onChange={(v) => setNota((n) => ({ ...n, nota_libre: v }))} max={8000} filas={6} />
          )}
          </div>

          <fieldset className="grid grid-cols-1 gap-3 rounded-lg border border-linea p-3">
            <legend className="px-1 text-base font-bold text-marino-900">Diagnósticos (CIE-10)</legend>
            <BuscarCie10 etiqueta="Diagnóstico principal *" valor={dx[0].opcion} onChange={(o) => cambiaDx(0, { opcion: o })} textoLibre={dx[0].texto} onTextoLibre={(t) => cambiaDx(0, { texto: t })} catalogoConDatos={datos.cie10ConDatos} />
            {relacionados.length ? <h4 className="text-base font-semibold">Diagnósticos relacionados</h4> : null}
            {dx.map((d, i) => d.tipo === "relacionado" ? (
              <div key={i} className="flex items-end gap-2">
                <div className="min-w-0 flex-1"><BuscarCie10 etiqueta={`Relacionado ${dx.slice(1, i + 1).length}`} valor={d.opcion} onChange={(o) => cambiaDx(i, { opcion: o })} textoLibre={d.texto} onTextoLibre={(t) => cambiaDx(i, { texto: t })} catalogoConDatos={datos.cie10ConDatos} /></div>
                <Button variant="fantasma" aria-label={`Quitar el diagnóstico relacionado ${dx.slice(1, i + 1).length}`} onClick={() => setDx((l) => l.filter((_, j) => j !== i))}><Trash2 aria-hidden="true" className="size-5" /></Button>
              </div>
            ) : null)}
            <div><Button variant="secundario" onClick={() => setDx((l) => [...l, { tipo: "relacionado", opcion: null, texto: "" }])} disabled={dx.length >= 10}><Plus aria-hidden="true" className="size-5" />Agregar diagnóstico relacionado</Button></div>
          </fieldset>

          <fieldset className="grid grid-cols-1 gap-3 rounded-lg border-2 border-marino-300 bg-marino-50/40 p-3">
            <legend className="px-1 text-base font-bold text-marino-900">Procedimientos realizados (CUPS)</legend>
            {procs.length ? (
              <ol className="grid grid-cols-1 gap-2" aria-label="Procedimientos agregados">
                {procs.map((p, i) => (
                  <li key={i} className="grid grid-cols-1 gap-2 rounded-lg border border-linea bg-superficie p-3 md:grid-cols-[1fr_230px_110px_auto] md:items-end">
                    <div>
                      <p className="text-base font-semibold">{p.cups ? <><span className="datos text-marino-900">{p.cups.codigo}</span> · {p.cups.descripcion}</> : p.descripcion}</p>
                      <div className="mt-2"><Label htmlFor={`obs-${i}`}>Observación (opcional)</Label><Input id={`obs-${i}`} value={p.observacion} maxLength={1000} onChange={(e) => setProcs((l) => l.map((x, j) => (j === i ? { ...x, observacion: e.target.value } : x)))} /></div>
                    </div>
                    <SelectDiente valor={p.diente} onChange={(d) => setProcs((l) => l.map((x, j) => (j === i ? { ...x, diente: d } : x)))} />
                    <div><Label htmlFor={`cant-${i}`}>Cantidad</Label><Input id={`cant-${i}`} type="number" min={1} max={99} value={p.cantidad} onChange={(e) => setProcs((l) => l.map((x, j) => (j === i ? { ...x, cantidad: Math.max(1, Number(e.target.value) || 1) } : x)))} /></div>
                    <Button variant="fantasma" aria-label={`Quitar el procedimiento ${p.cups?.codigo ?? p.descripcion}`} onClick={() => setProcs((l) => l.filter((_, j) => j !== i))}><Trash2 aria-hidden="true" className="size-5" /></Button>
                  </li>
                ))}
              </ol>
            ) : <p className="text-base text-tinta-suave">Aún no hay procedimientos. Busque el código CUPS y tóquelo para agregarlo.</p>}
            {datos.cupsConDatos ? (
              <BuscarCups key={claveBuscador} valor={null} obligatorio={false} catalogoConDatos etiqueta="Agregar procedimiento: busque el código CUPS" ayuda="Escriba el código o parte del nombre (por ejemplo «resina» o «extracción»). Salen primero los odontológicos más usados en su clínica." onChange={(o) => { if (!o) return; setProcs((l) => [...l, { cups: o, descripcion: o.descripcion, diente: null, cantidad: 1, observacion: "" }]); setClaveBuscador((k) => k + 1); }} />
            ) : (
              <div>
                <Label htmlFor="proc-libre">Agregar procedimiento (el catálogo CUPS aún no está cargado)</Label>
                <div className="flex gap-2">
                  <Input id="proc-libre" value={libreProc} maxLength={1000} onChange={(e) => setLibreProc(e.target.value)} placeholder="Describa el procedimiento" />
                  <Button variant="secundario" disabled={!libreProc.trim()} onClick={() => { setProcs((l) => [...l, { cups: null, descripcion: libreProc.trim(), diente: null, cantidad: 1, observacion: "" }]); setLibreProc(""); }}>Agregar</Button>
                </div>
              </div>
            )}
          </fieldset>

          {error ? <Alert tone="peligro">{error}</Alert> : null}
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => void guardar()} loading={guardando} loadingText="Guardando…">Guardar evolución</Button>
            <Button variant="fantasma" onClick={() => { if (!confirmarDescarte(hay)) return; limpiar(); setAbierto(false); }} disabled={guardando}>Cancelar</Button>
          </div>
          <p className="text-sm text-tinta-suave">Una vez guardada la evolución no se edita ni se borra: para corregir se agrega una nota aclaratoria.</p>
        </section>
      ) : null}

      {datos.evoluciones.length ? (
        <div className="grid grid-cols-1 gap-3">{datos.evoluciones.map((e) => <EvolucionTarjeta key={e.id} e={e} datos={datos} onDatos={onDatos} patientId={patientId} />)}</div>
      ) : (
        <p className="rounded-lg border border-dashed border-linea-fuerte p-4 text-base text-tinta-suave">Todavía no hay evoluciones. {datos.puedeEscribir ? "Toque «Nueva evolución» para registrar la atención de hoy." : ""}</p>
      )}
    </div>
  );
}
