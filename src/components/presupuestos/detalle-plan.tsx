"use client";

import { Check, FileText, MessageCircle, Printer } from "lucide-react";
import { useMemo, useState } from "react";
import { actualizarItem, actualizarPresupuesto, agregarItems, anularItem, cambiarEstadoPresupuesto, crearVersion, marcarRealizado } from "@/app/(app)/presupuestos/actions";
import { AceptarPlan } from "@/components/presupuestos/aceptar-plan";
import { lineaAEntrada, SelectorLineas, totalesDeLineas, type Linea } from "@/components/presupuestos/selector-lineas";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LinkButton } from "@/components/ui/link-button";
import { Select } from "@/components/ui/select";
import { urlWhatsapp } from "@/lib/agenda/whatsapp";
import { fechaHora } from "@/lib/historia/formato";
import type { DatosPresupuestos } from "@/lib/presupuestos/datos";
import { formatoCop, parsearPesos, parsearPorcentajeCentesimas } from "@/lib/presupuestos/dinero";
import { ESTADO_ITEM_LABEL, ESTADO_PLAN_LABEL, ESTADO_PLAN_TONO, transicionPosible } from "@/lib/presupuestos/estados";
import { fechaLargaIso, mensajeWhatsappPlan, tituloPlan, ubicacionItem } from "@/lib/presupuestos/resumen";
import type { ItemPlan, PlanCompleto } from "@/lib/presupuestos/tipos";
import { DIENTES } from "@/components/presupuestos/selector-lineas";
import { LETRAS_SUPERFICIE } from "@/lib/presupuestos/resumen";
import { conRespuesta } from "@/lib/respuesta";

type Salida = { ok: true; datos: DatosPresupuestos } | { ok: false; error: string };

function PedirMotivo({ titulo, boton, onConfirmar, onCancelar, ocupado, obligatorio = true }: { titulo: string; boton: string; onConfirmar: (m: string) => void; onCancelar: () => void; ocupado: boolean; obligatorio?: boolean }) {
  const [m, setM] = useState("");
  const ok = !obligatorio || m.trim().length >= 5;
  return (
    <div className="grid gap-2 rounded-lg border border-peligro-borde bg-peligro-fondo p-3">
      <Label htmlFor="pm-m">{titulo}</Label>
      <Input id="pm-m" value={m} maxLength={1000} onChange={(e) => setM(e.target.value)} placeholder={obligatorio ? "Motivo (mínimo 5 letras)" : "Motivo (opcional)"} />
      <div className="flex flex-wrap gap-2"><Button variant="peligro" onClick={() => onConfirmar(m)} disabled={!ok} loading={ocupado}>{boton}</Button><Button variant="fantasma" onClick={onCancelar}>No, volver</Button></div>
    </div>
  );
}

function EditarItem({ item, onGuardar, onCancelar, ocupado }: { item: ItemPlan; onGuardar: (c: { cantidad: number; desc_tipo: "porcentaje" | "valor" | null; desc_valor: number | null; diente: number | null; superficie: string | null }) => void; onCancelar: () => void; ocupado: boolean }) {
  const [cantidad, setCantidad] = useState(String(item.cantidad));
  const [tipo, setTipo] = useState<"" | "porcentaje" | "valor">(item.desc_tipo ?? "");
  const [valor, setValor] = useState(item.desc_valor === null ? "" : String(item.desc_valor).replace(".", ","));
  const [diente, setDiente] = useState(item.diente ? String(item.diente) : "");
  const [sup, setSup] = useState(item.superficie ?? "");
  const [error, setError] = useState<string | null>(null);
  function guardar() {
    const n = Number(cantidad);
    if (!Number.isInteger(n) || n < 1 || n > 999) return setError("La cantidad va de 1 a 999.");
    let v: number | null = null;
    if (tipo === "porcentaje") { const c = parsearPorcentajeCentesimas(valor); if (c === null) return setError("El porcentaje va de 0 a 100."); v = c / 100; }
    if (tipo === "valor") { v = parsearPesos(valor); if (v === null) return setError("El descuento debe ser en pesos, sin decimales."); }
    onGuardar({ cantidad: n, desc_tipo: tipo || null, desc_valor: tipo ? v : null, diente: diente ? Number(diente) : null, superficie: diente && sup ? sup : null });
  }
  return (
    <div className="mt-2 grid gap-3 rounded-lg border border-marino-300 bg-marino-50 p-3 sm:grid-cols-2 lg:grid-cols-4">
      <div><Label htmlFor={`ei-c-${item.id}`}>Cantidad</Label><Input id={`ei-c-${item.id}`} inputMode="numeric" className="datos" value={cantidad} onChange={(e) => setCantidad(e.target.value.replace(/\D/g, ""))} /></div>
      <div><Label htmlFor={`ei-d-${item.id}`}>Diente</Label>
        <Select id={`ei-d-${item.id}`} value={diente} onChange={(e) => setDiente(e.target.value)}><option value="">Sin diente</option>{DIENTES.map((g) => <optgroup key={g.grupo} label={g.grupo}>{g.valores.map((d) => <option key={d} value={d}>{d}</option>)}</optgroup>)}</Select></div>
      <div><Label htmlFor={`ei-s-${item.id}`}>Superficie</Label>
        <Select id={`ei-s-${item.id}`} value={sup} disabled={!diente} onChange={(e) => setSup(e.target.value)}><option value="">Diente completo</option>{Object.entries(LETRAS_SUPERFICIE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
      <div><Label htmlFor={`ei-t-${item.id}`}>Descuento</Label>
        <div className="flex gap-2"><Select id={`ei-t-${item.id}`} className="w-44 shrink-0" value={tipo} onChange={(e) => { setTipo(e.target.value as typeof tipo); setValor(""); }}><option value="">Ninguno</option><option value="porcentaje">Porcentaje (%)</option><option value="valor">Valor ($)</option></Select>
          {tipo ? <Input aria-label="Valor del descuento" inputMode="decimal" className="datos min-w-0" value={valor} onChange={(e) => setValor(e.target.value)} /> : null}</div></div>
      {error ? <p role="alert" className="text-base font-semibold text-peligro sm:col-span-2 lg:col-span-4">{error}</p> : null}
      <div className="flex gap-2 sm:col-span-2 lg:col-span-4"><Button onClick={guardar} loading={ocupado}>Guardar cambios</Button><Button variant="fantasma" onClick={onCancelar}>Cancelar</Button></div>
    </div>
  );
}

export function DetallePlan({ patientId, plan, datos, onDatos, onVolver, onSeleccionar }: { patientId: string; plan: PlanCompleto; datos: DatosPresupuestos; onDatos: (d: DatosPresupuestos) => void; onVolver: () => void; onSeleccionar: (id: string) => void }) {
  const { acceso } = datos;
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aceptando, setAceptando] = useState(false);
  const [pidiendo, setPidiendo] = useState<null | "anular" | "rechazar" | { item: string }>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [agregando, setAgregando] = useState(false);
  const [nuevas, setNuevas] = useState<Linea[]>([]);
  const [editaPlan, setEditaPlan] = useState(false);
  const [notas, setNotas] = useState(plan.notas ?? "");
  const [vigencia, setVigencia] = useState(plan.vigencia_hasta);
  const [profesional, setProfesional] = useState(plan.professional_id ?? "");

  const convenio = datos.convenios.find((c) => c.id === plan.agreement_id) ?? null;
  const activos = plan.items.filter((i) => i.estado !== "anulado");
  const hayRealizados = plan.items.some((i) => i.estado === "realizado");
  const borrador = plan.estado === "borrador";
  const conAdicionales = plan.estado === "aceptado" || plan.estado === "en_curso";
  const usadosOdonto = useMemo(() => new Set(plan.items.filter((i) => i.estado !== "anulado" && i.origen_odontograma_id).map((i) => i.origen_odontograma_id as string)), [plan.items]);
  const wa = useMemo(() => {
    const m = mensajeWhatsappPlan({ clinica: datos.clinica, paciente: datos.paciente.nombre, plan, items: plan.items });
    return urlWhatsapp(datos.paciente.telefono, m) ?? `https://wa.me/?text=${encodeURIComponent(m)}`;
  }, [datos.clinica, datos.paciente, plan]);

  async function ejecutar(fn: () => Promise<Salida>, despues?: () => void) {
    setOcupado(true); setError(null);
    const r = await fn();
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    onDatos(r.datos); setPidiendo(null); setEditando(null); despues?.();
  }
  const estado = (e: "presentado" | "borrador" | "rechazado", motivo?: string) => ejecutar(() => conRespuesta(cambiarEstadoPresupuesto(patientId, plan.id, e, motivo)));

  const puede = (a: Parameters<typeof transicionPosible>[1]) => transicionPosible(plan.estado, a);
  const totalesNuevas = totalesDeLineas(nuevas, convenio, datos.preciosConvenio);
  const adicionalesTotal = plan.items.filter((i) => i.adicional && i.estado !== "anulado").reduce((s, i) => s + i.total, 0);

  return (
    <article aria-labelledby="dp-t" className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="fantasma" onClick={onVolver}>← Todos los presupuestos</Button>
      </div>
      <header className="grid gap-2 rounded-lg border border-linea bg-superficie p-4 lg:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="dp-t" className="text-2xl font-bold text-marino-900">{tituloPlan(plan)}</h2>
          <Badge tone={ESTADO_PLAN_TONO[plan.estado]}>{ESTADO_PLAN_LABEL[plan.estado]}</Badge>
        </div>
        <p className="datos text-base text-tinta-suave">
          Creado {fechaHora(plan.created_at)} · Vigente hasta {fechaLargaIso(plan.vigencia_hasta)}
          {plan.profesional_nombre ? ` · ${plan.profesional_nombre}` : ""}{plan.convenio_nombre ? ` · Convenio ${plan.convenio_nombre} (${plan.convenio_descuento_pct ?? 0} %)` : ""}
        </p>
        {plan.estado_motivo ? <p className="text-base text-tinta"><strong>Motivo:</strong> {plan.estado_motivo}</p> : null}
        {plan.aceptacion ? (
          <p className="text-base text-exito">
            <Check aria-hidden="true" className="mr-1 inline size-5" />Aceptado el {fechaHora(plan.aceptacion.aceptado_en)}
            {plan.aceptacion.con_firma ? ` con la firma de ${plan.aceptacion.firmante_nombre}${plan.aceptacion.firmante_tipo === "representante" ? ` (${plan.aceptacion.firmante_parentesco})` : ""}.` : " sin firma."}
          </p>
        ) : null}
        {plan.notas && !editaPlan ? <p className="whitespace-pre-line text-base text-tinta"><strong>Notas:</strong> {plan.notas}</p> : null}
      </header>

      {error ? <Alert tone="peligro">{error}</Alert> : null}

      {borrador && acceso.puedeCrear ? (
        <div>
          {editaPlan ? (
            <div className="grid gap-3 rounded-lg border border-linea bg-superficie p-4 md:grid-cols-2">
              <div><Label htmlFor="dp-vig">Vigente hasta</Label><Input id="dp-vig" type="date" value={vigencia} onChange={(e) => setVigencia(e.target.value)} /></div>
              <div><Label htmlFor="dp-prof">Profesional</Label><Select id="dp-prof" value={profesional} onChange={(e) => setProfesional(e.target.value)}><option value="">Sin profesional</option>{datos.profesionales.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</Select></div>
              <div className="md:col-span-2"><Label htmlFor="dp-notas">Notas para el paciente</Label><textarea id="dp-notas" rows={3} maxLength={2000} value={notas} onChange={(e) => setNotas(e.target.value)} className="min-h-24 w-full rounded-lg border border-linea-fuerte bg-superficie px-3.5 py-2 text-base" /></div>
              <div className="flex gap-2 md:col-span-2"><Button onClick={() => void ejecutar(() => conRespuesta(actualizarPresupuesto(patientId, plan.id, { notas, vigencia_hasta: vigencia, professional_id: profesional || null })), () => setEditaPlan(false))} loading={ocupado}>Guardar</Button><Button variant="fantasma" onClick={() => setEditaPlan(false)}>Cancelar</Button></div>
            </div>
          ) : <Button variant="secundario" onClick={() => setEditaPlan(true)}>Cambiar vigencia, profesional o notas</Button>}
        </div>
      ) : null}

      <section aria-labelledby="dp-items" className="grid gap-3">
        <h3 id="dp-items" className="text-xl font-bold text-marino-900">Servicios</h3>
        <ul className="grid gap-2">
          {plan.items.map((i) => (
            <li key={i.id} className={`rounded-lg border bg-superficie p-3 ${i.estado === "anulado" ? "border-linea opacity-70" : "border-linea"}`}>
              <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
                <div className="min-w-56 flex-1">
                  <p className={`text-base font-semibold text-tinta ${i.estado === "anulado" ? "line-through" : ""}`}>{i.descripcion}</p>
                  <p className="datos text-sm text-tinta-suave">{[ubicacionItem(i), i.cups_codigo ? `CUPS ${i.cups_codigo}` : null, `${i.cantidad} × ${formatoCop(i.precio_unitario)}`, i.descuento_monto > 0 ? `descuento ${formatoCop(i.descuento_monto)}${i.desc_tipo === "porcentaje" ? ` (${i.desc_valor} %)` : ""}` : null].filter(Boolean).join(" · ")}</p>
                  {i.estado_motivo ? <p className="text-sm text-tinta-suave">Motivo: {i.estado_motivo}</p> : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {i.adicional ? <Badge tone="info">Adicional</Badge> : null}
                  {i.estado !== "pendiente" || !borrador ? <Badge tone={i.estado === "realizado" ? "exito" : i.estado === "anulado" ? "peligro" : "neutro"}>{ESTADO_ITEM_LABEL[i.estado]}</Badge> : null}
                  <span className="datos w-28 text-right text-lg font-bold text-marino-900">{formatoCop(i.total)}</span>
                </div>
              </div>
              {i.estado === "pendiente" ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {borrador && acceso.puedeCrear ? <><Button variant="secundario" onClick={() => setEditando(editando === i.id ? null : i.id)}>Editar</Button><Button variant="fantasma" onClick={() => void ejecutar(() => conRespuesta(anularItem(patientId, i.id, "")))} disabled={ocupado}>Quitar</Button></> : null}
                  {conAdicionales && acceso.puedeEjecutar ? <Button variant="secundario" onClick={() => void ejecutar(() => conRespuesta(marcarRealizado(patientId, i.id)))} loading={ocupado}><Check aria-hidden="true" className="size-5" />Marcar realizado</Button> : null}
                  {conAdicionales && acceso.puedeCrear ? <Button variant="fantasma" onClick={() => setPidiendo({ item: i.id })}>Anular ítem</Button> : null}
                </div>
              ) : null}
              {editando === i.id ? <EditarItem item={i} ocupado={ocupado} onCancelar={() => setEditando(null)} onGuardar={(c) => void ejecutar(() => conRespuesta(actualizarItem(patientId, i.id, c)))} /> : null}
              {pidiendo && typeof pidiendo === "object" && pidiendo.item === i.id ? <div className="mt-2"><PedirMotivo titulo="¿Por qué se anula este ítem?" boton="Anular ítem" ocupado={ocupado} onCancelar={() => setPidiendo(null)} onConfirmar={(m) => void ejecutar(() => conRespuesta(anularItem(patientId, i.id, m)))} /></div> : null}
            </li>
          ))}
        </ul>

        <div className="ml-auto grid w-full max-w-md gap-1 rounded-lg border border-linea bg-superficie-2 p-4" aria-label="Totales">
          <p className="datos flex justify-between text-base"><span>Subtotal</span><span>{formatoCop(plan.subtotal)}</span></p>
          {plan.descuento_total > 0 ? <p className="datos flex justify-between text-base"><span>Descuentos</span><span>− {formatoCop(plan.descuento_total)}</span></p> : null}
          {plan.ahorro_convenio > 0 ? <p className="datos flex justify-between text-sm text-tinta-suave"><span>Ya incluye el ahorro del convenio</span><span>{formatoCop(plan.ahorro_convenio)}</span></p> : null}
          <p className="datos mt-1 flex items-baseline justify-between border-t border-linea-fuerte pt-2 text-marino-900"><span className="text-lg font-bold">Total</span><span className="text-3xl font-bold">{formatoCop(plan.total)}</span></p>
          {plan.total_aceptado !== null && plan.total_aceptado !== plan.total ? <p className="datos text-sm text-tinta-suave">Total aceptado: {formatoCop(plan.total_aceptado)} · adicionales sin firma: {formatoCop(adicionalesTotal)}</p> : null}
        </div>
      </section>

      {(borrador || conAdicionales) && acceso.puedeCrear ? (
        <section aria-labelledby="dp-add" className="grid gap-3">
          {!agregando ? <Button variant="secundario" className="w-fit" onClick={() => setAgregando(true)}>{borrador ? "Agregar servicios" : "Agregar ítems adicionales"}</Button> : (
            <div className="grid gap-3 rounded-lg border border-linea bg-superficie p-4">
              <h3 id="dp-add" className="text-lg font-bold text-marino-900">{borrador ? "Agregar servicios" : "Ítems adicionales"}</h3>
              {conAdicionales ? <Alert tone="info">El presupuesto ya está aceptado: lo aceptado no cambia. Estos servicios se suman como adicionales.</Alert> : null}
              <SelectorLineas servicios={datos.servicios} convenio={convenio} precios={datos.preciosConvenio} lineas={nuevas} onChange={setNuevas} tratamientos={datos.tratamientosOdonto} puedeTraerOdonto={datos.puedeTraerOdonto} usadosOdonto={usadosOdonto} />
              <div className="flex flex-wrap items-center gap-3">
                <Button disabled={!nuevas.length || totalesNuevas.error} loading={ocupado} loadingText="Guardando…" onClick={() => void ejecutar(() => conRespuesta(agregarItems(patientId, plan.id, nuevas.map(lineaAEntrada))), () => { setNuevas([]); setAgregando(false); })}>Agregar {nuevas.length ? `(${formatoCop(totalesNuevas.total)})` : ""}</Button>
                <Button variant="fantasma" onClick={() => { setAgregando(false); setNuevas([]); }}>Cancelar</Button>
              </div>
            </div>
          )}
        </section>
      ) : null}

      {aceptando ? <AceptarPlan patientId={patientId} plan={plan} paciente={datos.paciente} onDatos={onDatos} onCerrar={() => setAceptando(false)} /> : null}

      <section aria-label="Acciones del presupuesto" className="grid gap-3">
        <div className="flex flex-wrap gap-3">
          {acceso.puedeCrear && !aceptando && activos.length && (plan.estado === "borrador" || plan.estado === "presentado") ? <Button onClick={() => setAceptando(true)}><Check aria-hidden="true" className="size-5" />Aceptar con el paciente</Button> : null}
          {acceso.puedeCrear && activos.length && puede("presentado") ? <Button variant="secundario" onClick={() => void estado("presentado")} loading={ocupado}>{plan.estado === "rechazado" ? "Presentar de nuevo" : "Marcar como presentado"}</Button> : null}
          {acceso.puedeCrear && plan.estado === "presentado" ? <Button variant="secundario" onClick={() => setPidiendo("rechazar")}>El paciente lo rechazó</Button> : null}
          {acceso.puedeCrear && puede("borrador") ? <Button variant="secundario" onClick={() => void estado("borrador")} loading={ocupado}>Volver a borrador para editar</Button> : null}
          {acceso.puedeCrear && ["presentado", "rechazado", "vencido", "aceptado"].includes(plan.estado) && !hayRealizados && plan.estado !== "vencido" ? <Button variant="secundario" onClick={() => void ejecutar(async () => { const r = await conRespuesta(crearVersion(patientId, plan.id)); if (r.ok && r.planId) onSeleccionar(r.planId); return r; })} loading={ocupado}>Crear una versión nueva</Button> : null}
          {acceso.puedeCrear && plan.estado === "vencido" ? <Button variant="secundario" onClick={() => void ejecutar(async () => { const r = await conRespuesta(crearVersion(patientId, plan.id)); if (r.ok && r.planId) onSeleccionar(r.planId); return r; })} loading={ocupado}>Crear una versión nueva</Button> : null}
          {acceso.puedeCrear && puede("anulado") ? <Button variant="peligro" onClick={() => setPidiendo("anular")}>Anular presupuesto</Button> : null}
        </div>
        {pidiendo === "anular" ? <PedirMotivo titulo="¿Por qué se anula el presupuesto? (queda registrado)" boton="Anular presupuesto" ocupado={ocupado} onCancelar={() => setPidiendo(null)} onConfirmar={(m) => void ejecutar(() => conRespuesta(cambiarEstadoPresupuesto(patientId, plan.id, "anulado", m)))} /> : null}
        {pidiendo === "rechazar" ? <PedirMotivo titulo="¿Por qué lo rechazó? (opcional)" boton="Marcar como rechazado" obligatorio={false} ocupado={ocupado} onCancelar={() => setPidiendo(null)} onConfirmar={(m) => void estado("rechazado", m)} /> : null}
      </section>

      <section aria-label="Imprimir y compartir" className="grid gap-2 rounded-lg border border-linea bg-superficie p-4">
        <h3 className="text-lg font-bold text-marino-900">Imprimir y compartir</h3>
        <div className="flex flex-wrap gap-3">
          <LinkButton href={`/pacientes/${patientId}/presupuestos/${plan.id}/imprimir`} target="_blank" variant="secundario"><Printer aria-hidden="true" className="size-5" />Versión para imprimir</LinkButton>
          {plan.aceptacion?.pdf_path ? <LinkButton href={`/pacientes/${patientId}/presupuestos/${plan.id}/pdf`} target="_blank" variant="secundario"><FileText aria-hidden="true" className="size-5" />PDF firmado</LinkButton> : null}
          <LinkButton href={wa} target="_blank" rel="noopener noreferrer" variant="secundario" aria-label="Compartir por WhatsApp un resumen del presupuesto"><MessageCircle aria-hidden="true" className="size-5" />Compartir por WhatsApp</LinkButton>
        </div>
        <p className="text-sm text-tinta-suave">WhatsApp envía solo un resumen: servicios, total y vigencia. No incluye dientes, notas ni datos clínicos.</p>
      </section>
    </article>
  );
}
