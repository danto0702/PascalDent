"use client";

import { MessageCircle, Plus, QrCode, Trash2 } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { consultarReferencia, registrarAbono, type AbonoEntrada, type AvisoReferencia } from "@/app/(app)/caja/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { urlWhatsapp } from "@/lib/agenda/whatsapp";
import { cuentasDelMedio, mediosVisibles, mensajeWhatsappPago, textoReferenciaRepetida } from "@/lib/cobros/cuentas";
import { repartoAutomatico, sumar, validarRepartoManual, type ItemPendiente } from "@/lib/cobros/reparto";
import type { AvisosAbono, DatosCuenta, Recibo } from "@/lib/cobros/tipos";
import { conRespuesta, SIN_RESPUESTA, SIN_CARGA } from "@/lib/respuesta";
import { formatoCop } from "@/lib/presupuestos/dinero";
import { nuevaLlave } from "@/lib/cobros/llave";
import { InputPesos } from "./input-pesos";
import { MostrarCobro, type ConfirmacionCobro } from "./mostrar-cobro";

interface Fila { medio: string; monto: number | null; referencia: string; cuenta: string }
type Modo = "auto" | "manual" | "anticipo";

/**
 * «Recibir abono»: valor, medio y listo. Lo avanzado (varios medios, reparto manual, anticipo, referencia y nota) va plegado.
 * La base decide el reparto y los saldos; aquí solo se muestra una vista previa. La llave del envío evita cobrar dos veces con un doble toque.
 */
export function AbonoForm({ patientId, datos, onGuardado, onCancelar }: { patientId: string; datos: DatosCuenta; onGuardado: (d: DatosCuenta, r: Recibo, repetido: boolean, avisos: AvisosAbono) => void; onCancelar: () => void }) {
  const { cuenta } = datos;
  // «QR» y «Bre-B» solo aparecen si la clínica tiene una cuenta activa de ese tipo: sin cuentas, el flujo es el de siempre.
  const medios = useMemo(() => mediosVisibles(datos.medios, datos.cuentas), [datos.medios, datos.cuentas]);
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
  const [cuentaId, setCuentaId] = useState("");
  const [mostrando, setMostrando] = useState(false);
  const [llego, setLlego] = useState(false);
  const [avisoRef, setAvisoRef] = useState<AvisoReferencia | null>(null);
  const llave = useRef(nuevaLlave());
  const medioInfo = medios.find((m) => m.code === medio);
  const cuentasMedio = cuentasDelMedio(datos.cuentas, medio);
  const cuentaSel = cuentasMedio.find((c) => c.id === cuentaId) ?? cuentasMedio[0] ?? null;
  const cuentaDeFila = (f: Fila) => { const l = cuentasDelMedio(datos.cuentas, f.medio); return l.find((c) => c.id === f.cuenta) ?? l[0] ?? null; };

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
    setFilas([{ medio, monto, referencia, cuenta: cuentaSel?.id ?? "" }, { medio: medios.find((m) => m.code !== medio)?.code ?? medio, monto: null, referencia: "", cuenta: "" }]);
    setVarios(true);
  }
  function actualizarFila(i: number, c: Partial<Fila>) { setFilas((f) => f.map((x, j) => (j === i ? { ...x, ...c } : x))); }

  /** `extra` viene de la pantalla «Mostrar QR o datos»: devuelve el texto del error (o null si todo salió bien). */
  async function guardar(extra?: ConfirmacionCobro): Promise<string | null> {
    setError(null);
    const falla = (m: string) => { setError(m); return m; };
    if (total <= 0) return falla("Escribe el valor del abono.");
    if (errorManual) return falla(errorManual);
    const unico = { medio, monto: monto as number, referencia: extra ? extra.referencia : referencia, ...(cuentaSel ? { cuenta_id: extra?.cuentaId ?? cuentaSel.id } : {}), ...(extra?.comprobantePath ? { comprobante_path: extra.comprobantePath } : {}), ...(extra?.verificado || (llego && medioInfo?.requiere_verificacion && datos.puedeVerificar) ? { verificado: true } : {}) };
    const entrada: AbonoEntrada = {
      llave: llave.current,
      medios: varios ? filas.filter((f) => (f.monto ?? 0) > 0).map((f) => { const c = cuentaDeFila(f); return { medio: f.medio, monto: f.monto as number, referencia: f.referencia, ...(c ? { cuenta_id: c.id } : {}) }; }) : [unico],
      reparto: modo === "auto" ? null : modo === "anticipo" ? [] : pendientes.filter((i) => (manual[i.item_id] ?? 0) > 0).map((i) => ({ item_id: i.item_id, monto: manual[i.item_id] })),
      plan_id: modo === "auto" && plan ? plan : null,
      nota,
    };
    setGuardando(true);
    const r = await conRespuesta(registrarAbono(patientId, entrada));
    setGuardando(false);
    if (!r.ok) return falla(r.error);
    llave.current = nuevaLlave();
    onGuardado(r.datos, r.recibo, r.repetido, r.avisos);
    return null;
  }
  async function revisarReferencia() {
    setAvisoRef(null);
    if (!medioInfo?.requiere_verificacion) return;
    const r = await conRespuesta(consultarReferencia(medio, referencia), 25_000, SIN_CARGA);
    if (r.ok && r.aviso.repetida) setAvisoRef(r.aviso);
  }
  const mensajePago = cuentaSel ? mensajeWhatsappPago({ clinica: datos.clinica, paciente: datos.paciente.nombre, valor: total, cuenta: cuentaSel }) : null;
  const enlacePago = mensajePago && total > 0 ? urlWhatsapp(datos.paciente.telefono, mensajePago) ?? `https://wa.me/?text=${encodeURIComponent(mensajePago)}` : null;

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
                  <input type="radio" name="ab-medio" value={m.code} checked={medio === m.code} onChange={() => { setMedio(m.code); setCuentaId(""); setLlego(false); setAvisoRef(null); }} className="sr-only" />
                  {m.nombre}
                </label>
              ))}
            </div>
            {datos.puedeConfigurarCuentas && datos.cuentas.length === 0 && medioInfo?.requiere_verificacion ? (
              <p className="mt-2 text-sm text-tinta-suave">¿Cobras con QR o transferencia a la cuenta de la clínica? <Link href="/configuracion/cuentas" className="font-semibold text-marino-800 underline">Configura tus cuentas y QR</Link>.</p>
            ) : null}
          </fieldset>

          {cuentaSel ? (
            <section aria-label="Cuenta de la clínica" className="grid gap-3 rounded-lg border-2 border-linea-fuerte bg-superficie-2 p-4">
              {cuentasMedio.length > 1 ? (
                <div className="max-w-sm"><Label htmlFor="ab-cuenta">Cuenta a la que paga</Label><Select id="ab-cuenta" value={cuentaSel.id} onChange={(e) => setCuentaId(e.target.value)}>{cuentasMedio.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Select></div>
              ) : <p className="text-base text-tinta"><span className="font-semibold">Cuenta:</span> {cuentaSel.nombre}</p>}
              <div className="flex flex-wrap items-center gap-3">
                <Button className="min-h-14 px-6 text-lg" onClick={() => setMostrando(true)} disabled={total <= 0}><QrCode aria-hidden="true" className="size-6" />Mostrar QR o datos de la cuenta</Button>
                {enlacePago ? <a href={enlacePago} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-marino-900 px-4 text-base font-semibold text-marino-900 no-underline hover:bg-marino-50"><MessageCircle aria-hidden="true" className="size-5" />Enviar datos de pago</a> : null}
              </div>
              {total <= 0 ? <p className="text-sm text-tinta-suave">Escribe primero el valor que paga para mostrarlo en pantalla.</p> : null}
              {medioInfo?.requiere_verificacion ? (
                datos.puedeVerificar ? (
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base"><input type="checkbox" checked={llego} onChange={(e) => setLlego(e.target.checked)} className="size-5 accent-marino-900" />Ya confirmé que el dinero llegó a la cuenta</label>
                ) : <p className="text-sm text-tinta-suave">Este pago quedará «por verificar» hasta que caja o administración confirme que el dinero llegó. El recibo sale igual.</p>
              ) : null}
            </section>
          ) : medioInfo?.requiere_verificacion ? (
            <p className="text-sm text-tinta-suave">Este pago quedará «por verificar» hasta que se confirme que el dinero llegó a la cuenta de la clínica.</p>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-3">
          <p className="text-base text-tinta-suave">Cada medio lleva su valor; la suma es el total del abono.</p>
          {filas.map((f, i) => (
            <div key={i} className="grid gap-2 rounded-lg border border-linea p-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
              <div><Label htmlFor={`ab-m-${i}`}>Medio</Label><Select id={`ab-m-${i}`} value={f.medio} onChange={(e) => actualizarFila(i, { medio: e.target.value })}>{medios.map((m) => <option key={m.code} value={m.code}>{m.nombre}</option>)}</Select></div>
              <div><Label htmlFor={`ab-v-${i}`}>Valor</Label><InputPesos id={`ab-v-${i}`} valor={f.monto} onChange={(n) => actualizarFila(i, { monto: n })} /></div>
              <div><Label htmlFor={`ab-r-${i}`}>Referencia (opcional)</Label><Input id={`ab-r-${i}`} value={f.referencia} maxLength={60} onChange={(e) => actualizarFila(i, { referencia: e.target.value })} /></div>
              {cuentasDelMedio(datos.cuentas, f.medio).length > 1 ? <div className="sm:col-span-4"><Label htmlFor={`ab-c-${i}`}>Cuenta a la que paga</Label><Select id={`ab-c-${i}`} value={cuentaDeFila(f)?.id ?? ""} onChange={(e) => actualizarFila(i, { cuenta: e.target.value })}>{cuentasDelMedio(datos.cuentas, f.medio).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Select></div> : null}
              {filas.length > 2 ? <Button variant="fantasma" aria-label={`Quitar el medio ${i + 1}`} onClick={() => setFilas((x) => x.filter((_, j) => j !== i))}><Trash2 aria-hidden="true" className="size-5" /></Button> : <span />}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            {filas.length < 6 ? <Button variant="secundario" onClick={() => setFilas((f) => [...f, { medio: medios[0]?.code ?? "efectivo", monto: null, referencia: "", cuenta: "" }])}><Plus aria-hidden="true" className="size-5" />Agregar otro medio</Button> : null}
            <Button variant="fantasma" onClick={() => { setMonto(filas[0]?.monto ?? null); setMedio(filas[0]?.medio ?? medio); setVarios(false); }}>Volver a un solo medio</Button>
          </div>
          <p className="datos text-xl font-bold text-marino-900">Total del abono: {formatoCop(total)}</p>
        </div>
      )}

      <details className="rounded-lg border border-linea bg-superficie-2 p-3">
        <summary className="min-h-11 cursor-pointer content-center text-base font-semibold text-marino-900">Más opciones</summary>
        <div className="mt-3 grid gap-4">
          {!varios ? <div className="max-w-md"><Label htmlFor="ab-ref">Referencia o comprobante (opcional)</Label><Input id="ab-ref" value={referencia} maxLength={60} onChange={(e) => { setReferencia(e.target.value); setAvisoRef(null); }} onBlur={() => void revisarReferencia()} placeholder="Número de aprobación, transferencia…" />{avisoRef ? <Alert tone="aviso" title="Referencia repetida" className="mt-2">{textoReferenciaRepetida(avisoRef)}</Alert> : null}</div> : null}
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
      {mostrando && cuentaSel ? (
        <MostrarCobro
          valor={total} medio={medio} medioNombre={medioInfo?.nombre ?? "Pago"} cuentas={cuentasMedio} cuentaInicial={cuentaSel.id}
          clinica={datos.clinica} paciente={datos.paciente.nombre} telefono={datos.paciente.telefono} puedeVerificar={datos.puedeVerificar}
          onCerrar={() => setMostrando(false)}
          onConfirmar={async (c) => { const e = await guardar(c); if (!e) setMostrando(false); return e; }}
        />
      ) : null}
    </section>
  );
}
