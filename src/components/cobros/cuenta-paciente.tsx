"use client";

import { HandCoins, Receipt, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { abrirCuenta, abrirCajaDesdeCuenta, anularCuotas, anularPago, aplicarSaldoFavor, crearCuotas, devolverSaldoFavor } from "@/app/(app)/caja/actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";
import { estadoCronograma, generarCuotas, type Periodicidad } from "@/lib/cobros/cuotas";
import { nombreMedio } from "@/lib/cobros/recibo";
import type { AvisosAbono, CuentaPaciente, CuotaCuenta, DatosCuenta, PagoCuenta, PlanCuenta, Recibo, Resultado } from "@/lib/cobros/tipos";
import { fechaHora } from "@/lib/historia/formato";
import { conRespuesta } from "@/lib/respuesta";
import { formatoCop } from "@/lib/presupuestos/dinero";
import { fechaLargaIso } from "@/lib/presupuestos/resumen";
import { AbonoForm } from "./abono-form";
import { nuevaLlave } from "@/lib/cobros/llave";
import { InputPesos } from "./input-pesos";
import { ReciboConfirmado } from "./recibo-acciones";

type Salida = Resultado<{ datos: DatosCuenta }>;

function hoyIso(dias = 0): string {
  return new Date(Date.now() + dias * 86400000).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
}

function Cifra({ etiqueta, valor, tono, nota }: { etiqueta: string; valor: number; tono: "neutro" | "exito" | "debe" | "favor"; nota?: string }) {
  const color = { neutro: "text-marino-900", exito: "text-exito", debe: "text-marino-900", favor: "text-info" }[tono];
  return (
    <div className={cn("flex flex-col justify-between gap-1 px-4 py-3", tono === "debe" && "bg-amarillo-50")}>
      <dt className="text-base font-semibold text-tinta-suave">{etiqueta}</dt>
      <dd className={cn("datos text-xl font-bold whitespace-nowrap sm:text-3xl", color)}>{formatoCop(valor)}</dd>
      {nota ? <p className="text-sm text-tinta-suave">{nota}</p> : null}
    </div>
  );
}

function Resumen({ c }: { c: CuentaPaciente }) {
  return (
    <dl aria-label="Resumen de la cuenta" className="grid grid-cols-2 divide-x divide-y divide-linea overflow-hidden rounded-lg border border-linea-fuerte bg-superficie lg:grid-cols-4 lg:divide-y-0">
      <Cifra etiqueta="Total de los tratamientos" valor={c.total} tono="neutro" />
      <Cifra etiqueta="Pagado" valor={c.pagado} tono="exito" />
      <Cifra etiqueta="Debe" valor={c.debe} tono="debe" nota={c.debe === 0 ? "Está al día" : undefined} />
      <Cifra etiqueta="Saldo a favor" valor={c.saldo_favor} tono="favor" nota={c.saldo_favor > 0 ? "Se puede aplicar a lo que deba" : undefined} />
    </dl>
  );
}

function CuotasDelPlan({ patientId, plan, cuotas, datos, onDatos }: { patientId: string; plan: PlanCuenta; cuotas: CuotaCuenta[]; datos: DatosCuenta; onDatos: (d: DatosCuenta) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [n, setN] = useState(3);
  const [primera, setPrimera] = useState(hoyIso(30));
  const [per, setPer] = useState<Periodicidad>("mensual");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const previa = generarCuotas(plan.debe, n, primera, per);
  const estado = cuotas.length ? estadoCronograma(cuotas) : null;

  async function ejecutar(fn: () => Promise<Salida>, despues: () => void) {
    setOcupado(true); setError(null);
    const r = await conRespuesta(fn());
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    onDatos(r.datos); despues();
  }

  if (cuotas.length) {
    return (
      <div className="mt-3 rounded-lg border border-linea bg-superficie-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-base font-bold text-marino-900">Cuotas</p>
          {estado === "vencido" ? <Badge tone="peligro">Con cuotas vencidas</Badge> : estado === "pagado" ? <Badge tone="exito">Pagadas</Badge> : <Badge tone="exito">Al día</Badge>}
        </div>
        <ul className="mt-2 grid gap-1">
          {cuotas.map((c) => (
            <li key={`${c.installment_plan_id}-${c.numero}`} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 border-t border-linea py-2 text-base first:border-0 sm:flex sm:border-0 sm:py-0">
              <span className="datos font-semibold sm:w-16">Cuota {c.numero}</span>
              <span className="datos text-tinta-suave max-sm:col-start-1 max-sm:row-start-2 sm:min-w-44">{fechaLargaIso(c.fecha)}</span>
              <span className="datos text-right font-semibold whitespace-nowrap sm:w-28">{formatoCop(c.valor)}</span>
              <Badge tone={c.estado === "pagada" ? "exito" : c.estado === "vencida" ? "peligro" : c.estado === "parcial" ? "aviso" : "neutro"}>
                {c.estado === "pagada" ? "Pagada" : c.estado === "vencida" ? "Vencida" : c.estado === "parcial" ? `Parcial: ${formatoCop(c.pagado)}` : "Pendiente"}
              </Badge>
            </li>
          ))}
        </ul>
        {datos.puedeCobrar ? (
          anulando ? (
            <div className="mt-3 grid max-w-xl gap-2">
              <Label htmlFor={`cu-m-${plan.plan_id}`}>Motivo para anular las cuotas</Label>
              <Input id={`cu-m-${plan.plan_id}`} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} />
              <div className="flex gap-2"><Button variant="peligro" loading={ocupado} onClick={() => void ejecutar(() => anularCuotas(patientId, cuotas[0].installment_plan_id, motivo), () => { setAnulando(false); setMotivo(""); })}>Anular cuotas</Button><Button variant="fantasma" onClick={() => setAnulando(false)}>Cancelar</Button></div>
            </div>
          ) : <Button variant="fantasma" className="mt-2" onClick={() => setAnulando(true)}>Anular el cronograma</Button>
        ) : null}
        {error ? <Alert tone="peligro" className="mt-2">{error}</Alert> : null}
      </div>
    );
  }
  if (!datos.flexibles || plan.debe <= 0) return null;
  return (
    <div className="mt-3">
      {!abierto ? <Button variant="secundario" onClick={() => setAbierto(true)}>Armar cuotas</Button> : (
        <div className="grid gap-3 rounded-lg border border-linea bg-superficie-2 p-3">
          <p className="text-base font-bold text-marino-900">Cuotas para los {formatoCop(plan.debe)} que faltan</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <div><Label htmlFor={`cu-n-${plan.plan_id}`}>Número de cuotas</Label><Input id={`cu-n-${plan.plan_id}`} type="number" min={2} max={60} value={n} onChange={(e) => setN(Number(e.target.value))} className="datos" /></div>
            <div><Label htmlFor={`cu-f-${plan.plan_id}`}>Primera cuota</Label><Input id={`cu-f-${plan.plan_id}`} type="date" min={hoyIso()} value={primera} onChange={(e) => setPrimera(e.target.value)} /></div>
            <div><Label htmlFor={`cu-p-${plan.plan_id}`}>Cada</Label><Select id={`cu-p-${plan.plan_id}`} value={per} onChange={(e) => setPer(e.target.value as Periodicidad)}><option value="mensual">Mes</option><option value="quincenal">15 días</option><option value="semanal">Semana</option></Select></div>
          </div>
          {"error" in previa ? <Alert tone="aviso">{previa.error}</Alert> : (
            <div>
              <ul className="datos grid gap-0.5 text-base">{previa.slice(0, 6).map((c) => <li key={c.numero}>Cuota {c.numero} · {fechaLargaIso(c.fecha)} · <strong>{formatoCop(c.valor)}</strong></li>)}{previa.length > 6 ? <li className="text-tinta-suave">… y {previa.length - 6} más. La última lleva el residuo para que la suma sea exacta.</li> : null}</ul>
              {previa.length <= 6 ? <p className="text-sm text-tinta-suave">La última cuota lleva el residuo para que la suma sea exactamente {formatoCop(plan.debe)}.</p> : null}
            </div>
          )}
          {error ? <Alert tone="peligro">{error}</Alert> : null}
          <div className="flex gap-2"><Button loading={ocupado} disabled={"error" in previa} onClick={() => void ejecutar(() => crearCuotas(patientId, plan.plan_id, { cuotas: n, primera, periodicidad: per }), () => setAbierto(false))}>Guardar cuotas</Button><Button variant="fantasma" onClick={() => setAbierto(false)}>Cancelar</Button></div>
        </div>
      )}
    </div>
  );
}

function FilaPago({ pago, datos, patientId, onDatos }: { pago: PagoCuenta; datos: DatosCuenta; patientId: string; onDatos: (d: DatosCuenta) => void }) {
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const anulado = pago.estado === "anulado";
  async function anular() {
    setOcupado(true); setError(null);
    const r = await conRespuesta(anularPago(patientId, pago.payment_id, motivo));
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    onDatos(r.datos); setAnulando(false);
  }
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <p className={cn("datos w-36 whitespace-nowrap text-base font-bold text-marino-900", anulado && "line-through")}>Recibo N.º {pago.numero}</p>
        <p className="datos min-w-44 whitespace-nowrap text-base text-tinta-suave">{fechaHora(pago.fecha)}</p>
        <p className={cn("datos w-32 whitespace-nowrap text-lg font-bold", anulado && "line-through")}>{formatoCop(pago.total)}</p>
        <p className="min-w-0 flex-1 text-base text-tinta-suave">{pago.medios.map((m) => `${nombreMedio(m.medio, datos.medios)} ${formatoCop(m.monto)}`).join(" + ")}{pago.a_favor > 0 ? ` · ${formatoCop(pago.a_favor)} a favor` : ""}</p>
        {anulado ? <Badge tone="peligro">Anulado</Badge> : null}
      </div>
      <div className="mt-1 flex flex-wrap gap-2">
        <Link href={`/caja/recibos/${pago.receipt_id}`} target="_blank" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-marino-800 hover:underline"><Receipt aria-hidden="true" className="size-5" />Ver e imprimir recibo</Link>
        {datos.puedeAnular && !anulado && !anulando ? <Button variant="fantasma" onClick={() => setAnulando(true)}>Anular este pago</Button> : null}
      </div>
      {anulando ? (
        <div className="mt-2 grid max-w-xl gap-2 rounded-lg border border-peligro-borde bg-peligro-fondo p-3">
          <p className="text-base font-semibold text-peligro">Anular el pago deja el recibo N.º {pago.numero} marcado como anulado (conserva su número) y devuelve el dinero a la deuda.</p>
          <Label htmlFor={`an-${pago.payment_id}`}>Motivo</Label>
          <Input id={`an-${pago.payment_id}`} value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} />
          {error ? <Alert tone="peligro">{error}</Alert> : null}
          <div className="flex gap-2"><Button variant="peligro" loading={ocupado} onClick={() => void anular()}>Anular pago</Button><Button variant="fantasma" onClick={() => setAnulando(false)}>Cancelar</Button></div>
        </div>
      ) : null}
    </li>
  );
}

function AplicarSaldo({ patientId, c, onDatos, onCerrar }: { patientId: string; c: CuentaPaciente; onDatos: (d: DatosCuenta) => void; onCerrar: () => void }) {
  const max = Math.min(c.saldo_favor, c.debe);
  const [monto, setMonto] = useState<number | null>(max);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function aplicar() {
    setOcupado(true); setError(null);
    const r = await conRespuesta(aplicarSaldoFavor(patientId, null, monto));
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    onDatos(r.datos); onCerrar();
  }
  return (
    <section aria-labelledby="as-t" className="grid max-w-xl gap-3 rounded-lg border-2 border-marino-900 bg-superficie p-4">
      <h3 id="as-t" className="text-xl font-bold text-marino-900">Aplicar saldo a favor</h3>
      <p className="text-base">Tiene {formatoCop(c.saldo_favor)} a favor y debe {formatoCop(c.debe)}. Se aplica primero al presupuesto más antiguo.</p>
      <div><Label htmlFor="as-v">Valor a aplicar</Label><InputPesos id="as-v" valor={monto} onChange={setMonto} /></div>
      {error ? <Alert tone="peligro">{error}</Alert> : null}
      <div className="flex gap-2"><Button onClick={() => void aplicar()} loading={ocupado} disabled={!monto || monto > max}>Aplicar</Button><Button variant="fantasma" onClick={onCerrar}>Cancelar</Button></div>
    </section>
  );
}

function DevolverSaldo({ patientId, datos, onDatos, onCerrar }: { patientId: string; datos: DatosCuenta; onDatos: (d: DatosCuenta) => void; onCerrar: () => void }) {
  const [monto, setMonto] = useState<number | null>(datos.cuenta.saldo_favor);
  const [medio, setMedio] = useState("efectivo");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const llave = useRef(nuevaLlave());
  async function devolver() {
    setOcupado(true); setError(null);
    const r = await conRespuesta(devolverSaldoFavor(patientId, { llave: llave.current, monto: monto ?? 0, medio, motivo }));
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    onDatos(r.datos); onCerrar();
  }
  return (
    <section aria-labelledby="dv-t" className="grid max-w-xl gap-3 rounded-lg border-2 border-marino-900 bg-superficie p-4">
      <h3 id="dv-t" className="text-xl font-bold text-marino-900">Devolver saldo a favor</h3>
      <p className="text-base">Sale de tu caja abierta como un egreso con motivo. Tiene {formatoCop(datos.cuenta.saldo_favor)} a favor.</p>
      <div><Label htmlFor="dv-v">Valor a devolver</Label><InputPesos id="dv-v" valor={monto} onChange={setMonto} /></div>
      <div><Label htmlFor="dv-m">Medio</Label><Select id="dv-m" value={medio} onChange={(e) => setMedio(e.target.value)}>{datos.medios.map((m) => <option key={m.code} value={m.code}>{m.nombre}</option>)}</Select></div>
      <div><Label htmlFor="dv-mo">Motivo</Label><Input id="dv-mo" value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} /></div>
      {error ? <Alert tone="peligro">{error}</Alert> : null}
      <div className="flex gap-2"><Button onClick={() => void devolver()} loading={ocupado} disabled={!monto || monto > datos.cuenta.saldo_favor}>Devolver</Button><Button variant="fantasma" onClick={onCerrar}>Cancelar</Button></div>
    </section>
  );
}

function AbrirCajaAviso({ patientId, onDatos }: { patientId: string; onDatos: (d: DatosCuenta) => void }) {
  const [base, setBase] = useState<number | null>(0);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function abrir() {
    setOcupado(true); setError(null);
    const r = await conRespuesta(abrirCajaDesdeCuenta(patientId, base ?? 0));
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    onDatos(r.datos);
  }
  return (
    <div className="grid gap-3 rounded-lg border border-aviso-borde bg-aviso-fondo p-4 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
      <div><p className="text-base font-bold text-aviso">Abre tu caja para recibir abonos</p><p className="text-base text-tinta">Escribe con cuánto efectivo empiezas (puede ser $ 0).</p></div>
      <div><Label htmlFor="ac-base">Base en efectivo</Label><InputPesos id="ac-base" valor={base} onChange={setBase} /></div>
      <Button onClick={() => void abrir()} loading={ocupado}>Abrir caja</Button>
      {error ? <div className="sm:col-span-3"><Alert tone="peligro">{error}</Alert></div> : null}
    </div>
  );
}

/** Pestaña «Cuenta» de la ficha: total, pagado, debe y saldo a favor; recibir abono en un paso; recibos, cuotas, anulaciones y saldo a favor. */
export function CuentaPacienteView({ patientId, inicial = null }: { patientId: string; /** Datos ya cargados (evita la primera consulta). */ inicial?: DatosCuenta | null }) {
  const [datos, setDatos] = useState<DatosCuenta | null>(inicial);
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<"ninguno" | "abono" | "aplicar" | "devolver">("ninguno");
  const [recibo, setRecibo] = useState<{ r: Recibo; repetido: boolean; avisos: AvisosAbono } | null>(null);

  useEffect(() => {
    if (inicial) return;
    let vivo = true;
    conRespuesta(abrirCuenta(patientId), 25_000, "El servidor está demorado y no pudimos abrir la cuenta. Actualiza la página.").then((r) => { if (!vivo) return; if (r.ok) setDatos(r.datos); else setError(r.error); });
    return () => { vivo = false; };
  }, [patientId, inicial]);

  if (error) return <Alert tone="peligro">{error}</Alert>;
  if (!datos) return <p role="status" className="flex items-center gap-2 py-6 text-base text-tinta-suave"><Spinner />Abriendo la cuenta…</p>;
  const c = datos.cuenta;
  const cuotasPorPlan = (id: string) => c.cuotas.filter((q) => q.plan_id === id);

  return (
    <div className="grid gap-5">
      <Resumen c={c} />

      {datos.puedeCobrar && !datos.caja ? <AbrirCajaAviso patientId={patientId} onDatos={setDatos} /> : null}

      {panel === "ninguno" && !recibo ? (
        <div className="flex flex-wrap gap-3">
          {datos.puedeCobrar ? <Button className="min-h-14 px-8 text-lg" onClick={() => setPanel("abono")} disabled={!datos.caja}><HandCoins aria-hidden="true" className="size-6" />Recibir abono</Button> : <p className="text-base text-tinta-suave">Tu usuario consulta la cuenta; los cobros los hace recepción o caja.</p>}
          {datos.puedeCobrar && datos.flexibles && c.saldo_favor > 0 && c.debe > 0 ? <Button variant="secundario" className="min-h-14" onClick={() => setPanel("aplicar")}>Aplicar saldo a favor</Button> : null}
          {datos.puedeAnular && c.saldo_favor > 0 && datos.caja ? <Button variant="fantasma" className="min-h-14" onClick={() => setPanel("devolver")}><RotateCcw aria-hidden="true" className="size-5" />Devolver saldo a favor</Button> : null}
        </div>
      ) : null}

      {panel === "abono" ? <AbonoForm patientId={patientId} datos={datos} onCancelar={() => setPanel("ninguno")} onGuardado={(d, r, rep, avisos) => { setDatos(d); setRecibo({ r, repetido: rep, avisos }); setPanel("ninguno"); }} /> : null}
      {panel === "aplicar" ? <AplicarSaldo patientId={patientId} c={c} onDatos={setDatos} onCerrar={() => setPanel("ninguno")} /> : null}
      {panel === "devolver" ? <DevolverSaldo patientId={patientId} datos={datos} onDatos={setDatos} onCerrar={() => setPanel("ninguno")} /> : null}
      {recibo ? <ReciboConfirmado recibo={recibo.r} repetido={recibo.repetido} avisos={recibo.avisos} telefono={datos.paciente.telefono} onCerrar={() => setRecibo(null)} /> : null}

      <section aria-labelledby="cu-planes" className="grid gap-3">
        <h3 id="cu-planes" className="text-xl font-bold text-marino-900">Qué se debe</h3>
        {c.planes.length === 0 ? (
          <p className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-5 text-base text-tinta-suave">Todavía no hay presupuestos aceptados. Cuando el paciente acepte uno, aquí verás cuánto debe por cada tratamiento. Si recibes un abono antes, queda como saldo a favor.</p>
        ) : c.planes.map((p) => (
          <article key={p.plan_id} className="rounded-lg border border-linea bg-superficie p-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <h4 className="text-lg font-bold text-marino-900">Presupuesto N.º {p.numero}{p.version > 1 ? ` (versión ${p.version})` : ""}</h4>
              {p.debe === 0 ? <Badge tone="exito">Pagado</Badge> : <Badge tone="aviso">Debe {formatoCop(p.debe)}</Badge>}
              <span className="datos ml-auto text-base text-tinta-suave">{formatoCop(p.pagado)} de {formatoCop(p.total)}</span>
            </div>
            <ul className="mt-2 divide-y divide-linea">
              {p.items.map((i) => (
                <li key={i.item_id} className="py-2">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <p className="min-w-48 flex-1 text-base font-semibold">{i.descripcion}{i.diente ? <span className="datos font-normal text-tinta-suave"> · diente {i.diente}</span> : null}</p>
                    <p className="datos text-base text-tinta-suave">{formatoCop(i.pagado)} de {formatoCop(i.total)}</p>
                    <p className={cn("datos w-40 whitespace-nowrap text-right text-base font-bold", i.saldo === 0 ? "text-exito" : "text-marino-900")}>{i.saldo === 0 ? "Pagado" : `Debe ${formatoCop(i.saldo)}`}</p>
                  </div>
                  <div aria-hidden="true" className="mt-1 h-1.5 overflow-hidden rounded-full bg-linea"><div className="h-full bg-exito" style={{ width: `${i.total ? Math.round((i.pagado / i.total) * 100) : 100}%` }} /></div>
                </li>
              ))}
            </ul>
            <CuotasDelPlan patientId={patientId} plan={p} cuotas={cuotasPorPlan(p.plan_id)} datos={datos} onDatos={setDatos} />
          </article>
        ))}
      </section>

      <section aria-labelledby="cu-pagos" className="grid gap-2">
        <h3 id="cu-pagos" className="text-xl font-bold text-marino-900">Abonos y recibos</h3>
        {c.pagos.length === 0 ? <p className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-5 text-base text-tinta-suave">Todavía no hay abonos. Cada abono que recibas genera su recibo, aunque sea parcial.</p> : (
          <ul className="divide-y divide-linea rounded-lg border border-linea bg-superficie px-4">
            {c.pagos.map((p) => <FilaPago key={p.payment_id} pago={p} datos={datos} patientId={patientId} onDatos={setDatos} />)}
          </ul>
        )}
      </section>
    </div>
  );
}
