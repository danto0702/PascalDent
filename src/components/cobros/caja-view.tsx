"use client";

import { Lock, MessageCircle, Plus, Printer, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { abrirCaja, buscarRecibosAccion, cerrarCaja, registrarMovimiento } from "@/app/(app)/caja/actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { espaciosIguales } from "@/lib/espacios";
import { urlWhatsapp } from "@/lib/agenda/whatsapp";
import { etiquetaOrigen } from "@/lib/cobros/reporte";
import { diferenciaCierre } from "@/lib/cobros/reparto";
import { mensajeWhatsappRecordatorio, nombreMedio } from "@/lib/cobros/recibo";
import type { CuentaPorCobrar, MedioPago, MovimientoCaja, PagoPorVerificar, Recibo, ResumenCaja, SesionCaja } from "@/lib/cobros/tipos";
import { fechaHora } from "@/lib/historia/formato";
import { conRespuesta, SIN_CARGA } from "@/lib/respuesta";
import { formatoCop } from "@/lib/presupuestos/dinero";
import { fechaLargaIso } from "@/lib/presupuestos/resumen";
import { nuevaLlave } from "@/lib/cobros/llave";
import { InputPesos } from "./input-pesos";
import { PorVerificar } from "./por-verificar";

export interface DatosCaja {
  caja: SesionCaja | null;
  resumen: ResumenCaja | null;
  movimientos: MovimientoCaja[];
  historial: SesionCaja[];
  cuentas: CuentaPorCobrar[];
  recibos: Recibo[];
  medios: MedioPago[];
  usuarios: Record<string, string>;
  clinica: string;
  veTodas: boolean;
  puedeAnular: boolean;
  /** Pagos por verificar (vacío si esta persona no confirma pagos). */
  pendientes: PagoPorVerificar[];
  puedeVerificar: boolean;
}

type TabId = "hoy" | "verificar" | "cuentas" | "recibos" | "historial";
const TABS: ReadonlyArray<{ id: TabId; etiqueta: string }> = [{ id: "hoy", etiqueta: "Hoy" }, { id: "verificar", etiqueta: "Por verificar" }, { id: "cuentas", etiqueta: "Por cobrar" }, { id: "recibos", etiqueta: "Recibos" }, { id: "historial", etiqueta: "Cajas cerradas" }];

function hora(iso: string): string {
  return espaciosIguales(new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)));
}

function Cifra({ etiqueta, valor, resaltar }: { etiqueta: string; valor: number; resaltar?: boolean }) {
  return (
    <div className={cn("px-4 py-3", resaltar && "bg-amarillo-50")}>
      <dt className="text-base font-semibold text-tinta-suave">{etiqueta}</dt>
      <dd className="datos text-2xl font-bold text-marino-900 sm:text-3xl">{formatoCop(valor)}</dd>
    </div>
  );
}

function AbrirCaja({ onListo }: { onListo: () => void }) {
  const [base, setBase] = useState<number | null>(0);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function abrir() {
    setOcupado(true); setError(null);
    const r = await conRespuesta(abrirCaja(base ?? 0));
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    onListo();
  }
  return (
    <section aria-labelledby="ac-t" className="grid max-w-xl gap-4 rounded-lg border-2 border-marino-900 bg-superficie p-5">
      <h2 id="ac-t" className="text-2xl font-bold text-marino-900">Abrir caja</h2>
      <p className="text-base text-tinta-suave">Escribe con cuánto efectivo empiezas el turno (la base). Puede ser $ 0. Mientras tu caja esté cerrada no puedes recibir abonos.</p>
      <div className="max-w-xs"><Label htmlFor="ac-base">Base en efectivo</Label><InputPesos id="ac-base" grande valor={base} onChange={setBase} autoFocus /></div>
      {error ? <Alert tone="peligro">{error}</Alert> : null}
      <div><Button className="min-h-14 px-8 text-lg" onClick={() => void abrir()} loading={ocupado} loadingText="Abriendo…">Abrir mi caja</Button></div>
    </section>
  );
}

function Movimiento({ medios, onListo, onCancelar }: { medios: MedioPago[]; onListo: () => void; onCancelar: () => void }) {
  const [tipo, setTipo] = useState<"ingreso" | "egreso">("egreso");
  const [monto, setMonto] = useState<number | null>(null);
  const [medio, setMedio] = useState("efectivo");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const llave = useRef(nuevaLlave());
  async function guardar() {
    setOcupado(true); setError(null);
    const r = await conRespuesta(registrarMovimiento({ llave: llave.current, tipo, monto: monto ?? 0, motivo, medio }));
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    onListo();
  }
  return (
    <section aria-labelledby="mv-t" className="grid max-w-2xl gap-4 rounded-lg border-2 border-marino-900 bg-superficie p-4 lg:p-5">
      <h3 id="mv-t" className="text-xl font-bold text-marino-900">Registrar un movimiento de caja</h3>
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="sr-only">Tipo de movimiento</legend>
        {(["egreso", "ingreso"] as const).map((t) => (
          <label key={t} className={cn("flex min-h-12 cursor-pointer items-center justify-center rounded-lg border-2 px-3 text-base font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-marino-900", tipo === t ? "border-marino-900 bg-marino-900 text-white" : "border-linea-fuerte text-marino-900 hover:bg-marino-50")}>
            <input type="radio" name="mv-tipo" className="sr-only" checked={tipo === t} onChange={() => setTipo(t)} />{t === "egreso" ? "Sale dinero" : "Entra dinero"}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Label htmlFor="mv-v">Valor</Label><InputPesos id="mv-v" valor={monto} onChange={setMonto} /></div>
        <div><Label htmlFor="mv-m">Medio</Label><Select id="mv-m" value={medio} onChange={(e) => setMedio(e.target.value)}>{medios.map((m) => <option key={m.code} value={m.code}>{m.nombre}</option>)}</Select></div>
      </div>
      <div><Label htmlFor="mv-mo">Motivo (obligatorio)</Label><Input id="mv-mo" value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: compra de papelería" /></div>
      {error ? <Alert tone="peligro">{error}</Alert> : null}
      <div className="flex flex-wrap gap-3"><Button onClick={() => void guardar()} loading={ocupado} disabled={!monto || motivo.trim().length < 5}>Guardar movimiento</Button><Button variant="fantasma" onClick={onCancelar}>Cancelar</Button></div>
    </section>
  );
}

function Cierre({ caja, esperado, onListo, onCancelar }: { caja: SesionCaja; esperado: number; onListo: () => void; onCancelar: () => void }) {
  const [conteo, setConteo] = useState<number | null>(null);
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const dif = conteo === null ? null : diferenciaCierre(esperado, conteo);
  async function cerrar() {
    setOcupado(true); setError(null);
    const r = await conRespuesta(cerrarCaja(caja.id, conteo ?? 0, nota));
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    onListo();
  }
  return (
    <section aria-labelledby="ci-t" className="grid max-w-2xl gap-4 rounded-lg border-2 border-marino-900 bg-superficie p-4 lg:p-5">
      <h3 id="ci-t" className="text-xl font-bold text-marino-900">Cerrar caja</h3>
      <p className="text-base">Cuenta el efectivo que hay en la caja y escríbelo. El sistema calcula lo que debería haber ({formatoCop(esperado)}) y la diferencia.</p>
      <div className="max-w-xs"><Label htmlFor="ci-v">Efectivo contado</Label><InputPesos id="ci-v" grande valor={conteo} onChange={setConteo} autoFocus /></div>
      {dif !== null ? (
        <p aria-live="polite" className={cn("datos rounded-lg border px-4 py-3 text-lg font-bold", dif === 0 ? "border-exito-borde bg-exito-fondo text-exito" : "border-aviso-borde bg-aviso-fondo text-aviso")}>
          {dif === 0 ? "La caja cuadra." : dif < 0 ? `Faltan ${formatoCop(-dif)}.` : `Sobran ${formatoCop(dif)}.`}
        </p>
      ) : null}
      {dif !== null && dif !== 0 ? <div><Label htmlFor="ci-n">Explica la diferencia (obligatorio)</Label><Input id="ci-n" value={nota} maxLength={500} onChange={(e) => setNota(e.target.value)} /></div> : null}
      {error ? <Alert tone="peligro">{error}</Alert> : null}
      <div className="flex flex-wrap gap-3"><Button variant="peligro" onClick={() => void cerrar()} loading={ocupado} disabled={conteo === null || (dif !== 0 && nota.trim().length < 5)}><Lock aria-hidden="true" className="size-5" />Cerrar la caja</Button><Button variant="fantasma" onClick={onCancelar}>Cancelar</Button></div>
    </section>
  );
}

function TablaResumen({ filas, medios }: { filas: Array<{ medio: string; nombre?: string; ingresos: number; egresos: number }>; medios: MedioPago[] }) {
  if (!filas.length) return <p className="text-base text-tinta-suave">Todavía no hay movimientos.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-96 border-collapse text-base">
        <thead><tr className="border-b border-linea-fuerte text-left text-sm text-tinta-suave"><th scope="col" className="py-1.5 pr-2 font-semibold">Medio</th><th scope="col" className="px-2 py-1.5 text-right font-semibold">Entró</th><th scope="col" className="px-2 py-1.5 text-right font-semibold">Salió</th><th scope="col" className="py-1.5 pl-2 text-right font-semibold">Neto</th></tr></thead>
        <tbody>{filas.map((f) => <tr key={f.medio} className="border-b border-linea"><th scope="row" className="py-2 pr-2 text-left font-semibold">{f.nombre ?? nombreMedio(f.medio, medios)}</th><td className="datos px-2 py-2 text-right">{formatoCop(f.ingresos)}</td><td className="datos px-2 py-2 text-right">{f.egresos ? `− ${formatoCop(f.egresos)}` : "—"}</td><td className="datos py-2 pl-2 text-right font-bold text-marino-900">{formatoCop(f.ingresos - f.egresos)}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

function VistaHoy({ d, onRefrescar }: { d: DatosCaja; onRefrescar: () => void }) {
  const [panel, setPanel] = useState<"ninguno" | "movimiento" | "cierre">("ninguno");
  const mios = d.caja ? d.movimientos.filter((m) => m.session_id === d.caja?.id) : [];
  const entro = mios.filter((m) => m.tipo === "ingreso").reduce((s, m) => s + m.monto, 0);
  const salio = mios.filter((m) => m.tipo === "egreso").reduce((s, m) => s + m.monto, 0);
  if (!d.caja) return <div className="grid gap-5"><AbrirCaja onListo={onRefrescar} />{d.movimientos.length ? <Lista d={d} /> : null}</div>;
  const esperado = d.resumen?.esperado_efectivo ?? d.caja.base;
  return (
    <div className="grid gap-5">
      <p className="text-base text-tinta-suave">Tu caja está abierta desde las <span className="datos font-semibold text-tinta">{hora(d.caja.abierta_en)}</span> con una base de <span className="datos font-semibold text-tinta">{formatoCop(d.caja.base)}</span>.</p>
      <dl className="grid grid-cols-2 divide-x divide-y divide-linea overflow-hidden rounded-lg border border-linea-fuerte bg-superficie lg:grid-cols-4 lg:divide-y-0">
        <Cifra etiqueta="Efectivo que debe haber" valor={esperado} resaltar />
        <Cifra etiqueta="Entró hoy" valor={entro} />
        <Cifra etiqueta="Salió hoy" valor={salio} />
        <Cifra etiqueta="Base" valor={d.caja.base} />
      </dl>
      {panel === "ninguno" ? (
        <div className="flex flex-wrap gap-3">
          <Button variant="secundario" className="min-h-12" onClick={() => setPanel("movimiento")}><Plus aria-hidden="true" className="size-5" />Registrar entrada o salida de dinero</Button>
          <Button variant="secundario" className="min-h-12" onClick={() => setPanel("cierre")}><Lock aria-hidden="true" className="size-5" />Cerrar caja</Button>
        </div>
      ) : null}
      {panel === "movimiento" ? <Movimiento medios={d.medios} onListo={() => { setPanel("ninguno"); onRefrescar(); }} onCancelar={() => setPanel("ninguno")} /> : null}
      {panel === "cierre" ? <Cierre caja={d.caja} esperado={esperado} onListo={() => { setPanel("ninguno"); onRefrescar(); }} onCancelar={() => setPanel("ninguno")} /> : null}
      <section aria-labelledby="rm-t" className="grid gap-2"><h2 id="rm-t" className="text-xl font-bold text-marino-900">Resumen por medio de pago</h2><TablaResumen filas={d.resumen?.por_medio ?? []} medios={d.medios} /></section>
      <Lista d={d} />
    </div>
  );
}

function Lista({ d }: { d: DatosCaja }) {
  return (
    <section aria-labelledby="mh-t" className="grid gap-2">
      <h2 id="mh-t" className="text-xl font-bold text-marino-900">{d.veTodas ? "Movimientos de hoy en la clínica" : "Mis movimientos de hoy"}</h2>
      {d.movimientos.length === 0 ? <p className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-5 text-base text-tinta-suave">Todavía no hay movimientos hoy. Los abonos que recibas aparecerán aquí al instante.</p> : (
        <ul className="divide-y divide-linea rounded-lg border border-linea bg-superficie px-4">
          {d.movimientos.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
              <span className="datos w-28 whitespace-nowrap text-base text-tinta-suave">{hora(m.created_at)}</span>
              <span className="min-w-52 flex-1 text-base">
                <span className="font-semibold">{etiquetaOrigen(m.origen)}</span>
                {m.recibo ? <span className="datos"> · Recibo N.º {m.recibo}</span> : null}
                <span className="block text-sm text-tinta-suave">{[m.paciente, nombreMedio(m.medio, d.medios), m.motivo, d.veTodas && m.user_id ? d.usuarios[m.user_id] : null].filter(Boolean).join(" · ")}</span>
              </span>
              <span className={cn("datos w-32 text-right text-lg font-bold", m.tipo === "ingreso" ? "text-exito" : "text-peligro")}>{m.tipo === "ingreso" ? "+" : "−"} {formatoCop(m.monto)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function VistaCuentas({ d }: { d: DatosCaja }) {
  const [soloVencidas, setSoloVencidas] = useState(false);
  const filas = d.cuentas.filter((c) => !soloVencidas || c.cuotas_vencidas > 0);
  const total = d.cuentas.reduce((s, c) => s + c.deuda, 0);
  const vencidas = d.cuentas.filter((c) => c.cuotas_vencidas > 0).length;
  return (
    <div className="grid gap-4">
      <dl className="grid grid-cols-2 divide-x divide-linea overflow-hidden rounded-lg border border-linea-fuerte bg-superficie">
        <Cifra etiqueta="Por cobrar en total" valor={total} resaltar />
        <div className="px-4 py-3"><dt className="text-base font-semibold text-tinta-suave">Pacientes con cuotas vencidas</dt><dd className="datos text-2xl font-bold text-peligro sm:text-3xl">{vencidas}</dd></div>
      </dl>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base"><input type="checkbox" checked={soloVencidas} onChange={(e) => setSoloVencidas(e.target.checked)} className="size-5 accent-marino-900" />Ver solo a quienes tienen cuotas vencidas</label>
      {filas.length === 0 ? <p className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-5 text-base text-tinta-suave">{d.cuentas.length ? "Nadie tiene cuotas vencidas." : "No hay cuentas por cobrar. Todos los pacientes están al día."}</p> : (
        <ul className="divide-y divide-linea rounded-lg border border-linea bg-superficie px-4">
          {filas.map((c) => {
            const wa = urlWhatsapp(c.telefono, mensajeWhatsappRecordatorio({ clinica: d.clinica, paciente: c.paciente, deuda: c.deuda, cuotasVencidas: c.cuotas_vencidas }));
            return (
              <li key={c.patient_id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                <div className="min-w-52 flex-1">
                  <Link href={`/pacientes/${c.patient_id}?pestana=cuenta`} className="text-lg font-bold text-marino-800 hover:underline">{c.paciente}</Link>
                  <p className="datos text-sm text-tinta-suave">{c.documento}{c.ultimo_pago ? ` · último abono ${fechaHora(c.ultimo_pago)}` : " · sin abonos"}</p>
                </div>
                {c.cuotas_vencidas > 0 ? <Badge tone="peligro">{c.cuotas_vencidas} {c.cuotas_vencidas === 1 ? "cuota vencida" : "cuotas vencidas"} · {formatoCop(c.valor_vencido)}</Badge> : c.proximo_vencimiento ? <Badge tone="info">Próxima cuota {fechaLargaIso(c.proximo_vencimiento)}</Badge> : null}
                <span className="datos w-32 text-right text-xl font-bold text-marino-900">{formatoCop(c.deuda)}</span>
                {wa ? <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-marino-900 px-3 text-base font-semibold text-marino-900 no-underline hover:bg-marino-50"><MessageCircle aria-hidden="true" className="size-5" />Recordar</a> : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function VistaRecibos({ d }: { d: DatosCaja }) {
  const [texto, setTexto] = useState("");
  const [lista, setLista] = useState<Recibo[]>(d.recibos);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true); setError(null);
    const r = await conRespuesta(buscarRecibosAccion(texto), 25_000, SIN_CARGA);
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    setLista(r.recibos);
  }
  return (
    <div className="grid gap-4">
      <form onSubmit={(e) => void buscar(e)} className="flex flex-wrap items-end gap-3" role="search">
        <div className="min-w-64 flex-1"><Label htmlFor="rb-q">Buscar por número de recibo o nombre del paciente</Label><Input id="rb-q" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ej.: 125 o Ana Pérez" /></div>
        <Button type="submit" loading={ocupado}><Search aria-hidden="true" className="size-5" />Buscar</Button>
      </form>
      {error ? <Alert tone="peligro">{error}</Alert> : null}
      {lista.length === 0 ? <p className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-5 text-base text-tinta-suave">No encontramos recibos con eso.</p> : (
        <ul className="divide-y divide-linea rounded-lg border border-linea bg-superficie px-4">
          {lista.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
              <span className={cn("datos w-32 whitespace-nowrap text-lg font-bold text-marino-900", r.estado === "anulado" && "line-through")}>N.º {r.numero}</span>
              <span className="min-w-48 flex-1 text-base"><span className="font-semibold">{r.datos.paciente}</span><span className="datos block text-sm text-tinta-suave">{fechaHora(r.created_at)} · {r.datos.medios.map((m) => m.nombre).join(" + ")}</span></span>
              {r.estado === "anulado" ? <Badge tone="peligro">Anulado</Badge> : null}
              <span className={cn("datos w-28 text-right text-lg font-bold", r.estado === "anulado" && "line-through")}>{formatoCop(r.datos.total)}</span>
              <Link href={`/caja/recibos/${r.id}`} target="_blank" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-marino-900 px-3 text-base font-semibold text-marino-900 no-underline hover:bg-marino-50"><Printer aria-hidden="true" className="size-5" />Ver e imprimir</Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function VistaHistorial({ d }: { d: DatosCaja }) {
  if (!d.historial.length) return <p className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-5 text-base text-tinta-suave">Todavía no hay cajas cerradas.</p>;
  return (
    <ul className="grid gap-3">
      {d.historial.map((s) => (
        <li key={s.id} className="rounded-lg border border-linea bg-superficie p-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <p className="text-lg font-bold text-marino-900">{s.usuario_nombre ?? "Caja"}</p>
            <p className="datos text-base text-tinta-suave">{fechaHora(s.abierta_en)} → {s.cerrada_en ? fechaHora(s.cerrada_en) : ""}</p>
            <Badge tone={s.diferencia === 0 ? "exito" : "aviso"}>{s.diferencia === 0 ? "Cuadró" : (s.diferencia ?? 0) < 0 ? `Faltaron ${formatoCop(-(s.diferencia ?? 0))}` : `Sobraron ${formatoCop(s.diferencia ?? 0)}`}</Badge>
          </div>
          <p className="datos mt-1 text-base">Base {formatoCop(s.base)} · esperado {formatoCop(s.esperado_efectivo ?? 0)} · contado {formatoCop(s.conteo_efectivo ?? 0)}</p>
          {s.nota_cierre ? <p className="text-base text-tinta-suave">Nota: {s.nota_cierre}</p> : null}
          {s.resumen?.length ? <details className="mt-2"><summary className="min-h-11 cursor-pointer content-center text-base font-semibold text-marino-800">Ver por medio de pago</summary><TablaResumen filas={s.resumen} medios={d.medios} /></details> : null}
        </li>
      ))}
    </ul>
  );
}

/** /caja: abrir y cerrar caja, movimientos del día, resumen por medio, cuentas por cobrar, recibos e historial. */
export function CajaView({ datos, pestana }: { datos: DatosCaja; pestana?: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>(() => TABS.find((t) => t.id === pestana && (t.id !== "verificar" || datos.puedeVerificar))?.id ?? "hoy");
  const [pendientes, setPendientes] = useState(datos.pendientes);
  const tabs = TABS.filter((t) => t.id !== "verificar" || datos.puedeVerificar);
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const refrescar = useMemo(() => () => router.refresh(), [router]);
  function teclas(e: React.KeyboardEvent, i: number) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const j = (i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
    setTab(tabs[j].id);
    refs.current[tabs[j].id]?.focus();
  }
  return (
    <div className="grid gap-5">
      <div role="tablist" aria-label="Secciones de caja" className="flex flex-wrap gap-x-1 border-b border-linea-fuerte">
        {tabs.map((t, i) => (
          <button key={t.id} ref={(el) => void (refs.current[t.id] = el)} role="tab" type="button" id={`tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`panel-${t.id}`} tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)} onKeyDown={(e) => teclas(e, i)}
            className={cn("-mb-px min-h-12 rounded-t-lg border-b-4 px-3 max-sm:flex-auto sm:px-5 text-base font-semibold", tab === t.id ? "border-amarillo-400 bg-superficie text-marino-900" : "border-transparent text-tinta-suave hover:bg-marino-50 hover:text-marino-900")}>
            {t.etiqueta}
            {t.id === "verificar" ? <span className={cn("datos ml-2 inline-flex min-w-7 items-center justify-center rounded-full px-2 text-sm font-bold", pendientes.length ? "bg-amarillo-400 text-marino-900" : "bg-superficie-2 text-tinta-suave")} aria-label={`${pendientes.length} por verificar`}>{pendientes.length}</span> : null}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="panel-hoy" aria-labelledby="tab-hoy" hidden={tab !== "hoy"}>
        {datos.puedeVerificar && pendientes.length > 0 ? (
          <button type="button" onClick={() => setTab("verificar")} className="mb-4 flex min-h-12 w-full items-center gap-3 rounded-lg border-2 border-amarillo-500 bg-amarillo-50 px-4 text-left text-base font-semibold text-marino-900 hover:bg-amarillo-100">
            <span className="datos inline-flex size-8 items-center justify-center rounded-full bg-amarillo-400 text-lg font-bold">{pendientes.length}</span>
            {pendientes.length === 1 ? "Hay 1 pago por verificar: confirma que el dinero llegó a la cuenta." : `Hay ${pendientes.length} pagos por verificar: confirma que el dinero llegó a la cuenta.`}
          </button>
        ) : null}
        <VistaHoy d={datos} onRefrescar={refrescar} />
      </div>
      {datos.puedeVerificar ? <div role="tabpanel" id="panel-verificar" aria-labelledby="tab-verificar" hidden={tab !== "verificar"}><PorVerificar pagos={pendientes} onCambio={setPendientes} /></div> : null}
      <div role="tabpanel" id="panel-cuentas" aria-labelledby="tab-cuentas" hidden={tab !== "cuentas"}><VistaCuentas d={datos} /></div>
      <div role="tabpanel" id="panel-recibos" aria-labelledby="tab-recibos" hidden={tab !== "recibos"}><VistaRecibos d={datos} /></div>
      <div role="tabpanel" id="panel-historial" aria-labelledby="tab-historial" hidden={tab !== "historial"}><VistaHistorial d={datos} /></div>
    </div>
  );
}
