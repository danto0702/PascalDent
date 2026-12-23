"use client";

import { useState } from "react";
import { guardarEncabezado, guardarLinea, guardarPacienteRips, quitarLinea } from "@/app/(app)/rips/actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { Opcion } from "@/lib/rips/datos";
import { ESTADO_RIPS, textoPlazo, type DocumentoFila } from "@/lib/rips/documentos";
import type { LineaRips, PacienteRips } from "@/lib/rips/documento";
import { fechaCorta, fechaHora, pesos } from "@/lib/rips/formato";
import type { Hallazgo } from "@/lib/rips/validar";
import { AccionesRips } from "./acciones-rips";
import { CamposFactura, type ValoresFactura } from "./campos-factura";
import { LoQueFaltaDocumento } from "./lo-que-falta-documento";
import { useAccion } from "./usar-accion";

export interface OpcionesLinea {
  coberturas: Opcion[]; modalidadesPago: Opcion[]; tiposUsuario: Opcion[]; conceptos: Opcion[]; modalidad: Opcion[]; grupo: Opcion[]; servicio: Opcion[];
  finalidadConsulta: Opcion[]; finalidadProcedimiento: Opcion[]; causa: Opcion[]; via: Opcion[]; tipoDx: Opcion[];
}

const CAJA = "grid scroll-mt-24 gap-4 rounded-lg border border-linea bg-superficie p-4 sm:p-5";
const PROF = ["CC", "CE", "CD", "PA", "SC", "PE", "DE", "PT"];

function Lista({ id, etiqueta, valor, opciones, onCambio }: { id: string; etiqueta: string; valor: string; opciones: Opcion[]; onCambio: (v: string) => void }) {
  return (
    <div>
      <Label htmlFor={id}>{etiqueta}</Label>
      <Select id={id} value={valor} onChange={(e) => onCambio(e.target.value)}>
        <option value="">Sin elegir</option>
        {valor && !opciones.some((o) => o.codigo === valor) ? <option value={valor}>{valor} (no disponible)</option> : null}
        {opciones.map((o) => <option key={o.codigo} value={o.codigo}>{o.nombre}</option>)}
      </Select>
    </div>
  );
}

type CampoLinea = "vr_servicio" | "dx_principal" | "dx_rel1" | "dx_rel2" | "dx_rel3" | "tipo_dx" | "finalidad" | "causa" | "via" | "modalidad" | "grupo" | "servicio"
  | "concepto_recaudo" | "valor_moderador" | "num_fev_moderador" | "autorizacion" | "prof_tipo_doc" | "prof_num_doc";

function Linea({ l, listas, diagnosticos, hallazgos, editable, abierta, onAbrir }: {
  l: LineaRips; listas: OpcionesLinea; diagnosticos: Record<string, string>; hallazgos: Hallazgo[]; editable: boolean; abierta: boolean; onAbrir: (si: boolean) => void;
}) {
  const inicial = () => Object.fromEntries((["vr_servicio", "dx_principal", "dx_rel1", "dx_rel2", "dx_rel3", "tipo_dx", "finalidad", "causa", "via", "modalidad", "grupo", "servicio",
    "concepto_recaudo", "valor_moderador", "num_fev_moderador", "autorizacion", "prof_tipo_doc", "prof_num_doc"] as CampoLinea[]).map((c) => [c, String(l[c] ?? "")])) as Record<CampoLinea, string>;
  const [v, setV] = useState(inicial);
  const [confirmar, setConfirmar] = useState(false);
  const { ocupado, error, ejecutar } = useAccion();
  const consulta = l.tipo === "consulta";
  const id = (c: string) => `${l.id}-${c}`;
  const rechazos = hallazgos.filter((h) => h.nivel === "rechazo").length;
  const poner = (c: CampoLinea) => (x: string) => setV((p) => ({ ...p, [c]: x }));
  const texto = (c: CampoLinea, etiqueta: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div>
      <Label htmlFor={id(c)}>{etiqueta}</Label>
      <Input id={id(c)} value={v[c]} onChange={(e) => poner(c)(e.target.value)} autoComplete="off" className="datos" {...props} />
      {c.startsWith("dx_") && diagnosticos[v[c].toUpperCase()] ? <p className="mt-1 text-sm text-tinta-suave">{diagnosticos[v[c].toUpperCase()]}</p> : null}
    </div>
  );
  const lista = (c: CampoLinea, etiqueta: string, opciones: Opcion[]) => <Lista id={id(c)} etiqueta={etiqueta} valor={v[c]} opciones={opciones} onCambio={poner(c)} />;
  return (
    <li id={`linea-${l.id}`} className="scroll-mt-24 py-3">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <p className="text-lg font-semibold text-tinta">{l.descripcion}{l.diente ? ` · diente ${l.diente}` : ""}</p>
          <p className="text-base text-tinta-suave">{consulta ? "Consulta" : "Procedimiento"} · CUPS {l.cups ?? "sin código"} · {fechaHora(l.fecha)}</p>
          <p className="text-base text-tinta-suave">Diagnóstico {l.dx_principal ?? "sin código"}{l.dx_principal && diagnosticos[l.dx_principal] ? ` · ${diagnosticos[l.dx_principal]}` : ""}</p>
          {rechazos ? <p className="mt-1"><Badge tone="peligro">{rechazos === 1 ? "1 cosa por corregir" : `${rechazos} cosas por corregir`}</Badge></p> : null}
        </div>
        <p className="datos text-lg font-bold text-marino-900">{pesos(l.vr_servicio)}</p>
        {editable ? <Button variant="secundario" aria-expanded={abierta} onClick={() => onAbrir(!abierta)}>{abierta ? "Cerrar" : "Editar"}</Button> : null}
      </div>
      {abierta && editable ? (
        <form
          className="mt-3 grid gap-4 rounded-lg border border-linea bg-superficie-2 p-3 sm:grid-cols-2 lg:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            const antes = inicial();
            const cambios = Object.fromEntries(Object.entries(v).filter(([c, x]) => x !== antes[c as CampoLinea]));
            if (!Object.keys(cambios).length) { onAbrir(false); return; }
            void ejecutar(() => guardarLinea(l.id, cambios)).then((ok) => { if (ok) onAbrir(false); });
          }}
        >
          {texto("vr_servicio", "Valor (pesos)", { inputMode: "numeric" })}
          {texto("dx_principal", "Diagnóstico principal (CIE-10)", { maxLength: 6 })}
          {texto("dx_rel1", consulta ? "Diagnóstico relacionado 1" : "Diagnóstico relacionado", { maxLength: 6 })}
          {consulta ? texto("dx_rel2", "Diagnóstico relacionado 2", { maxLength: 6 }) : null}
          {consulta ? texto("dx_rel3", "Diagnóstico relacionado 3", { maxLength: 6 }) : null}
          {consulta ? lista("tipo_dx", "Tipo de diagnóstico", listas.tipoDx) : null}
          {lista("finalidad", "Finalidad", consulta ? listas.finalidadConsulta : listas.finalidadProcedimiento)}
          {consulta ? lista("causa", "Causa que motiva la atención", listas.causa) : lista("via", "Vía de ingreso", listas.via)}
          {lista("modalidad", "Modalidad de atención", listas.modalidad)}
          {lista("grupo", "Grupo de servicios", listas.grupo)}
          {lista("servicio", "Servicio habilitado", listas.servicio)}
          {lista("concepto_recaudo", "Concepto de recaudo", listas.conceptos)}
          {texto("valor_moderador", "Valor que pagó de copago o cuota", { inputMode: "numeric" })}
          {texto("num_fev_moderador", "Factura de ese pago", { maxLength: 30 })}
          {texto("autorizacion", "Número de autorización", { maxLength: 30 })}
          <Lista id={id("prof_tipo_doc")} etiqueta="Documento del profesional" valor={v.prof_tipo_doc} opciones={PROF.map((c) => ({ codigo: c, nombre: c }))} onCambio={poner("prof_tipo_doc")} />
          {texto("prof_num_doc", `Número${l.profesional_nombre ? ` (${l.profesional_nombre})` : ""}`, { maxLength: 20 })}
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-3">
            <Button type="submit" loading={ocupado} loadingText="Guardando…">Guardar atención</Button>
            {confirmar ? (
              <>
                <span className="text-base font-semibold text-tinta">¿Quitarla de este RIPS?</span>
                <Button variant="peligro" loading={ocupado} onClick={() => void ejecutar(() => quitarLinea(l.id))}>Sí, quitar</Button>
                <Button variant="fantasma" onClick={() => setConfirmar(false)}>No</Button>
              </>
            ) : <Button variant="fantasma" onClick={() => setConfirmar(true)}>Quitar del RIPS</Button>}
          </div>
          {error ? <Alert tone="peligro" className="sm:col-span-2 lg:col-span-3">{error}</Alert> : null}
        </form>
      ) : null}
    </li>
  );
}

function Paciente({ doc, p, editable, tipos, children }: { doc: string; p: PacienteRips; editable: boolean; tipos: Opcion[]; children: React.ReactNode }) {
  const [tipo, setTipo] = useState(p.tipo_usuario ?? "");
  const [incapacidad, setIncapacidad] = useState(p.incapacidad);
  const [siras, setSiras] = useState(p.registro_siras ?? "");
  const { ocupado, error, ejecutar } = useAccion();
  const cambiado = tipo !== (p.tipo_usuario ?? "") || incapacidad !== p.incapacidad || siras !== (p.registro_siras ?? "");
  return (
    <section id={`paciente-${p.id}`} aria-labelledby={`t-${p.id}`} className={CAJA}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id={`t-${p.id}`} className="text-xl font-bold text-marino-900">{p.nombre}</h2>
          <p className="datos text-base text-tinta-suave">{p.tipo_documento} {p.numero_documento}</p>
        </div>
        <a href={`/pacientes/${p.id}?pestana=datos`} className="inline-flex min-h-11 items-center font-semibold text-marino-800 underline underline-offset-2">Abrir ficha</a>
      </header>
      {editable ? (
        <details className="rounded-lg border border-linea">
          <summary className="flex min-h-11 cursor-pointer items-center px-3 text-base font-semibold text-marino-900">Datos del paciente en esta factura{incapacidad ? " · con incapacidad" : ""}</summary>
          <form className="grid gap-4 border-t border-linea p-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void ejecutar(() => guardarPacienteRips(doc, p.id, { incapacidad, tipo_usuario: tipo, registro_siras: siras })); }}>
            <Lista id={`tu-${p.id}`} etiqueta="Tipo de usuario" valor={tipo} opciones={tipos} onCambio={setTipo} />
            <div>
              <Label htmlFor={`siras-${p.id}`}>Registro SIRAS (solo accidentes de tránsito)</Label>
              <Input id={`siras-${p.id}`} value={siras} maxLength={60} onChange={(e) => setSiras(e.target.value)} />
            </div>
            <label className="flex min-h-11 items-center gap-3 text-base">
              <input type="checkbox" className="size-6 accent-marino-900" checked={incapacidad} onChange={(e) => setIncapacidad(e.target.checked)} />
              Se le dio incapacidad
            </label>
            <div className="sm:col-span-2"><Button type="submit" variant="secundario" disabled={!cambiado} loading={ocupado} loadingText="Guardando…">Guardar datos del paciente</Button></div>
            {error ? <Alert tone="peligro" className="sm:col-span-2">{error}</Alert> : null}
          </form>
        </details>
      ) : null}
      <ul className="divide-y divide-linea">{children}</ul>
    </section>
  );
}

function Factura({ fila, listas, sedes, editable }: { fila: DocumentoFila; listas: OpcionesLinea; sedes: Array<{ id: string; name: string }>; editable: boolean }) {
  const [abierta, setAbierta] = useState(false);
  const [v, setV] = useState<ValoresFactura>({
    num_factura: fila.num_factura, fecha_factura: fila.fecha_factura, total_factura: String(fila.total_factura), total_moderador: String(fila.total_moderador),
    periodo_desde: fila.periodo_desde, periodo_hasta: fila.periodo_hasta, cobertura_plan: fila.cobertura_plan ?? "", modalidad_pago: fila.modalidad_pago ?? "", branch_id: fila.branch_id,
  });
  const { ocupado, error, ejecutar } = useAccion();
  const nombre = (l: Opcion[], c: string | null) => l.find((o) => o.codigo === c)?.nombre ?? "Sin elegir";
  return (
    <section id="factura" aria-labelledby="t-factura" className={CAJA}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="t-factura" className="text-xl font-bold text-marino-900">Factura</h2>
        {editable ? <Button variant="secundario" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>{abierta ? "Cerrar" : "Editar factura"}</Button> : null}
      </div>
      {abierta && editable ? (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void ejecutar(() => guardarEncabezado(fila.id, v)).then((ok) => { if (ok) setAbierta(false); }); }}>
          <CamposFactura v={v} poner={(c, x) => setV((p) => ({ ...p, [c]: x }))} sedes={sedes} coberturas={listas.coberturas} modalidades={listas.modalidadesPago} />
          <div><Button type="submit" loading={ocupado} loadingText="Guardando…">Guardar factura</Button></div>
          {error ? <Alert tone="peligro">{error}</Alert> : null}
        </form>
      ) : (
        <dl className="grid gap-x-4 gap-y-2 text-base sm:grid-cols-3">
          {[
            ["Fecha", fechaCorta(fila.fecha_factura)], ["Total", pesos(fila.total_factura)], ["Copagos y cuotas", pesos(fila.total_moderador)],
            ["Periodo", `${fechaCorta(fila.periodo_desde)} a ${fechaCorta(fila.periodo_hasta)}`], ["Cobertura", nombre(listas.coberturas, fila.cobertura_plan)],
            ["Modalidad de pago", nombre(listas.modalidadesPago, fila.modalidad_pago)],
          ].map(([t, x]) => <div key={t}><dt className="text-tinta-suave">{t}</dt><dd className="datos font-semibold text-tinta">{x}</dd></div>)}
        </dl>
      )}
    </section>
  );
}

export function DetalleRips({ fila, grupos, hallazgos, listas, diagnosticos, sedes }: {
  fila: DocumentoFila; grupos: Array<{ paciente: PacienteRips; lineas: LineaRips[] }>; hallazgos: Hallazgo[]; listas: OpcionesLinea;
  diagnosticos: Record<string, string>; sedes: Array<{ id: string; name: string }>;
}) {
  const [abierta, setAbierta] = useState<string | null>(null);
  const editable = fila.estado === "borrador";
  const plazo = textoPlazo(fila);
  const suma = grupos.reduce((t, g) => t + g.lineas.reduce((s, l) => s + l.vr_servicio, 0), 0);
  return (
    <>
      <header className="grid gap-2">
        <h1 className="text-2xl font-bold text-marino-900">Factura {fila.num_factura}</h1>
        <p className="text-base text-tinta-suave">{fila.convenio_nombre ?? "Particular"} · RIPS n.º {fila.numero} · Atenciones: <span className="datos font-semibold">{pesos(suma)}</span></p>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={ESTADO_RIPS[fila.estado].tono}>{ESTADO_RIPS[fila.estado].etiqueta}</Badge>
          <Badge tone={plazo.tono}>{plazo.texto}</Badge>
          {fila.estado !== "anulado" && !fila.radicado_en ? <span className="text-base text-tinta-suave">Radicar a más tardar el {fechaCorta(fila.limite_radicacion)}</span> : null}
        </div>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <aside className="grid gap-5 lg:order-2 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto">
          <AccionesRips fila={fila} rechazos={hallazgos.filter((h) => h.nivel === "rechazo").length} />
          {editable ? <LoQueFaltaDocumento hallazgos={hallazgos} onLinea={setAbierta} /> : null}
        </aside>
        <div className="grid min-w-0 gap-5">
          <Factura fila={fila} listas={listas} sedes={sedes} editable={editable} />
          {grupos.map((g) => (
            <Paciente key={g.paciente.id} doc={fila.id} p={g.paciente} editable={editable} tipos={listas.tiposUsuario}>
              {g.lineas.map((l) => (
                <Linea key={l.id} l={l} listas={listas} diagnosticos={diagnosticos} hallazgos={hallazgos.filter((h) => h.lineaId === l.id)} editable={editable}
                  abierta={abierta === l.id} onAbrir={(si) => setAbierta(si ? l.id : null)} />
              ))}
            </Paciente>
          ))}
          {!grupos.length ? <Alert tone="aviso">Este RIPS se quedó sin atenciones. Anúlalo y crea uno nuevo.</Alert> : null}
        </div>
      </div>
    </>
  );
}
