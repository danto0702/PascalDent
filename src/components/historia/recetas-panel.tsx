"use client";

import { Plus, Printer, Trash2 } from "lucide-react";
import { useState } from "react";
import { agregarNota } from "@/app/(app)/pacientes/historia-actions";
import { anularReceta, guardarReceta } from "@/app/(app)/pacientes/clinica-actions";
import { AvisoRecuperado, confirmarDescarte, useGuardarBorrador, useRecuperado } from "@/components/borrador/borradores";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LinkButton } from "@/components/ui/link-button";
import { Select } from "@/components/ui/select";
import { validarMotivo } from "@/lib/historia/entrada";
import { formatoCie10 } from "@/lib/historia/evolucion";
import { fechaHora } from "@/lib/historia/formato";
import { resumenItem, VIAS_RECETA, type ItemRecetaEntrada } from "@/lib/historia/receta";
import type { DatosHistoria, Receta } from "@/lib/historia/tipos";
import { AreaTexto } from "./campos";
import { BotonNota, NotasDe } from "./nota-aclaratoria";
import { nuevaLlave, SIN_RESPUESTA_REPETIBLE } from "@/lib/envio";
import { conRespuesta } from "@/lib/respuesta";

interface BorradorReceta { evolucion: string; diagnostico: string; generales: string; items: ItemRecetaEntrada[]; llave?: string }

const ITEM_VACIO: ItemRecetaEntrada = { medicamento: "", presentacion: "", dosis: "", frecuencia: "", via: "Oral", duracion: "", cantidad: "", indicaciones: "" };

function Campo({ id, etiqueta, valor, onChange, max, placeholder, requerido }: { id: string; etiqueta: string; valor: string; onChange: (v: string) => void; max: number; placeholder?: string; requerido?: boolean }) {
  return (
    <div>
      <Label htmlFor={id}>{etiqueta}{requerido ? " *" : ""}</Label>
      <Input id={id} value={valor} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
    </div>
  );
}

export function RecetasPanel({ patientId, datos, onDatos }: { patientId: string; datos: DatosHistoria; onDatos: (d: DatosHistoria) => void }) {
  const clave = `receta:${patientId}`;
  const recuperado = useRecuperado<BorradorReceta>(clave);
  const inicio = datos.puedeEscribir ? recuperado?.valor : undefined;
  const [abierto, setAbierto] = useState(!!inicio);
  const [recuperada, setRecuperada] = useState(!!inicio);
  const [evolucion, setEvolucion] = useState(inicio?.evolucion ?? "");
  const [diagnostico, setDiagnostico] = useState(inicio?.diagnostico ?? "");
  const [generales, setGenerales] = useState(inicio?.generales ?? "");
  const [items, setItems] = useState<ItemRecetaEntrada[]>(inicio?.items ?? [{ ...ITEM_VACIO }]);
  const [llave, setLlave] = useState(() => inicio?.llave ?? nuevaLlave());
  const hay = abierto && (!!evolucion || !!diagnostico.trim() || !!generales.trim() || items.length > 1 || JSON.stringify(items[0]) !== JSON.stringify(ITEM_VACIO));
  const olvidar = useGuardarBorrador(clave, { evolucion, diagnostico, generales, items, llave } satisfies BorradorReceta, hay);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nueva, setNueva] = useState<string | null>(null);
  const [anulando, setAnulando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");

  function limpiar() {
    setRecuperada(false);
    setLlave(nuevaLlave());
    setEvolucion(""); setDiagnostico(""); setGenerales(""); setItems([{ ...ITEM_VACIO }]); setError(null);
  }

  function elegirEvolucion(id: string) {
    setEvolucion(id);
    const e = datos.evoluciones.find((x) => x.id === id);
    const p = e?.diagnosticos.find((d) => d.tipo === "principal");
    if (p && !diagnostico.trim()) setDiagnostico([p.cie10_codigo ? formatoCie10(p.cie10_codigo) : "", p.descripcion].filter(Boolean).join(" "));
  }
  const cambia = (i: number, parcial: Partial<ItemRecetaEntrada>) => setItems((l) => l.map((x, j) => (j === i ? { ...x, ...parcial } : x)));

  async function guardar() {
    setGuardando(true);
    setError(null);
    const r = await conRespuesta(guardarReceta(patientId, { evolution_id: evolucion || null, diagnostico, indicaciones_generales: generales, items }, llave), undefined, SIN_RESPUESTA_REPETIBLE);
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    olvidar();
    onDatos(r.datos);
    setNueva(r.recetaId ?? null);
    setAbierto(false);
    limpiar();
  }

  async function anular(r: Receta) {
    const falla = validarMotivo(motivo);
    if (falla) return setError(falla);
    setGuardando(true);
    const res = await conRespuesta(anularReceta(patientId, r.id, motivo));
    setGuardando(false);
    if (!res.ok) return setError(res.error);
    onDatos(res.datos);
    setAnulando(null); setMotivo(""); setError(null);
  }

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-bold text-marino-900">Formulación (recetas)</h2>
        {datos.puedeEscribir && !abierto ? <Button className="ml-auto" onClick={() => { setAbierto(true); setNueva(null); }}><Plus aria-hidden="true" className="size-5" />Nueva receta</Button> : null}
      </div>
      {!datos.puedeEscribir ? <Alert tone="info">Tu rol puede consultar las recetas, pero no crearlas.</Alert> : null}
      {nueva ? (
        <Alert tone="exito" title="Receta guardada">
          <LinkButton href={`/pacientes/${patientId}/recetas/${nueva}/imprimir`} target="_blank" variant="secundario" className="mt-2"><Printer aria-hidden="true" className="size-5" />Imprimir la receta</LinkButton>
        </Alert>
      ) : null}

      {abierto ? (
        <section aria-labelledby="nueva-rx" className="grid gap-4 rounded-lg border-2 border-marino-900 bg-superficie p-4">
          <h3 id="nueva-rx" className="text-lg font-bold text-marino-900">Nueva receta</h3>
          {recuperada ? <AvisoRecuperado onDescartar={limpiar} /> : null}
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <Label htmlFor="rx-evo">Evolución relacionada (opcional)</Label>
              <Select id="rx-evo" value={evolucion} onChange={(e) => elegirEvolucion(e.target.value)}>
                <option value="">Ninguna</option>
                {datos.evoluciones.map((e) => <option key={e.id} value={e.id}>{fechaHora(e.created_at)}{e.diagnosticos[0] ? ` · ${e.diagnosticos[0].descripcion}`.slice(0, 60) : ""}</option>)}
              </Select>
            </div>
            <Campo id="rx-dx" etiqueta="Diagnóstico (opcional)" valor={diagnostico} onChange={setDiagnostico} max={500} />
          </div>

          <ol className="grid gap-3" aria-label="Medicamentos">
            {items.map((it, i) => (
              <li key={i} className="grid gap-3 rounded-lg border border-linea bg-superficie-2 p-3">
                <div className="flex items-center gap-2"><h4 className="text-base font-bold text-marino-900">Medicamento {i + 1}</h4>
                  {items.length > 1 ? <Button variant="fantasma" className="ml-auto" aria-label={`Quitar el medicamento ${i + 1}`} onClick={() => setItems((l) => l.filter((_, j) => j !== i))}><Trash2 aria-hidden="true" className="size-5" />Quitar</Button> : null}
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <Campo id={`rx-med-${i}`} etiqueta="Medicamento (nombre genérico)" requerido valor={it.medicamento} onChange={(v) => cambia(i, { medicamento: v })} max={200} placeholder="Ibuprofeno" />
                  <Campo id={`rx-pre-${i}`} etiqueta="Presentación" valor={it.presentacion ?? ""} onChange={(v) => cambia(i, { presentacion: v })} max={200} placeholder="Tableta 400 mg" />
                  <Campo id={`rx-dos-${i}`} etiqueta="Dosis" valor={it.dosis ?? ""} onChange={(v) => cambia(i, { dosis: v })} max={200} placeholder="1 tableta" />
                  <Campo id={`rx-fre-${i}`} etiqueta="Frecuencia" valor={it.frecuencia ?? ""} onChange={(v) => cambia(i, { frecuencia: v })} max={200} placeholder="Cada 8 horas" />
                  <div><Label htmlFor={`rx-via-${i}`}>Vía</Label><Select id={`rx-via-${i}`} value={it.via ?? ""} onChange={(e) => cambia(i, { via: e.target.value })}><option value="">Sin indicar</option>{VIAS_RECETA.map((v) => <option key={v} value={v}>{v}</option>)}</Select></div>
                  <Campo id={`rx-dur-${i}`} etiqueta="Duración" valor={it.duracion ?? ""} onChange={(v) => cambia(i, { duracion: v })} max={200} placeholder="3 días" />
                  <Campo id={`rx-can-${i}`} etiqueta="Cantidad total" valor={it.cantidad ?? ""} onChange={(v) => cambia(i, { cantidad: v })} max={100} placeholder="9 (nueve) tabletas" />
                  <Campo id={`rx-ind-${i}`} etiqueta="Indicaciones" valor={it.indicaciones ?? ""} onChange={(v) => cambia(i, { indicaciones: v })} max={1000} placeholder="Tomar con las comidas" />
                </div>
              </li>
            ))}
          </ol>
          <div><Button variant="secundario" onClick={() => setItems((l) => [...l, { ...ITEM_VACIO }])} disabled={items.length >= 20}><Plus aria-hidden="true" className="size-5" />Agregar otro medicamento</Button></div>
          <AreaTexto etiqueta="Indicaciones generales (opcional)" valor={generales} onChange={setGenerales} max={2000} />
          {error ? <Alert tone="peligro">{error}</Alert> : null}
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => void guardar()} loading={guardando} loadingText="Guardando…">Guardar receta</Button>
            <Button variant="fantasma" onClick={() => { if (!confirmarDescarte(hay)) return; limpiar(); setAbierto(false); }} disabled={guardando}>Cancelar</Button>
          </div>
          <p className="text-sm text-tinta-suave">Una receta guardada no se edita: si hay un error, se anula con su motivo y se crea otra.</p>
        </section>
      ) : null}

      {datos.recetas.length ? (
        <ul className="grid gap-3">
          {datos.recetas.map((r) => {
            const notas = datos.notas.filter((n) => n.target_table === "prescriptions" && n.target_id === r.id);
            return (
              <li key={r.id} className="rounded-lg border border-linea bg-superficie p-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h3 className="datos text-lg font-bold text-marino-900">Receta N.º {r.consecutivo}</h3>
                  <span className="datos text-base">{fechaHora(r.created_at)}</span>
                  <span className="text-base text-tinta-suave">{r.profesional_nombre ?? "Usuario"}</span>
                  {r.anulacion ? <Badge tone="peligro">Anulada</Badge> : null}
                  <LinkButton href={`/pacientes/${patientId}/recetas/${r.id}/imprimir`} target="_blank" variant="secundario" className="ml-auto"><Printer aria-hidden="true" className="size-5" />Imprimir</LinkButton>
                </div>
                {r.diagnostico ? <p className="mt-1 text-base"><span className="font-semibold">Diagnóstico:</span> {r.diagnostico}</p> : null}
                <ul className={`mt-2 grid gap-1 text-base ${r.anulacion ? "line-through decoration-1" : ""}`}>
                  {r.items.map((i) => <li key={i.id}>{resumenItem(i)}{i.cantidad ? ` · cant. ${i.cantidad}` : ""}</li>)}
                </ul>
                {r.anulacion ? <p className="mt-2 text-base"><span className="font-semibold text-peligro">Anulada</span> por {r.anulacion.autor ?? "Usuario"} el {fechaHora(r.anulacion.created_at)}. Motivo: {r.anulacion.motivo}</p> : null}
                <NotasDe notas={notas} />
                {datos.puedeEscribir ? (
                  <div className="mt-2 flex flex-wrap items-start gap-2">
                    {!r.anulacion && anulando !== r.id ? <Button variant="fantasma" onClick={() => { setAnulando(r.id); setMotivo(""); setError(null); }}>Anular receta</Button> : null}
                    <BotonNota onGuardar={async (texto) => { const x = await conRespuesta(agregarNota(patientId, { tabla: "prescriptions", id: r.id }, texto)); if (!x.ok) return x.error; onDatos(x.datos); return null; }} />
                  </div>
                ) : null}
                {anulando === r.id ? (
                  <div className="mt-2 grid gap-2 rounded-lg border border-peligro-borde bg-peligro-fondo p-3">
                    <Label htmlFor={`rx-mot-${r.id}`}>Motivo de la anulación *</Label>
                    <Input id={`rx-mot-${r.id}`} value={motivo} onChange={(e) => setMotivo(e.target.value)} autoFocus />
                    <p className="text-sm text-tinta-suave">La receta no se borra: queda marcada como anulada, con tu nombre y este motivo.</p>
                    {error ? <Alert tone="peligro">{error}</Alert> : null}
                    <div className="flex gap-2"><Button variant="peligro" onClick={() => void anular(r)} loading={guardando} loadingText="Anulando…">Anular receta</Button><Button variant="fantasma" onClick={() => setAnulando(null)}>Cancelar</Button></div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed border-linea-fuerte p-4 text-base text-tinta-suave">Todavía no hay recetas. {datos.puedeEscribir ? "Toque «Nueva receta» para formular." : ""}</p>
      )}
    </div>
  );
}
