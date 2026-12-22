"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { guardarConvenio, guardarPrecioConvenio, quitarPrecioConvenio } from "@/app/(app)/configuracion/convenios/actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { vigenciaConvenio } from "@/lib/presupuestos/convenios";
import { formatoCop } from "@/lib/presupuestos/dinero";
import { filtrarServicios } from "@/lib/presupuestos/servicios";
import { fechaLargaIso } from "@/lib/presupuestos/resumen";
import type { Convenio, PrecioConvenio, Servicio } from "@/lib/presupuestos/tipos";
import { conRespuesta } from "@/lib/respuesta";
import { CampoRef } from "@/components/rips/campo-ref";
import { Select } from "@/components/ui/select";
import { TIPOS_PAGADOR, type DatosRipsConvenio, type ListaRef } from "@/lib/rips/datos";

interface Formulario { id: string | null; nombre: string; entidad: string; nit: string; descuento: string; desde: string; hasta: string; activo: boolean; pagador: string; cobertura: string; modalidad: string }
const VACIO: Formulario = { id: null, nombre: "", entidad: "", nit: "", descuento: "", desde: "", hasta: "", activo: true, pagador: "", cobertura: "", modalidad: "" };

const ETIQUETA = { vigente: ["exito", "Vigente"], inactivo: ["neutro", "Inactivo"], por_empezar: ["info", "Aún no empieza"], vencido: ["aviso", "Vencido"] } as const;

function hoyIso(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
}

function PreciosDelConvenio({ convenio, servicios, precios, onCambio, onError }: { convenio: Convenio; servicios: Servicio[]; precios: PrecioConvenio[]; onCambio: (c: Convenio[], p: PrecioConvenio[]) => void; onError: (m: string | null) => void }) {
  const [q, setQ] = useState("");
  const [valores, setValores] = useState<Record<string, string>>({});
  const [ocupado, setOcupado] = useState<string | null>(null);
  const propios = precios.filter((p) => p.agreement_id === convenio.id);
  const porServicio = new Map(propios.map((p) => [p.service_id, p.precio]));
  const candidatos = useMemo(() => (q.trim() ? filtrarServicios(servicios.filter((s) => s.activo), q).slice(0, 8) : []), [q, servicios]);

  async function guardar(s: Servicio) {
    setOcupado(s.id); onError(null);
    const r = await conRespuesta(guardarPrecioConvenio(convenio.id, s.id, valores[s.id] ?? ""));
    setOcupado(null);
    if (!r.ok) return onError(r.error);
    onCambio(r.convenios, r.precios); setValores((v) => ({ ...v, [s.id]: "" })); setQ("");
  }
  async function quitar(s: Servicio) {
    setOcupado(s.id); onError(null);
    const r = await conRespuesta(quitarPrecioConvenio(convenio.id, s.id));
    setOcupado(null);
    if (!r.ok) return onError(r.error);
    onCambio(r.convenios, r.precios);
  }

  return (
    <div className="mt-3 grid gap-3 rounded-lg border border-linea bg-superficie-2 p-3">
      <h3 className="text-lg font-bold text-marino-900">Precios específicos de «{convenio.nombre}»</h3>
      <p className="text-base text-tinta-suave">Un precio específico <strong>prima</strong> sobre el descuento general ({convenio.descuento_pct} %): los servicios sin precio específico llevan el descuento.</p>
      {propios.length ? (
        <ul className="divide-y divide-linea rounded-lg border border-linea bg-superficie">
          {propios.map((p) => {
            const s = servicios.find((x) => x.id === p.service_id);
            return (
              <li key={p.service_id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <span className="min-w-48 flex-1 text-base font-semibold">{s?.nombre ?? "Servicio"}{s && !s.activo ? " (inactivo)" : ""}{s ? <span className="datos ml-2 text-sm font-normal text-tinta-suave">lista {formatoCop(s.precio_base)}</span> : null}</span>
                <span className="datos text-lg font-bold text-marino-900">{formatoCop(p.precio)}</span>
                {s ? <Button variant="fantasma" onClick={() => void quitar(s)} loading={ocupado === s.id} aria-label={`Quitar el precio específico de ${s.nombre}`}><Trash2 aria-hidden="true" className="size-5" />Quitar</Button> : null}
              </li>
            );
          })}
        </ul>
      ) : <p className="text-base text-tinta-suave">Este convenio aún no tiene precios específicos.</p>}
      <div>
        <Label htmlFor={`pc-q-${convenio.id}`}>Agregar o cambiar un precio específico</Label>
        <Input id={`pc-q-${convenio.id}`} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={servicios.length ? "Busca el servicio por nombre o código CUPS" : "Primero crea servicios en Servicios y precios"} disabled={!servicios.length} />
        {candidatos.length ? (
          <ul className="mt-2 divide-y divide-linea rounded-lg border border-linea bg-superficie">
            {candidatos.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <span className="min-w-48 flex-1 text-base">{s.nombre} <span className="datos text-sm text-tinta-suave">lista {formatoCop(s.precio_base)}{porServicio.has(s.id) ? ` · convenio ${formatoCop(porServicio.get(s.id) ?? 0)}` : ""}</span></span>
                <Input aria-label={`Precio en el convenio para ${s.nombre}`} inputMode="numeric" className="datos w-40" placeholder="Precio" value={valores[s.id] ?? ""} onChange={(e) => setValores((v) => ({ ...v, [s.id]: e.target.value }))} />
                <Button onClick={() => void guardar(s)} loading={ocupado === s.id} loadingText="Guardando…">Guardar precio</Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

export function ConveniosView({ inicial, preciosIniciales, servicios, rips = null }: { inicial: Convenio[]; preciosIniciales: PrecioConvenio[]; servicios: Servicio[]; /** Listas para los datos de RIPS; null si la feature está apagada. */ rips?: Record<string, ListaRef> | null }) {
  const [convenios, setConvenios] = useState(inicial);
  const [precios, setPrecios] = useState(preciosIniciales);
  const [form, setForm] = useState<Formulario | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const hoy = hoyIso();

  function editar(c: Convenio) {
    setForm({ id: c.id, nombre: c.nombre, entidad: c.entidad ?? "", nit: c.nit ?? "", descuento: c.descuento_pct ? String(c.descuento_pct).replace(".", ",") : "", desde: c.vigencia_desde ?? "", hasta: c.vigencia_hasta ?? "", activo: c.activo, pagador: c.tipo_pagador ?? "", cobertura: c.cobertura_plan ?? "", modalidad: c.modalidad_pago ?? "" });
    setError(null); setAviso(null);
  }
  async function guardar() {
    if (!form) return;
    setOcupado(true); setError(null);
    // Las listas sin cargar no viajan: así no se toca lo guardado.
    const extra: DatosRipsConvenio | undefined = rips ? {
      tipo_pagador: form.pagador,
      ...(rips.coberturaPlan?.cargada ? { cobertura_plan: form.cobertura } : {}),
      ...(rips.modalidadPago?.cargada ? { modalidad_pago: form.modalidad } : {}),
    } : undefined;
    const r = await conRespuesta(guardarConvenio(form.id, { nombre: form.nombre, entidad: form.entidad, nit: form.nit, descuento: form.descuento, vigencia_desde: form.desde, vigencia_hasta: form.hasta, activo: form.activo }, extra));
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    setConvenios(r.convenios); setPrecios(r.precios); setForm(null); setAviso(form.id ? "Convenio guardado." : "Convenio creado.");
  }

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold text-marino-900">Convenios</h1>
        <Button onClick={() => { setForm({ ...VACIO }); setError(null); setAviso(null); }}><Plus aria-hidden="true" className="size-5" />Nuevo convenio</Button>
      </div>
      <p className="max-w-3xl text-base text-tinta-suave">Un convenio es un acuerdo con una empresa o entidad: un descuento general y, si quieres, precios específicos por servicio. Se aplica al crear el presupuesto y queda copiado en él.</p>
      {error ? <Alert tone="peligro">{error}</Alert> : null}
      {aviso ? <Alert tone="exito">{aviso}</Alert> : null}

      {form ? (
        <section aria-labelledby="cv-form" className="grid gap-4 rounded-lg border border-linea bg-superficie p-4 lg:p-5">
          <h2 id="cv-form" className="text-xl font-bold text-marino-900">{form.id ? "Editar convenio" : "Nuevo convenio"}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <div><Label htmlFor="cv-nombre">Nombre del convenio *</Label><Input id="cv-nombre" value={form.nombre} maxLength={120} onChange={(e) => setForm({ ...form, nombre: e.target.value })} /></div>
            <div><Label htmlFor="cv-entidad">Empresa o entidad</Label><Input id="cv-entidad" value={form.entidad} maxLength={160} onChange={(e) => setForm({ ...form, entidad: e.target.value })} /></div>
            <div><Label htmlFor="cv-nit">NIT (opcional)</Label><Input id="cv-nit" value={form.nit} inputMode="numeric" onChange={(e) => setForm({ ...form, nit: e.target.value })} placeholder="900123456-7" className="datos" /></div>
            <div><Label htmlFor="cv-desc">Descuento general (%)</Label><Input id="cv-desc" value={form.descuento} inputMode="decimal" onChange={(e) => setForm({ ...form, descuento: e.target.value })} placeholder="0" className="datos" /><p className="mt-1 text-sm text-tinta-suave">De 0 a 100, hasta 2 decimales. Los precios específicos tienen prioridad.</p></div>
            <div><Label htmlFor="cv-desde">Vigente desde (opcional)</Label><Input id="cv-desde" type="date" value={form.desde} onChange={(e) => setForm({ ...form, desde: e.target.value })} /></div>
            <div><Label htmlFor="cv-hasta">Vigente hasta (opcional)</Label><Input id="cv-hasta" type="date" value={form.hasta} onChange={(e) => setForm({ ...form, hasta: e.target.value })} /></div>
            <label className="flex min-h-11 items-center gap-2 text-base"><input type="checkbox" className="size-5" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.target.checked })} />Convenio activo</label>
          </div>
          {rips ? (
            <fieldset className="grid gap-4 md:grid-cols-2">
              <legend className="mb-2 text-lg font-bold text-marino-900">Datos para RIPS (opcionales)</legend>
              <div>
                <Label htmlFor="cv-pagador">Tipo de pagador</Label>
                <Select id="cv-pagador" value={form.pagador} onChange={(e) => setForm({ ...form, pagador: e.target.value })}>
                  <option value="">Sin indicar</option>
                  {TIPOS_PAGADOR.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
                </Select>
              </div>
              <CampoRef id="cv-cobertura" etiqueta="Cobertura o plan de beneficios" lista={rips.coberturaPlan} valor={form.cobertura} onCambio={(v) => setForm({ ...form, cobertura: v })} />
              <CampoRef id="cv-modalidad" etiqueta="Modalidad de pago" lista={rips.modalidadPago} valor={form.modalidad} onCambio={(v) => setForm({ ...form, modalidad: v })} />
            </fieldset>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => void guardar()} loading={ocupado} loadingText="Guardando…">Guardar convenio</Button>
            <Button variant="fantasma" onClick={() => setForm(null)}>Cancelar</Button>
          </div>
        </section>
      ) : null}

      {!convenios.length && !form ? (
        <section className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-6">
          <h2 className="text-xl font-bold text-marino-900">Aún no hay convenios</h2>
          <p className="mt-2 max-w-2xl text-base text-tinta-suave">Crea un convenio cuando tengas un acuerdo con una empresa, una prepagada o una entidad. Después podrás asignarlo al paciente y aplicarlo al presupuesto. Si no manejas convenios, no necesitas hacer nada aquí.</p>
        </section>
      ) : null}

      {convenios.length ? (
        <ul className="grid gap-3">
          {convenios.map((c) => {
            const [tono, texto] = ETIQUETA[vigenciaConvenio(c, hoy)];
            const nPrecios = precios.filter((p) => p.agreement_id === c.id).length;
            return (
              <li key={c.id} className="rounded-lg border border-linea bg-superficie p-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-56 flex-1">
                    <p className="text-lg font-bold text-tinta">{c.nombre} <Badge tone={tono}>{texto}</Badge></p>
                    <p className="datos text-sm text-tinta-suave">
                      {[c.entidad, c.nit ? `NIT ${c.nit}` : null, c.vigencia_desde || c.vigencia_hasta ? `${c.vigencia_desde ? `desde ${fechaLargaIso(c.vigencia_desde)}` : ""}${c.vigencia_desde && c.vigencia_hasta ? " " : ""}${c.vigencia_hasta ? `hasta ${fechaLargaIso(c.vigencia_hasta)}` : ""}` : null].filter(Boolean).join(" · ") || "Sin entidad ni fechas"}
                    </p>
                  </div>
                  <p className="datos text-base"><strong className="text-xl text-marino-900">{c.descuento_pct} %</strong> de descuento · {nPrecios} {nPrecios === 1 ? "precio específico" : "precios específicos"}</p>
                  <div className="flex gap-2">
                    <Button variant="secundario" onClick={() => editar(c)} aria-label={`Editar ${c.nombre}`}><Pencil aria-hidden="true" className="size-5" />Editar</Button>
                    <Button variant="secundario" onClick={() => setAbierto(abierto === c.id ? null : c.id)} aria-expanded={abierto === c.id}>Precios</Button>
                  </div>
                </div>
                {abierto === c.id ? <PreciosDelConvenio convenio={c} servicios={servicios} precios={precios} onCambio={(cs, ps) => { setConvenios(cs); setPrecios(ps); }} onError={setError} /> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
