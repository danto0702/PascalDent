"use client";

import { Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { abrirPresupuestos, asignarConvenioPaciente, crearPresupuesto } from "@/app/(app)/presupuestos/actions";
import { DetallePlan } from "@/components/presupuestos/detalle-plan";
import { lineaAEntrada, SelectorLineas, totalesDeLineas, type Linea } from "@/components/presupuestos/selector-lineas";
import { AvisoRecuperado, confirmarDescarte, useGuardarBorrador, useRecuperado } from "@/components/borrador/borradores";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { vigenciaConvenio } from "@/lib/presupuestos/convenios";
import type { DatosPresupuestos } from "@/lib/presupuestos/datos";
import { formatoCop } from "@/lib/presupuestos/dinero";
import { ESTADO_PLAN_LABEL, ESTADO_PLAN_TONO } from "@/lib/presupuestos/estados";
import { fechaLargaIso, tituloPlan } from "@/lib/presupuestos/resumen";
import { nuevaLlave, SIN_RESPUESTA_REPETIBLE } from "@/lib/envio";
import { conRespuesta, SIN_CARGA } from "@/lib/respuesta";

function hoyIso(dias = 0): string {
  const d = new Date(Date.now() + dias * 86400000);
  return d.toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
}

interface BorradorPresupuesto { convenioId: string; lineas: Linea[]; vigencia: string; profesional: string; notas: string; llave?: string }

function NuevoPresupuesto({ patientId, datos, onCreado, onCancelar }: { patientId: string; datos: DatosPresupuestos; onCreado: (d: DatosPresupuestos, planId?: string) => void; onCancelar: () => void }) {
  const hoy = hoyIso();
  const aplicables = datos.convenios.filter((c) => vigenciaConvenio(c, hoy) === "vigente");
  const sugerido = datos.convenioPaciente && aplicables.some((c) => c.id === datos.convenioPaciente?.agreement_id) ? datos.convenioPaciente.agreement_id : "";
  const clave = `presupuesto:${patientId}`;
  const inicio = useRecuperado<BorradorPresupuesto>(clave)?.valor;
  const unico = datos.profesionales.length === 1 ? datos.profesionales[0].id : "";
  const [convenioId, setConvenioId] = useState(inicio && (!inicio.convenioId || aplicables.some((c) => c.id === inicio.convenioId)) ? inicio.convenioId : sugerido);
  // Los servicios se toman de la lista de hoy: si cambió un precio o quitaron un servicio, manda lo actual.
  const [lineas, setLineas] = useState<Linea[]>(() => (inicio?.lineas ?? []).flatMap((l) => { const servicio = datos.servicios.find((s) => s.id === l.servicio.id); return servicio ? [{ ...l, servicio }] : []; }));
  const quitados = (inicio?.lineas.length ?? 0) - (inicio?.lineas.filter((l) => datos.servicios.some((s) => s.id === l.servicio.id)).length ?? 0);
  const [vigencia, setVigencia] = useState(inicio?.vigencia && inicio.vigencia >= hoy ? inicio.vigencia : hoyIso(30));
  const [profesional, setProfesional] = useState(inicio && datos.profesionales.some((p) => p.id === inicio.profesional) ? inicio.profesional : unico);
  const [notas, setNotas] = useState(inicio?.notas ?? "");
  const [llave, setLlave] = useState(() => inicio?.llave ?? nuevaLlave());
  const hay = lineas.length > 0 || !!notas.trim();
  const olvidar = useGuardarBorrador(clave, { convenioId, lineas, vigencia, profesional, notas, llave } satisfies BorradorPresupuesto, hay);
  const limpiar = () => { setConvenioId(sugerido); setLineas([]); setVigencia(hoyIso(30)); setProfesional(unico); setNotas(""); setError(null); setLlave(nuevaLlave()); };
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const convenio = aplicables.find((c) => c.id === convenioId) ?? null;
  const t = totalesDeLineas(lineas, convenio, datos.preciosConvenio);

  async function guardar() {
    setGuardando(true); setError(null);
    const r = await conRespuesta(crearPresupuesto(patientId, { agreement_id: convenioId || null, professional_id: profesional || null, vigencia_hasta: vigencia, notas: notas || null, items: lineas.map(lineaAEntrada) }, llave), undefined, SIN_RESPUESTA_REPETIBLE);
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    olvidar();
    onCreado(r.datos, r.planId);
  }

  return (
    <section aria-labelledby="np-t" className="grid gap-5">
      <h2 id="np-t" className="text-2xl font-bold text-marino-900">Nuevo presupuesto</h2>
      {inicio ? <AvisoRecuperado onDescartar={limpiar} /> : null}
      {quitados > 0 ? <Alert tone="aviso">{quitados === 1 ? "Un servicio que habías agregado ya no está en la lista de precios." : `${quitados} servicios que habías agregado ya no están en la lista de precios.`}</Alert> : null}
      <div className="grid gap-4 md:grid-cols-3">
        {datos.acceso.convenios ? (
          <div>
            <Label htmlFor="np-conv">Convenio</Label>
            <Select id="np-conv" value={convenioId} onChange={(e) => setConvenioId(e.target.value)} disabled={lineas.length > 0} aria-describedby="np-conv-ayuda">
              <option value="">Sin convenio (precio de lista)</option>
              {aplicables.map((c) => <option key={c.id} value={c.id}>{c.nombre} · {c.descuento_pct} %</option>)}
            </Select>
            <p id="np-conv-ayuda" className="mt-1 text-sm text-tinta-suave">{lineas.length ? "Se elige antes de agregar servicios." : sugerido ? "Es el convenio del paciente." : "Opcional."}</p>
          </div>
        ) : null}
        <div><Label htmlFor="np-vig">Vigente hasta</Label><Input id="np-vig" type="date" value={vigencia} min={hoy} onChange={(e) => setVigencia(e.target.value)} /></div>
        <div><Label htmlFor="np-prof">Profesional</Label>
          <Select id="np-prof" value={profesional} onChange={(e) => setProfesional(e.target.value)}><option value="">Sin profesional</option>{datos.profesionales.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</Select></div>
      </div>
      <SelectorLineas servicios={datos.servicios} convenio={convenio} precios={datos.preciosConvenio} lineas={lineas} onChange={setLineas} tratamientos={datos.tratamientosOdonto} puedeTraerOdonto={datos.puedeTraerOdonto} />
      <div><Label htmlFor="np-notas">Notas para el paciente (opcional)</Label><textarea id="np-notas" rows={3} maxLength={2000} value={notas} onChange={(e) => setNotas(e.target.value)} className="min-h-24 w-full rounded-lg border border-linea-fuerte bg-superficie px-3.5 py-2 text-base" /></div>
      <div className="ml-auto grid w-full max-w-md gap-1 rounded-lg border border-linea bg-superficie-2 p-4" aria-label="Total del presupuesto">
        <p className="datos flex justify-between text-base"><span>Subtotal</span><span>{formatoCop(t.subtotal)}</span></p>
        {t.descuento > 0 ? <p className="datos flex justify-between text-base"><span>Descuentos</span><span>− {formatoCop(t.descuento)}</span></p> : null}
        <p className="datos mt-1 flex items-baseline justify-between border-t border-linea-fuerte pt-2 text-marino-900"><span className="text-lg font-bold">Total</span><span className="text-3xl font-bold">{formatoCop(t.total)}</span></p>
        <p className="text-sm text-tinta-suave">Vista previa. Al guardar, el sistema calcula y fija los valores finales.</p>
      </div>
      {error ? <Alert tone="peligro">{error}</Alert> : null}
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => void guardar()} loading={guardando} loadingText="Guardando…" disabled={!lineas.length || t.error}>Guardar presupuesto</Button>
        <Button variant="fantasma" onClick={() => { if (!confirmarDescarte(hay)) return; olvidar(); onCancelar(); }}>Cancelar</Button>
      </div>
    </section>
  );
}

function ConvenioDelPaciente({ patientId, datos, onDatos }: { patientId: string; datos: DatosPresupuestos; onDatos: (d: DatosPresupuestos) => void }) {
  const [id, setId] = useState(datos.convenioPaciente?.agreement_id ?? "");
  const [afiliado, setAfiliado] = useState(datos.convenioPaciente?.numero_afiliado ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!datos.acceso.convenios || (!datos.convenios.length && !datos.convenioPaciente)) return null;
  const cambio = id !== (datos.convenioPaciente?.agreement_id ?? "") || afiliado !== (datos.convenioPaciente?.numero_afiliado ?? "");
  async function guardar() {
    setOcupado(true); setError(null);
    const r = await conRespuesta(asignarConvenioPaciente(patientId, id || null, afiliado));
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    onDatos(r.datos);
  }
  return (
    <section aria-labelledby="cp-t" className="grid gap-3 rounded-lg border border-linea bg-superficie p-4">
      <h3 id="cp-t" className="text-lg font-bold text-marino-900">Convenio del paciente</h3>
      <div className="grid gap-3 md:grid-cols-[2fr_1fr_auto] md:items-end">
        <div><Label htmlFor="cp-conv">Convenio</Label><Select id="cp-conv" value={id} onChange={(e) => setId(e.target.value)} disabled={!datos.acceso.puedeCrear}><option value="">Sin convenio</option>{datos.convenios.map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.activo ? "" : " (inactivo)"}</option>)}</Select></div>
        <div><Label htmlFor="cp-afi">N.º de afiliado</Label><Input id="cp-afi" value={afiliado} maxLength={40} onChange={(e) => setAfiliado(e.target.value)} disabled={!id || !datos.acceso.puedeCrear} className="datos" /></div>
        {datos.acceso.puedeCrear ? <Button variant="secundario" onClick={() => void guardar()} loading={ocupado} disabled={!cambio}>Guardar</Button> : null}
      </div>
      {error ? <Alert tone="peligro">{error}</Alert> : null}
    </section>
  );
}

/** Pestaña «Presupuestos» de la ficha del paciente: lista, crear, detalle, aceptación con firma y compartir. */
export function PresupuestosPaciente({ patientId, planInicial }: { patientId: string; planInicial?: string }) {
  const [datos, setDatos] = useState<DatosPresupuestos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pendiente = useRecuperado(`presupuesto:${patientId}`);
  const [vista, setVista] = useState<{ t: "lista" } | { t: "nuevo" } | { t: "plan"; id: string }>(planInicial ? { t: "plan", id: planInicial } : pendiente ? { t: "nuevo" } : { t: "lista" });

  useEffect(() => {
    let vivo = true;
    conRespuesta(abrirPresupuestos(patientId), 25_000, SIN_CARGA).then((r) => { if (!vivo) return; if (r.ok) setDatos(r.datos); else setError(r.error); });
    return () => { vivo = false; };
  }, [patientId]);

  const plan = useMemo(() => (datos && vista.t === "plan" ? datos.planes.find((p) => p.id === vista.id) ?? null : null), [datos, vista]);

  if (error) return <Alert tone="peligro">{error}</Alert>;
  if (!datos) return <p role="status" className="flex items-center gap-2 py-6 text-base text-tinta-suave"><Spinner />Abriendo los presupuestos…</p>;

  if (vista.t === "nuevo" && datos.acceso.puedeCrear) return <NuevoPresupuesto patientId={patientId} datos={datos} onCancelar={() => setVista({ t: "lista" })} onCreado={(d, id) => { setDatos(d); setVista(id ? { t: "plan", id } : { t: "lista" }); }} />;
  if (vista.t === "plan") {
    if (!plan) return <div className="grid gap-3"><Alert tone="aviso">No encontramos ese presupuesto.</Alert><Button variant="secundario" className="w-fit" onClick={() => setVista({ t: "lista" })}>Ver todos</Button></div>;
    return <DetallePlan patientId={patientId} plan={plan} datos={datos} onDatos={setDatos} onVolver={() => setVista({ t: "lista" })} onSeleccionar={(id) => setVista({ t: "plan", id })} />;
  }

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-bold text-marino-900">Presupuestos y planes de tratamiento</h2>
        {datos.acceso.puedeCrear ? <Button className="ml-auto" onClick={() => setVista({ t: "nuevo" })}><Plus aria-hidden="true" className="size-5" />Nuevo presupuesto</Button> : null}
      </div>
      {!datos.acceso.puedeCrear ? <Alert tone="info">Tu rol puede consultar los presupuestos, pero no crearlos ni cambiarlos.</Alert> : null}
      <ConvenioDelPaciente key={datos.convenioPaciente?.agreement_id ?? "ninguno"} patientId={patientId} datos={datos} onDatos={setDatos} />
      {datos.planes.length ? (
        <ul className="grid gap-3" aria-label="Presupuestos del paciente">
          {datos.planes.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => setVista({ t: "plan", id: p.id })} className="flex min-h-16 w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-linea bg-superficie p-4 text-left hover:border-marino-400 hover:bg-marino-50">
                <span className="min-w-44 flex-1">
                  <span className="block text-lg font-bold text-marino-900">{tituloPlan(p)}</span>
                  <span className="datos block text-sm text-tinta-suave">{fechaLargaIso(p.created_at)} · vigente hasta {fechaLargaIso(p.vigencia_hasta)}{p.profesional_nombre ? ` · ${p.profesional_nombre}` : ""}{p.convenio_nombre ? ` · ${p.convenio_nombre}` : ""}</span>
                </span>
                <Badge tone={ESTADO_PLAN_TONO[p.estado]}>{ESTADO_PLAN_LABEL[p.estado]}</Badge>
                <span className="datos min-w-32 text-right text-xl font-bold whitespace-nowrap text-marino-900">{formatoCop(p.total)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <section className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-6">
          <h3 className="text-lg font-bold text-marino-900">Este paciente aún no tiene presupuestos</h3>
          <p className="mt-1 max-w-2xl text-base text-tinta-suave">{datos.acceso.puedeCrear ? (datos.servicios.length ? "Crea el primero eligiendo servicios de tu lista de precios. También puedes traer los tratamientos que el odontólogo dejó en «plan» en el odontograma." : "Antes de crear un presupuesto, el dueño o un administrador debe cargar los servicios y precios de la clínica en Configuración → Servicios y precios.") : "Cuando se cree uno, aparecerá aquí."}</p>
        </section>
      )}
    </div>
  );
}
