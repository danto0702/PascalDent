"use client";

import { Minus, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { anularEntradaOdonto, agregarNota, registrarEntradaOdonto } from "@/app/(app)/pacientes/historia-actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/cn";
import { validarMotivo } from "@/lib/historia/entrada";
import { fechaHora } from "@/lib/historia/formato";
import {
  calcularEstado, colorEntrada, COLOR_AZUL, COLOR_ROJO, esTemporal, etiquetaSuperficie, filtrarCondiciones, letraSuperficie, listaCronologica,
  SUPERFICIES, TIPO_LABEL, type Dentadura, type Superficie, type TipoEntrada,
} from "@/lib/historia/odontograma";
import type { DatosHistoria, OpcionCups } from "@/lib/historia/tipos";
import { BotonNota, NotasDe } from "./nota-aclaratoria";
import { BuscarCups } from "./buscar-cups";
import { OdontogramaSvg, type SeleccionDiente } from "./odontograma-svg";
import { Patrones, rellenoSuperficie, simboloDiente } from "./simbolos";
import { conRespuesta } from "@/lib/respuesta";

// «Tratamiento realizado» va primero y con el nombre completo: es lo que se registra al atender y lleva código CUPS.
const TIPOS: Array<{ id: TipoEntrada; etiqueta: string }> = [
  { id: "tratamiento_realizado", etiqueta: "Tratamiento realizado" },
  { id: "plan", etiqueta: "Plan de tratamiento" },
  { id: "hallazgo", etiqueta: "Hallazgo" },
  { id: "diagnostico_inicial", etiqueta: "Diagnóstico inicial" },
];

const BADGE: Record<TipoEntrada, "neutro" | "info" | "exito" | "peligro"> = { diagnostico_inicial: "neutro", hallazgo: "info", tratamiento_realizado: "exito", plan: "peligro" };

function Leyenda({ condiciones }: { condiciones: DatosHistoria["condiciones"] }) {
  return (
    <section aria-label="Leyenda" className="rounded-lg border border-linea bg-superficie p-4">
      <h3 className="text-base font-bold text-marino-900">Leyenda</h3>
      <ul className="mt-2 grid gap-1.5 text-base">
        <li className="flex items-center gap-2"><span aria-hidden="true" className="size-4 rounded-sm" style={{ background: COLOR_ROJO }} />Rojo: caries, hallazgo pendiente o plan de tratamiento</li>
        <li className="flex items-center gap-2"><span aria-hidden="true" className="size-4 rounded-sm" style={{ background: COLOR_AZUL }} />Azul: tratamiento realizado o restauración existente</li>
        <li className="flex items-center gap-2"><span aria-hidden="true" className="size-4 rounded-sm bg-[#475A6E]" />Gris: otros hallazgos (ausente, erupción…)</li>
      </ul>
      <ul className="mt-3 grid grid-cols-1 gap-y-1 text-sm">
        {condiciones.map((c) => (
          <li key={c.code} className="flex items-center gap-2">
            <svg width={22} height={22} viewBox="0 0 22 22" aria-hidden="true" fill="none">
              {c.ambito === "superficie" ? (
                <>
                  <Patrones colores={[c.color]} prefijo="leg" />
                  <rect x={2} y={2} width={18} height={18} rx={2} {...rellenoSuperficie(c.simbolo, c.color, "leg")} />
                </>
              ) : (
                <g transform="scale(0.5)">{simboloDiente(c.simbolo, 44, c.color, true)}</g>
              )}
            </svg>
            <span>{c.nombre}</span><span className="ml-auto text-tinta-suave">{c.ambito === "diente" ? "diente" : "superficie"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function OdontogramaPanel({ patientId, datos, onDatos }: { patientId: string; datos: DatosHistoria; onDatos: (d: DatosHistoria) => void }) {
  const [dentadura, setDentadura] = useState<Dentadura>("permanente");
  const [vista, setVista] = useState<"actual" | "inicial">("actual");
  const [zoom, setZoom] = useState(1);
  const [sel, setSel] = useState<SeleccionDiente | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [condicion, setCondicion] = useState<string | null>(null);
  const [tipo, setTipo] = useState<TipoEntrada | null>(null);
  const [cups, setCups] = useState<OpcionCups | null>(null);
  const [observacion, setObservacion] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [anulando, setAnulando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");

  const estado = useMemo(() => calcularEstado(datos.entradas, { inicial: vista === "inicial" }), [datos.entradas, vista]);
  const lista = useMemo(() => listaCronologica(datos.entradas), [datos.entradas]);
  const nombres = useMemo(() => new Map(datos.condiciones.map((c) => [c.code, c])), [datos.condiciones]);
  const puedeEditar = datos.puedeEscribir && vista === "actual";
  const ambito = sel?.superficie === null ? "diente" : "superficie";
  const opciones = useMemo(() => (sel ? filtrarCondiciones(datos.condiciones, ambito, busqueda) : []), [datos.condiciones, sel, ambito, busqueda]);
  const lleva = tipo === "tratamiento_realizado" || tipo === "plan";

  function elegir(s: SeleccionDiente) {
    setSel(s);
    setCondicion(null);
    setError(null);
    setBusqueda("");
    setTipo((t) => t ?? (datos.entradas.length === 0 ? "diagnostico_inicial" : "hallazgo"));
  }
  function cambiarSuperficie(s: Superficie | null) {
    if (sel) elegir({ diente: sel.diente, superficie: s });
  }

  async function guardar() {
    if (!sel || !condicion || !tipo) return setError("Elige la condición y el tipo de registro.");
    setGuardando(true);
    setError(null);
    const r = await conRespuesta(registrarEntradaOdonto(patientId, { diente: sel.diente, superficie: sel.superficie, condition_code: condicion, tipo, cups_codigo: lleva ? (cups?.codigo ?? null) : null, observacion: observacion || null }));
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    onDatos(r.datos);
    setSel(null); setCondicion(null); setCups(null); setObservacion(""); setTipo(null);
  }

  async function anular(id: string) {
    const falla = validarMotivo(motivo);
    if (falla) return setError(falla);
    setGuardando(true);
    const r = await conRespuesta(anularEntradaOdonto(patientId, id, motivo));
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    onDatos(r.datos);
    setAnulando(null); setMotivo(""); setError(null);
  }

  const etiquetaSel = sel ? `Diente ${sel.diente}${sel.superficie ? ` · superficie ${etiquetaSuperficie(sel.diente, sel.superficie)}` : " completo"}` : "";

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Dentición" className="flex rounded-lg border border-marino-900">
          {(["permanente", "temporal"] as const).map((d) => (
            <button key={d} type="button" aria-pressed={dentadura === d} onClick={() => { setDentadura(d); setSel(null); }} className={cn("min-h-11 px-4 text-base font-semibold first:rounded-l-md last:rounded-r-md", dentadura === d ? "bg-marino-900 text-white" : "bg-superficie text-marino-900 hover:bg-marino-50")}>{d === "permanente" ? "Permanente" : "Temporal"}</button>
          ))}
        </div>
        <div role="group" aria-label="Qué odontograma ver" className="flex rounded-lg border border-marino-900">
          {(["inicial", "actual"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={vista === v} onClick={() => { setVista(v); if (v === "inicial") setSel(null); }} className={cn("min-h-11 px-4 text-base font-semibold first:rounded-l-md last:rounded-r-md", vista === v ? "bg-marino-900 text-white" : "bg-superficie text-marino-900 hover:bg-marino-50")}>{v === "inicial" ? "Inicial" : "Actual"}</button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1" role="group" aria-label="Zoom">
          <Button variant="secundario" aria-label="Alejar" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(1)))}><Minus aria-hidden="true" className="size-5" /></Button>
          <span className="datos w-14 text-center text-base font-semibold" aria-live="polite">{Math.round(zoom * 100)} %</span>
          <Button variant="secundario" aria-label="Acercar" onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.2).toFixed(1)))}><Plus aria-hidden="true" className="size-5" /></Button>
        </div>
      </div>

      {vista === "inicial" ? <Alert tone="info">Estás viendo el odontograma inicial (solo el diagnóstico inicial). Cambia a «Actual» para registrar.</Alert> : null}
      {!datos.puedeEscribir ? <Alert tone="info">Tu rol puede consultar el odontograma, pero no registrar en él.</Alert> : null}

      <div className="overflow-x-auto rounded-lg border border-linea bg-superficie p-3 text-marino-900" tabIndex={0} aria-label="Odontograma, desplázate para ver todos los dientes">
        <OdontogramaSvg dentadura={dentadura} estado={estado} condiciones={datos.condiciones} seleccion={sel} onSelect={vista === "actual" ? elegir : undefined} zoom={zoom} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid content-start gap-5">
          {puedeEditar && sel ? (
            <section aria-labelledby="nuevo-registro" className="grid gap-4 rounded-lg border-2 border-marino-900 bg-superficie p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 id="nuevo-registro" className="text-lg font-bold text-marino-900">{etiquetaSel}{esTemporal(sel.diente) ? " (temporal)" : ""}</h3>
                <Button variant="fantasma" className="ml-auto" onClick={() => setSel(null)}>Cerrar</Button>
              </div>
              <div role="group" aria-label="Parte del diente" className="flex flex-wrap gap-2">
                {SUPERFICIES.map((s) => (
                  <button key={s} type="button" aria-pressed={sel.superficie === s} onClick={() => cambiarSuperficie(s)} className={cn("min-h-11 min-w-11 rounded-lg border-2 px-3 text-base font-bold", sel.superficie === s ? "border-marino-900 bg-marino-900 text-white" : "border-linea-fuerte hover:bg-marino-50")} title={etiquetaSuperficie(sel.diente, s)}>{letraSuperficie(sel.diente, s)}</button>
                ))}
                <button type="button" aria-pressed={sel.superficie === null} onClick={() => cambiarSuperficie(null)} className={cn("min-h-11 rounded-lg border-2 px-3 text-base font-bold", sel.superficie === null ? "border-marino-900 bg-marino-900 text-white" : "border-linea-fuerte hover:bg-marino-50")}>Diente completo</button>
              </div>
              <div>
                <Label htmlFor="busca-cond">1. Condición</Label>
                <Input id="busca-cond" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar: caries, resina, corona…" autoComplete="off" />
                <ul aria-label="Condiciones" className="mt-2 grid max-h-52 gap-1 overflow-y-auto sm:grid-cols-2">
                  {opciones.map((c) => (
                    <li key={c.code}>
                      <button type="button" aria-pressed={condicion === c.code} onClick={() => setCondicion(c.code)} className={cn("flex min-h-11 w-full items-center gap-2 rounded-lg border-2 px-3 text-left text-base font-semibold", condicion === c.code ? "border-marino-900 bg-marino-50" : "border-linea hover:bg-marino-50")}>
                        <span aria-hidden="true" className="size-4 rounded-sm" style={{ background: c.color }} />{c.nombre}
                      </button>
                    </li>
                  ))}
                  {!opciones.length ? <li className="py-2 text-base text-tinta-suave">Ninguna condición coincide.</li> : null}
                </ul>
              </div>
              <div>
                <p className="mb-1 text-base font-semibold">2. Tipo de registro</p>
                <p className="mb-2 text-base text-tinta-suave">Para lo que acaba de hacer, elija «Tratamiento realizado»: pedirá su código CUPS.</p>
                <div role="group" aria-label="Tipo de registro" className="flex flex-wrap gap-2">
                  {TIPOS.map((t) => (
                    <button key={t.id} type="button" aria-pressed={tipo === t.id} onClick={() => setTipo(t.id)} className={cn("min-h-11 rounded-lg border-2 px-4 text-base font-semibold", tipo === t.id ? "border-marino-900 bg-marino-900 text-white" : "border-linea-fuerte hover:bg-marino-50")}>{t.etiqueta}</button>
                  ))}
                </div>
              </div>
              {lleva ? (
                <div className="rounded-lg border-2 border-marino-300 bg-marino-50/50 p-3">
                  <BuscarCups
                    valor={cups} onChange={setCups} obligatorio={tipo === "tratamiento_realizado"} catalogoConDatos={datos.cupsConDatos}
                    etiqueta="3. Código CUPS del procedimiento"
                    ayuda={tipo === "tratamiento_realizado" ? "Busque por código o por nombre (por ejemplo «resina» o «extracción») y toque el procedimiento. Es obligatorio." : "Opcional: el código CUPS del procedimiento que se planea."}
                  />
                </div>
              ) : null}
              <div>
                <Label htmlFor="obs-odo">Observación (opcional)</Label>
                <Input id="obs-odo" value={observacion} onChange={(e) => setObservacion(e.target.value)} maxLength={1000} />
              </div>
              {error ? <Alert tone="peligro">{error}</Alert> : null}
              <div><Button onClick={() => void guardar()} loading={guardando} loadingText="Guardando…" disabled={!condicion || !tipo}>Guardar en la historia</Button></div>
            </section>
          ) : puedeEditar ? (
            <p className="rounded-lg border border-dashed border-linea-fuerte p-4 text-base text-tinta-suave">Toca un diente (su número) o una de sus cinco superficies para registrar un hallazgo, un tratamiento realizado o un plan.</p>
          ) : null}

          <section aria-labelledby="entradas-odo" className="rounded-lg border border-linea bg-superficie p-4">
            <h3 id="entradas-odo" className="text-lg font-bold text-marino-900">Entradas del odontograma</h3>
            {error && !sel ? <Alert tone="peligro" className="mt-2">{error}</Alert> : null}
            {lista.length ? (
              <ol className="mt-3 divide-y divide-linea">
                {lista.map((e) => {
                  const c = nombres.get(e.condition_code);
                  const notas = datos.notas.filter((n) => n.target_table === "odontogram_entries" && n.target_id === e.id);
                  const color = c ? colorEntrada(e.tipo, c.color) : "#475A6E";
                  return (
                    <li key={e.id} className="py-3">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span aria-hidden="true" className="size-4 shrink-0 rounded-sm" style={{ background: color }} />
                        <span className={cn("datos text-base font-bold", (e.anulada || e.estado === "anulacion") && "text-tinta-suave")}>
                          {e.estado === "anulacion" ? "Anulación · " : ""}Diente {e.diente}{e.superficie ? ` · ${etiquetaSuperficie(e.diente, e.superficie)}` : ""}
                        </span>
                        <span className={cn("text-base", e.anulada && "line-through")}>{c?.nombre ?? e.condition_code}</span>
                        <Badge tone={BADGE[e.tipo]}>{TIPO_LABEL[e.tipo]}</Badge>
                        {e.anulada ? <Badge tone="neutro">Anulada</Badge> : null}
                        {e.cups_codigo ? <span className="text-base"><span className="datos font-semibold text-marino-900">CUPS {e.cups_codigo}</span>{datos.cupsDescripciones[e.cups_codigo] ? <> · {datos.cupsDescripciones[e.cups_codigo]}</> : null}</span> : null}
                      </div>
                      <p className="datos mt-0.5 text-sm text-tinta-suave">{e.autor ?? "Usuario"} · {fechaHora(e.created_at)}</p>
                      {e.motivo ? <p className="mt-0.5 text-base"><span className="font-semibold">Motivo:</span> {e.motivo}</p> : null}
                      {e.observacion ? <p className="mt-0.5 text-base text-tinta-suave">{e.observacion}</p> : null}
                      <NotasDe notas={notas} />
                      {datos.puedeEscribir ? (
                        <div className="mt-1 flex flex-wrap items-start gap-2">
                          {e.estado === "activo" && !e.anulada && anulando !== e.id ? <Button variant="fantasma" onClick={() => { setAnulando(e.id); setMotivo(""); setError(null); }}>Anular</Button> : null}
                          <BotonNota onGuardar={async (texto) => { const r = await conRespuesta(agregarNota(patientId, { tabla: "odontogram_entries", id: e.id }, texto)); if (!r.ok) return r.error; onDatos(r.datos); return null; }} />
                        </div>
                      ) : null}
                      {anulando === e.id ? (
                        <div className="mt-2 grid gap-2 rounded-lg border border-peligro-borde bg-peligro-fondo p-3">
                          <Label htmlFor={`mot-${e.id}`}>Motivo de la anulación *</Label>
                          <Input id={`mot-${e.id}`} value={motivo} onChange={(x) => setMotivo(x.target.value)} autoFocus />
                          <p className="text-sm text-tinta-suave">La entrada no se borra: se agrega otra que la anula, con tu nombre y este motivo.</p>
                          {error ? <Alert tone="peligro">{error}</Alert> : null}
                          <div className="flex gap-2"><Button variant="peligro" onClick={() => void anular(e.id)} loading={guardando} loadingText="Anulando…">Anular entrada</Button><Button variant="fantasma" onClick={() => setAnulando(null)}>Cancelar</Button></div>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="mt-2 text-base text-tinta-suave">Todavía no hay entradas. Empieza con el diagnóstico inicial: toca un diente en el odontograma.</p>
            )}
          </section>
        </div>
        <Leyenda condiciones={datos.condiciones} />
      </div>
    </div>
  );
}

