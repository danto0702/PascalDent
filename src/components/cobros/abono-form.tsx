"use client";

import { Plus, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { registrarAbono, type AbonoEntrada } from "@/app/(app)/caja/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { repartoAutomatico, sumar, validarRepartoManual, type ItemPendiente } from "@/lib/cobros/reparto";
import type { DatosCuenta, Recibo } from "@/lib/cobros/tipos";
import { conRespuesta, SIN_RESPUESTA } from "@/lib/respuesta";
import { formatoCop } from "@/lib/presupuestos/dinero";
import { nuevaLlave } from "@/lib/cobros/llave";
import { InputPesos } from "./input-pesos";

interface Fila { medio: string; monto: number | null; referencia: string }
type Modo = "auto" | "manual" | "anticipo";

/**
 * «Recibir abono»: valor, medio y listo. Lo avanzado (varios medios, reparto manual, anticipo, referencia y nota) va plegado.
 * La base decide el reparto y los saldos; aquí solo se muestra una vista previa. La llave del envío evita cobrar dos veces con un doble toque.
 */
export function AbonoForm({ patientId, datos, onGuardado, onCancelar }: { patientId: string; datos: DatosCuenta; onGuardado: (d: DatosCuenta, r: Recibo, repetido: boolean) => void; onCancelar: () => void }) {
  const { cuenta, medios } = datos;
  const [monto, setMonto] = useState<number | null>(null);
  const [medio, setMedio] = useState(medios.find((m) => m.code === "efectivo")?.code ?? medios[0]?.code ?? "efectivo");
  const [referencia, setReferencia] = useState("");
  const [nota, setNota] = useState("");
  const [varios, setVarios] = useState(false);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [modo, setModo] = useState<Modo>("auto");
  const [plan, setPlan] = useState("");
  const [manual, setManual] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const llave = useRef(nuevaLlave());

  const pendientes: ItemPendiente[] = useMemo(() => {
    const planes = [...cuenta.planes].sort((a, b) => (plan ? Number(b.plan_id === plan) - Number(a.plan_id === plan) : 0) || (a.aceptado_en ?? "").localeCompare(b.aceptado_en ?? "") || a.numero - b.numero);
    return planes.flatMap((p) => p.items.filter((i) => i.saldo > 0).map((i) => ({ item_id: i.item_id, descripcion: i.descripcion, saldo: i.saldo, plan_numero: p.numero })));
  }, [cuenta.planes, plan]);

  const total = varios ? sumar(filas.map((f) => f.monto)) : monto ?? 0;
  const previa = modo === "auto" ? repartoAutomatico(pendientes, total) : null;
  const errorManual = modo === "manual" ? validarRepartoManual(pendientes, manual, total) : null;
  const manualAsignado = sumar(Object.values(manual));
  const planesConDeuda = cuenta.planes.filter((p) => p.debe > 0);

  function activarVarios() {
    setFilas([{ medio, monto, referencia }, { medio: medios.find((m) => m.code !== medio)?.code ?? medio, monto: null, referencia: "" }]);
    setVarios(true);
  }
  function actualizarFila(i: number, c: Partial<Fila>) { setFilas((f) => f.map((x, j) => (j === i ? { ...x, ...c } : x))); }

  async function guardar() {
    setError(null);
    if (total <= 0) return setError("Escribe el valor del abono.");
    if (errorManual) return setError(errorManual);
    const entrada: AbonoEntrada = {
      llave: llave.current,
      medios: varios ? filas.filter((f) => (f.monto ?? 0) > 0).map((f) => ({ medio: f.medio, monto: f.monto as number, referencia: f.referencia })) : [{ medio, monto: monto as number, referencia }],
      reparto: modo === "auto" ? null : modo === "anticipo" ? [] : pendientes.filter((i) => (manual[i.item_id] ?? 0) > 0).map((i) => ({ item_id: i.item_id, monto: manual[i.item_id] })),
      plan_id: modo === "auto" && plan ? plan : null,
      nota,
    };
    setGuardando(true);
    const r = await conRespuesta(registrarAbono(patientId, entrada));
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    llave.current = nuevaLlave();
    onGuardado(r.datos, r.recibo, r.repetido);
  }

  return (
    <section aria-labelledby="ab-t" className="grid gap-5 rounded-lg border-2 border-marino-900 bg-superficie p-4 lg:p-6">
      <h3 id="ab-t" className="text-2xl font-bold text-marino-900">Recibir abono</h3>

      {!varios ? (
        <div className="grid gap-5">
          <div className="max-w-md">
            <Label htmlFor="ab-valor">Valor que paga</Label>
            <InputPesos id="ab-valor" grande autoFocus valor={monto} onChange={setMonto} aria-describedby="ab-ayuda" />
            <p id="ab-ayuda" className="mt-1.5 text-sm text-tinta-suave">Puede ser menos de lo que debe: el abono parcial siempre genera su recibo.</p>
            {cuenta.debe > 0 ? <button type="button" onClick={() => setMonto(cuenta.debe)} className="mt-2 min-h-11 rounded-lg border border-marino-900 px-4 text-base font-semibold text-marino-900 hover:bg-marino-50">Pagar todo lo que debe ({formatoCop(cuenta.debe)})</button> : null}
          </div>
          <fieldset>
            <legend className="mb-1.5 text-base font-semibold text-tinta">Medio de pago</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {medios.map((m) => (
                <label key={m.code} className={cn("flex min-h-12 cursor-pointer items-center justify-center rounded-lg border-2 px-3 text-center text-base font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-marino-900", medio === m.code ? "border-marino-900 bg-marino-900 text-white" : "border-linea-fuerte bg-superficie text-marino-900 hover:bg-marino-50")}>
                  <input type="radio" name="ab-medio" value={m.code} checked={medio === m.code} onChange={() => setMedio(m.code)} className="sr-only" />
                  {m.nombre}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      ) : (
        <div className="grid gap-3">
          <p className="text-base text-tinta-suave">Cada medio lleva su valor; la suma es el total del abono.</p>
          {filas.map((f, i) => (
            <div key={i} className="grid gap-2 rounded-lg border border-linea p-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
              <div><Label htmlFor={`ab-m-${i}`}>Medio</Label><Select id={`ab-m-${i}`} value={f.medio} onChange={(e) => actualizarFila(i, { medio: e.target.value })}>{medios.map((m) => <option key={m.code} value={m.code}>{m.nombre}</option>)}</Select></div>
              <div><Label htmlFor={`ab-v-${i}`}>Valor</Label><InputPesos id={`ab-v-${i}`} valor={f.monto} onChange={(n) => actualizarFila(i, { monto: n })} /></div>
              <div><Label htmlFor={`ab-r-${i}`}>Referencia (opcional)</Label><Input id={`ab-r-${i}`} value={f.referencia} maxLength={60} onChange={(e) => actualizarFila(i, { referencia: e.target.value })} /></div>
              {filas.length > 2 ? <Button variant="fantasma" aria-label={`Quitar el medio ${i + 1}`} onClick={() => setFilas((x) => x.filter((_, j) => j !== i))}><Trash2 aria-hidden="true" className="size-5" /></Button> : <span />}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            {filas.length < 6 ? <Button variant="secundario" onClick={() => setFilas((f) => [...f, { medio: medios[0]?.code ?? "efectivo", monto: null, referencia: "" }])}><Plus aria-hidden="true" className="size-5" />Agregar otro medio</Button> : null}
            <Button variant="fantasma" onClick={() => { setMonto(filas[0]?.monto ?? null); setMedio(filas[0]?.medio ?? medio); setVarios(false); }}>Volver a un solo medio</Button>
          </div>
          <p className="datos text-xl font-bold text-marino-900">Total del abono: {formatoCop(total)}</p>
        </div>
      )}

      <details className="rounded-lg border border-linea bg-superficie-2 p-3">
        <summary className="min-h-11 cursor-pointer content-center text-base font-semibold text-marino-900">Más opciones</summary>
        <div className="mt-3 grid gap-4">
          {!varios ? <div className="max-w-md"><Label htmlFor="ab-ref">Referencia o comprobante (opcional)</Label><Input id="ab-ref" value={referencia} maxLength={60} onChange={(e) => setReferencia(e.target.value)} placeholder="Número de aprobación, transferencia…" /></div> : null}
          <div className="max-w-xl"><Label htmlFor="ab-nota">Nota (opcional)</Label><Input id="ab-nota" value={nota} maxLength={500} onChange={(e) => setNota(e.target.value)} /></div>
          {datos.flexibles ? (
            <>
              {!varios ? <div><Button variant="secundario" onClick={activarVarios}>Pagar con varios medios</Button></div> : null}
              <fieldset className="grid gap-2">
                <legend className="mb-1 text-base font-semibold text-tinta">¿A qué se aplica?</legend>
                {([["auto", "Automático: al presupuesto más antiguo con saldo"], ["manual", "Elegir a qué ítems"], ["anticipo", "Dejarlo todo como saldo a favor (anticipo)"]] as const).map(([v, t]) => (
                  <label key={v} className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
                    <input type="radio" name="ab-modo" checked={modo === v} onChange={() => setModo(v)} className="size-5 accent-marino-900" />{t}
                  </label>
                ))}
              </fieldset>
              {modo === "auto" && planesConDeuda.length > 1 ? (
                <div className="max-w-md"><Label htmlFor="ab-plan">Aplicar primero a</Label>
                  <Select id="ab-plan" value={plan} onChange={(e) => setPlan(e.target.value)}><option value="">El más antiguo</option>{planesConDeuda.map((p) => <option key={p.plan_id} value={p.plan_id}>Presupuesto N.º {p.numero} (debe {formatoCop(p.debe)})</option>)}</Select></div>
              ) : null}
              {modo === "manual" ? (
                <div className="grid gap-2">
                  {pendientes.length === 0 ? <p className="text-base text-tinta-suave">No hay ítems con saldo pendiente.</p> : pendientes.map((i) => (
                    <div key={i.item_id} className="grid gap-2 rounded-lg border border-linea bg-superficie p-2 sm:grid-cols-[1fr_11rem_auto] sm:items-center">
                      <div><p className="text-base font-semibold">{i.descripcion}</p><p className="datos text-sm text-tinta-suave">Presupuesto N.º {i.plan_numero} · debe {formatoCop(i.saldo)}</p></div>
                      <InputPesos id={`ab-i-${i.item_id}`} valor={manual[i.item_id] ?? null} onChange={(n) => setManual((m) => ({ ...m, [i.item_id]: n ?? 0 }))} />
                      <Button variant="fantasma" onClick={() => setManual((m) => ({ ...m, [i.item_id]: Math.min(i.saldo, Math.max(0, total - sumar(Object.entries(m).filter(([k]) => k !== i.item_id).map(([, v]) => v)))) }))}>Lo que alcance</Button>
                    </div>
                  ))}
                  <p className="datos text-base text-tinta-suave">Repartido {formatoCop(manualAsignado)} de {formatoCop(total)}. Lo que no repartas queda como saldo a favor.</p>
                  {errorManual ? <Alert tone="aviso">{errorManual}</Alert> : null}
                </div>
              ) : null}
            </>
          ) : <p className="text-sm text-tinta-suave">Pagar con varios medios, elegir a qué ítems se aplica y dejar anticipos son opciones de cobros flexibles, que tu plan o tu usuario no tienen.</p>}
        </div>
      </details>

      {total > 0 ? (
        <div aria-live="polite" className="rounded-lg border border-linea bg-hueso p-3 text-base">
          <p className="font-semibold text-marino-900">Con este abono</p>
          {modo === "anticipo" ? <p>Los {formatoCop(total)} quedan como saldo a favor del paciente.</p>
            : modo === "manual" ? <p>Se aplican {formatoCop(Math.min(manualAsignado, total))} a los ítems elegidos y {formatoCop(Math.max(0, total - manualAsignado))} quedan a favor.</p>
            : previa && previa.asignaciones.length ? (
              <ul className="datos">{previa.asignaciones.map((a) => <li key={a.item_id}>{formatoCop(a.monto)} a «{a.descripcion}»</li>)}{previa.aFavor > 0 ? <li>{formatoCop(previa.aFavor)} quedan como saldo a favor</li> : null}</ul>
            ) : <p>No hay deuda pendiente: los {formatoCop(total)} quedan como saldo a favor.</p>}
          <p className="mt-1 text-sm text-tinta-suave">Vista previa. Al guardar, el sistema calcula y fija los valores finales.</p>
        </div>
      ) : null}

      {error === SIN_RESPUESTA ? (
        <Alert tone="aviso" title="No sabemos si el abono quedó guardado">
          <p>El servidor no respondió. Antes de cobrar otra vez, actualiza la página, abre la pestaña Cuenta y mira si el recibo aparece en «Abonos y recibos».</p>
          <Button variant="secundario" className="mt-3" onClick={() => window.location.reload()}>Actualizar y revisar</Button>
        </Alert>
      ) : error ? <Alert tone="peligro">{error}</Alert> : null}
      <div className="flex flex-wrap gap-3">
        <Button className="min-h-14 px-8 text-lg" onClick={() => void guardar()} loading={guardando} loadingText="Guardando…" disabled={total <= 0}>Guardar abono y generar recibo</Button>
        <Button variant="fantasma" onClick={onCancelar} disabled={guardando}>Cancelar</Button>
      </div>
    </section>
  );
}
