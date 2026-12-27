"use client";

import { CheckCheck } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ANTECEDENTES, HABITOS, SIGNOS, ZONAS_EXAMEN, calcularAlertas, completarExamen, completarNo, sinResponder, validarAnamnesis, type EntradaAnamnesis } from "@/lib/historia/anamnesis";
import { cn } from "@/lib/cn";
import { SiNo } from "./sino";

const AREA = "min-h-24 w-full rounded-lg border border-linea-fuerte bg-superficie px-3.5 py-2 text-base text-tinta hover:border-marino-400";

function Seccion({ numero, titulo, children }: { numero: number; titulo: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`sec-${numero}`} className="rounded-lg border border-linea bg-superficie p-5">
      <h3 id={`sec-${numero}`} className="flex items-center gap-3 text-xl font-bold text-marino-900"><span className="datos grid size-8 place-items-center rounded-md bg-marino-900 text-base text-white">{numero}</span>{titulo}</h3>
      <div className="mt-4 grid gap-4">{children}</div>
    </section>
  );
}

function Error({ id, texto }: { id: string; texto?: string }) {
  return texto ? <p id={id} role="alert" className="mt-1 text-sm font-semibold text-peligro">{texto}</p> : null;
}

/** Responde de un toque lo que falta. Nunca cambia lo ya respondido, y cada punto se puede corregir después. */
function Completar({ faltan, total, texto, textoResto, ayuda, onClick }: { faltan: number; total: number; texto: string; textoResto: string; ayuda: string; onClick: () => void }) {
  if (!faltan) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-superficie-2 p-3">
      <Button variant="secundario" className="min-h-12 text-lg" onClick={onClick}><CheckCheck aria-hidden="true" className="size-5" />{faltan === total ? texto : textoResto}</Button>
      <p className="min-w-0 flex-1 basis-56 text-base text-tinta-suave">{ayuda}</p>
    </div>
  );
}

/** Formulario de anamnesis por secciones, en el orden en que se pregunta. Guardar crea una versión nueva (nada se edita). */
export function AnamnesisForm({ inicial, onCambio, onGuardar, onCancelar, guardando, errorGeneral, erroresServidor }: {
  inicial: EntradaAnamnesis;
  /** Cada cambio, para el borrador. */
  onCambio?: (e: EntradaAnamnesis) => void;
  onGuardar: (e: EntradaAnamnesis) => void;
  onCancelar?: () => void;
  guardando?: boolean;
  errorGeneral?: string | null;
  erroresServidor?: Record<string, string>;
}) {
  const [e, ponerE] = useState<EntradaAnamnesis>(inicial);
  const setE = (n: EntradaAnamnesis) => { ponerE(n); onCambio?.(n); };
  const faltan = sinResponder(e);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const todos = { ...errores, ...(erroresServidor ?? {}) };
  const alertas = calcularAlertas(e.antecedentes_medicos);

  function enviar(ev: React.FormEvent) {
    ev.preventDefault();
    const r = validarAnamnesis(e);
    setErrores(r.errores);
    if (!r.ok) {
      const primero = Object.keys(r.errores)[0];
      document.getElementById(`campo-${primero}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    onGuardar(e);
  }

  return (
    <form onSubmit={enviar} noValidate className="grid gap-5">
      <Seccion numero={1} titulo="Motivo de consulta y enfermedad actual">
        <div>
          <Label htmlFor="campo-motivo_consulta">¿Por qué consulta el paciente? *</Label>
          <textarea id="campo-motivo_consulta" className={AREA} value={e.motivo_consulta} aria-invalid={!!todos.motivo_consulta} onChange={(x) => setE({ ...e, motivo_consulta: x.target.value })} />
          <Error id="err-motivo" texto={todos.motivo_consulta} />
        </div>
        <div>
          <Label htmlFor="campo-enfermedad_actual">Enfermedad actual (desde cuándo, cómo empezó, qué la calma)</Label>
          <textarea id="campo-enfermedad_actual" className={AREA} value={e.enfermedad_actual} onChange={(x) => setE({ ...e, enfermedad_actual: x.target.value })} />
          <Error id="err-ea" texto={todos.enfermedad_actual} />
        </div>
      </Seccion>

      <Seccion numero={2} titulo="Antecedentes médicos">
        <p className="text-base text-tinta-suave">Pregunta cada punto y marca Sí o No. Lo que marques Sí aparece como alerta médica en la ficha del paciente.</p>
        <Completar faltan={faltan.antecedentes} total={ANTECEDENTES.length} texto="No a todo" textoResto="No a lo que falta" ayuda="Úsalo cuando ya le preguntaste al paciente. Después puedes cambiar cualquier punto." onClick={() => setE(completarNo(e, "antecedentes_medicos"))} />
        <ul className="divide-y divide-linea">
          {ANTECEDENTES.map((a) => {
            const x = e.antecedentes_medicos[a.clave];
            const err = todos[`antecedentes_medicos.${a.clave}`];
            return (
              <li key={a.clave} id={`campo-antecedentes_medicos.${a.clave}`} className="grid gap-2 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
                <div>
                  <p className="text-lg font-semibold text-tinta">{a.etiqueta}</p>
                  {x.si && a.detalle !== "no" ? (
                    <div className="mt-2">
                      <Label htmlFor={`det-${a.clave}`} className="text-sm">{a.detalle === "obligatorio" ? (a.clave === "alergias" ? "¿A qué? *" : "¿Cuál? *") : "Detalle (opcional)"}</Label>
                      <Input id={`det-${a.clave}`} value={x.detalle ?? ""} invalid={!!err} onChange={(v) => setE({ ...e, antecedentes_medicos: { ...e.antecedentes_medicos, [a.clave]: { ...x, detalle: v.target.value } } })} />
                    </div>
                  ) : null}
                  <Error id={`err-${a.clave}`} texto={err} />
                </div>
                <SiNo nombre={a.etiqueta} valor={x.si} onChange={(v) => setE({ ...e, antecedentes_medicos: { ...e.antecedentes_medicos, [a.clave]: { ...x, si: v } } })} />
              </li>
            );
          })}
        </ul>
        {alertas ? <Alert tone="peligro" title="Se mostrará como alerta médica">{alertas}</Alert> : null}
      </Seccion>

      <Seccion numero={3} titulo="Antecedentes odontológicos">
        <div>
          <Label htmlFor="campo-antecedentes_odontologicos">Tratamientos previos, última visita, ortodoncia, experiencias con anestesia</Label>
          <textarea id="campo-antecedentes_odontologicos" className={AREA} value={e.antecedentes_odontologicos} onChange={(x) => setE({ ...e, antecedentes_odontologicos: x.target.value })} />
        </div>
      </Seccion>

      <Seccion numero={4} titulo="Hábitos y medicamentos">
        <Completar faltan={faltan.habitos} total={HABITOS.length} texto="No a todos los hábitos" textoResto="No a lo que falta" ayuda="Marca No en los hábitos sin responder." onClick={() => setE(completarNo(e, "habitos"))} />
        <ul className="divide-y divide-linea">
          {HABITOS.map((h) => {
            const x = e.habitos[h.clave];
            const err = todos[`habitos.${h.clave}`];
            return (
              <li key={h.clave} id={`campo-habitos.${h.clave}`} className="grid gap-2 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
                <div>
                  <p className="text-lg font-semibold text-tinta">{h.etiqueta}</p>
                  {x.si && h.detalle !== "no" ? (
                    <div className="mt-2">
                      <Label htmlFor={`hab-${h.clave}`} className="text-sm">{h.detalle === "obligatorio" ? "¿Cuáles? *" : "Cuánto o con qué frecuencia (opcional)"}</Label>
                      <Input id={`hab-${h.clave}`} value={x.detalle ?? ""} invalid={!!err} onChange={(v) => setE({ ...e, habitos: { ...e.habitos, [h.clave]: { ...x, detalle: v.target.value } } })} />
                    </div>
                  ) : null}
                  <Error id={`errh-${h.clave}`} texto={err} />
                </div>
                <SiNo nombre={h.etiqueta} valor={x.si} onChange={(v) => setE({ ...e, habitos: { ...e.habitos, [h.clave]: { ...x, si: v } } })} />
              </li>
            );
          })}
        </ul>
        <div>
          <Label htmlFor="campo-medicamentos">Medicamentos que toma actualmente (nombre y dosis)</Label>
          <textarea id="campo-medicamentos" className={AREA} value={e.medicamentos} onChange={(x) => setE({ ...e, medicamentos: x.target.value })} />
        </div>
      </Seccion>

      <Seccion numero={5} titulo="Signos vitales (opcional)">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          {SIGNOS.map((s) => (
            <div key={s.clave} id={`campo-signos_vitales.${s.clave}`}>
              <Label htmlFor={`sv-${s.clave}`} className="text-sm">{s.etiqueta}</Label>
              <div className="flex items-center gap-1.5">
                <Input id={`sv-${s.clave}`} inputMode={s.clave === "ta" ? "text" : "decimal"} placeholder={"ayuda" in s ? s.ayuda : ""} value={e.signos_vitales[s.clave] ?? ""} invalid={!!todos[`signos_vitales.${s.clave}`]}
                  onChange={(v) => setE({ ...e, signos_vitales: { ...e.signos_vitales, [s.clave]: v.target.value } })} />
                <span className="text-sm text-tinta-suave">{s.unidad}</span>
              </div>
              <Error id={`errs-${s.clave}`} texto={todos[`signos_vitales.${s.clave}`]} />
            </div>
          ))}
        </div>
      </Seccion>

      <Seccion numero={6} titulo="Examen estomatológico">
        <Completar faltan={faltan.examen} total={ZONAS_EXAMEN.length} texto="Todo normal" textoResto="Normal lo que falta" ayuda="Úsalo solo si examinaste todas las zonas." onClick={() => setE(completarExamen(e))} />
        <ul className="divide-y divide-linea">
          {ZONAS_EXAMEN.map((z) => {
            const x = e.examen_estomatologico[z.clave];
            const err = todos[`examen_estomatologico.${z.clave}`];
            return (
              <li key={z.clave} id={`campo-examen_estomatologico.${z.clave}`} className="grid gap-2 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
                <div>
                  <p className="text-lg font-semibold text-tinta">{z.etiqueta}</p>
                  {x.estado === "anormal" ? (
                    <div className="mt-2">
                      <Label htmlFor={`ex-${z.clave}`} className="text-sm">Hallazgo *</Label>
                      <Input id={`ex-${z.clave}`} value={x.hallazgo ?? ""} invalid={!!err} onChange={(v) => setE({ ...e, examen_estomatologico: { ...e.examen_estomatologico, [z.clave]: { ...x, hallazgo: v.target.value } } })} />
                    </div>
                  ) : null}
                  <Error id={`erre-${z.clave}`} texto={err} />
                </div>
                <div role="radiogroup" aria-label={z.etiqueta} className="flex gap-2">
                  {(["normal", "anormal"] as const).map((op) => (
                    <button key={op} type="button" role="radio" aria-checked={x.estado === op}
                      onClick={() => setE({ ...e, examen_estomatologico: { ...e.examen_estomatologico, [z.clave]: { ...x, estado: op } } })}
                      className={cn("min-h-12 min-w-28 rounded-lg border-2 px-4 text-lg font-bold", x.estado === op ? (op === "anormal" ? "border-aviso bg-aviso-fondo text-aviso" : "border-marino-900 bg-marino-100 text-marino-900") : "border-linea-fuerte bg-superficie text-marino-900 hover:bg-marino-50")}>
                      {x.estado === op ? "✓ " : ""}{op === "normal" ? "Normal" : "Anormal"}
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </Seccion>

      {errorGeneral ? <Alert tone="peligro">{errorGeneral}</Alert> : null}
      {Object.keys(todos).length ? <Alert tone="aviso">Faltan datos por completar. Revisa los campos marcados en rojo.</Alert> : null}
      <div className="sticky bottom-16 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-linea bg-superficie/95 p-3 pr-20 shadow-md backdrop-blur lg:bottom-0">
        <Button type="submit" loading={guardando} loadingText="Guardando…">Guardar anamnesis</Button>
        {onCancelar ? <Button variant="fantasma" onClick={onCancelar} disabled={guardando}>Cancelar</Button> : null}
        <p className="text-sm text-tinta-suave">Se guarda como una versión nueva con tu nombre y la fecha. Las anteriores no se modifican.</p>
      </div>
    </form>
  );
}
