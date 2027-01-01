"use client";

import { CalendarClock, ClipboardList, MessageCircle, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { EntradaCita } from "@/app/(app)/agenda/actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { accionesPara, ESTADO_LABEL, ESTADO_TONO, sePuedeMover, type AccionRapida } from "@/lib/agenda/estados";
import { nombreFestivo } from "@/lib/agenda/festivos";
import { estaEnHorario, tramosDelDia } from "@/lib/agenda/grilla";
import { aInstante, diaSemanaISO, fechaEnZona, fechaLarga, hhmmAMinutos, horaCorta, horaLegible, minutosDelDia } from "@/lib/agenda/tiempo";
import type { Cita, ConfigAgenda, EstadoCita, Motivo, PacienteBusqueda, Profesional, ResultadoAgenda, Sillon, TramoHorario } from "@/lib/agenda/tipos";
import { mensajeRecordatorio, urlWhatsapp } from "@/lib/agenda/whatsapp";
import { BuscarPaciente, type AltaPaciente } from "./buscar-paciente";

export type ModoPanel =
  | { tipo: "nueva"; fecha: string; minutos: number | null; professionalId: string | null; chairId: string | null; paciente: PacienteBusqueda | null }
  | { tipo: "cita"; cita: Cita };

export type EntradaPanel = Omit<EntradaCita, "sobrecupo">;

interface Props {
  modo: ModoPanel;
  config: ConfigAgenda;
  clinicaNombre: string;
  profesionales: Profesional[];
  sillones: Sillon[];
  motivos: Motivo[];
  horarios: TramoHorario[];
  sedeId: string | null;
  reglasPaciente: Array<{ campo: string; visible: boolean; requerido: boolean }>;
  recordatorios: boolean;
  historia: { lee: boolean; escribe: boolean };
  bloqueaEscape: boolean;
  onCerrar: () => void;
  onGuardar: (entrada: EntradaPanel, existente: Cita | null) => Promise<ResultadoAgenda>;
  onEstado: (cita: Cita, estado: EstadoCita, motivo?: string) => Promise<ResultadoAgenda>;
}

interface Valores {
  paciente: PacienteBusqueda | null;
  motivoId: string;
  duracion: string;
  fecha: string;
  hora: string;
  professionalId: string;
  chairId: string;
  notas: string;
}

function valoresIniciales(modo: ModoPanel, config: ConfigAgenda, profesionales: Profesional[]): Valores {
  if (modo.tipo === "nueva") {
    return {
      paciente: modo.paciente,
      motivoId: "",
      duracion: String(config.duracion_cita_min),
      fecha: modo.fecha,
      hora: modo.minutos === null ? "" : horaCorta(modo.minutos),
      professionalId: modo.professionalId ?? profesionales[0]?.id ?? "",
      chairId: modo.chairId ?? "",
      notas: "",
    };
  }
  const c = modo.cita;
  return {
    paciente: { id: c.patient_id, nombre: c.paciente.nombre, documento: "", telefono: c.paciente.telefono },
    motivoId: c.visit_reason_id ?? "",
    duracion: String(Math.round((Date.parse(c.fin) - Date.parse(c.inicio)) / 60000)),
    fecha: fechaEnZona(c.inicio, config.timezone),
    hora: horaCorta(minutosDelDia(c.inicio, config.timezone)),
    professionalId: c.professional_id,
    chairId: c.chair_id ?? "",
    notas: c.notas ?? "",
  };
}

export function PanelCita(props: Props) {
  const { modo, onCerrar } = props;
  const titulo = useId();
  const caja = useRef<HTMLDivElement>(null);
  const encabezado = useRef<HTMLHeadingElement>(null);
  const [edicion, setEdicion] = useState(false);

  useEffect(() => {
    encabezado.current?.focus();
  }, [modo]);

  useEffect(() => {
    const alt = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !props.bloqueaEscape) onCerrar();
      if (e.key !== "Tab" || !caja.current) return;
      const f = [...caja.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])")].filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      const primero = f[0];
      const ultimo = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === primero || document.activeElement === encabezado.current)) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
    };
    window.addEventListener("keydown", alt);
    return () => window.removeEventListener("keydown", alt);
  }, [onCerrar, props.bloqueaEscape]);

  const esNueva = modo.tipo === "nueva";
  const cita = modo.tipo === "cita" ? modo.cita : null;
  const mostrarForm = esNueva || edicion;
  const titulotexto = esNueva ? "Nueva cita" : edicion ? "Reprogramar cita" : "Cita";

  return (
    <div className="fixed inset-0 z-[60]" role="presentation">
      <div className="absolute inset-0 bg-marino-950/40" onClick={() => { if (!caja.current?.querySelector("[data-alta-paciente]")) onCerrar(); }} aria-hidden="true" />
      <div
        ref={caja}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titulo}
        className="absolute inset-x-0 bottom-0 flex max-h-[92dvh] flex-col rounded-t-xl border border-linea-fuerte bg-superficie shadow-lg md:inset-y-0 md:left-auto md:right-0 md:max-h-none md:w-[28rem] md:rounded-none md:border-y-0 md:border-r-0"
      >
        <div className="flex items-center gap-2 border-b border-linea px-4 py-2.5">
          <h2 id={titulo} ref={encabezado} tabIndex={-1} className="flex-1 text-xl font-bold text-marino-900 outline-none">{titulotexto}</h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="flex size-11 items-center justify-center rounded-lg text-marino-800 hover:bg-marino-50"><X aria-hidden="true" className="size-6" /></button>
        </div>
        <div className="overflow-y-auto px-4 pt-4 max-md:pb-0 md:pb-4">
          {mostrarForm ? (
            <FormularioCita key={cita?.id ?? "nueva"} {...props} existente={cita} onListo={onCerrar} onVolver={cita ? () => setEdicion(false) : undefined} />
          ) : cita ? (
            <DetalleCita {...props} cita={cita} onReprogramar={() => setEdicion(true)} />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Fila({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm font-semibold text-tinta-suave">{etiqueta}</dt>
      <dd className="mt-0.5 text-base text-tinta">{children}</dd>
    </div>
  );
}

function FormularioCita(props: Props & { existente: Cita | null; onListo: () => void; onVolver?: () => void }) {
  const { modo, config, profesionales, sillones, motivos, horarios, sedeId, existente } = props;
  const id = useId();
  const activos = useMemo(() => profesionales.filter((p) => p.activo || p.id === existente?.professional_id), [profesionales, existente]);
  const [v, setV] = useState<Valores>(() => valoresIniciales(modo, config, activos));
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  // No se usa useTransition: el guardado puede esperar la respuesta del diálogo de sobrecupo y la transición bloquearía su actualización.
  const [guardando, setGuardando] = useState(false);
  const alta = useRef<AltaPaciente>(null);
  const poner = <K extends keyof Valores>(k: K, valor: Valores[K]) => setV((x) => ({ ...x, [k]: valor }));

  const duracion = Number(v.duracion);
  const festivo = v.fecha ? nombreFestivo(v.fecha) : null;
  const inicioMin = v.hora ? hhmmAMinutos(v.hora) : NaN;
  const fuera = useMemo(() => {
    if (!v.fecha || Number.isNaN(inicioMin) || !v.professionalId) return false;
    const tramos = tramosDelDia(horarios, { diaSemana: diaSemanaISO(v.fecha), profesionalId: v.professionalId, sedeId });
    const fin = inicioMin + (Number.isFinite(duracion) ? duracion : 0);
    return !estaEnHorario(inicioMin, tramos) || (fin > inicioMin && !estaEnHorario(fin - 1, tramos));
  }, [v.fecha, v.professionalId, inicioMin, duracion, horarios, sedeId]);

  function elegirMotivo(motivoId: string) {
    const m = motivos.find((x) => x.id === motivoId);
    setV((x) => ({ ...x, motivoId, duracion: m ? String(m.duracion_min) : x.duracion }));
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const err: Record<string, string> = {};
    if (!v.paciente && !alta.current) err.paciente = "Elige o crea un paciente.";
    if (!v.fecha) err.fecha = "Elige el día.";
    if (!v.hora || Number.isNaN(inicioMin)) err.hora = "Elige la hora.";
    if (!v.professionalId) err.professional = "Elige el profesional.";
    if (!Number.isInteger(duracion) || duracion < 5 || duracion > 480) err.duracion = "Escribe una duración entre 5 y 480 minutos.";
    setErrores(err);
    setError(null);
    if (Object.keys(err).length) {
      const forma = e.currentTarget as HTMLElement;
      return void requestAnimationFrame(() => forma.querySelector("[aria-invalid=true]")?.scrollIntoView({ block: "center" }));
    }
    const inicio = aInstante(v.fecha, inicioMin, config.timezone);
    const fin = new Date(inicio.getTime() + duracion * 60000);
    setGuardando(true);
    void (async () => {
      try {
        // Con el alta abierta, el paciente se guarda primero. Si algo le falta, el alta muestra qué corregir.
        const paciente = v.paciente ?? (await alta.current?.crear());
        if (!paciente) return;
        const r = await props.onGuardar(
          {
            patient_id: paciente.id, professional_id: v.professionalId, chair_id: v.chairId || null, visit_reason_id: v.motivoId || null,
            inicio: inicio.toISOString(), fin: fin.toISOString(), notas: v.notas.trim() || null,
          },
          existente,
        );
        if (r.ok) return props.onListo();
        if (r.error === "") return; // eligió «Elegir otra hora»: se queda en el formulario
        setErrores(r.errores ?? {});
        setError(r.error);
      } finally {
        setGuardando(false);
      }
    })();
  }

  return (
    <form onSubmit={enviar} noValidate className="grid gap-4">
      {existente ? (
        <div className="rounded-lg border border-linea bg-superficie-2 px-3.5 py-2">
          <p className="text-sm font-semibold text-tinta-suave">Paciente</p>
          <p className="text-base font-bold text-marino-900">{existente.paciente.nombre}</p>
        </div>
      ) : (
        <BuscarPaciente alta={alta} paciente={v.paciente} onCambio={(p) => poner("paciente", p)} reglas={props.reglasPaciente} error={errores.paciente} />
      )}

      <div>
        <Label htmlFor={`${id}-motivo`}>Motivo de la cita</Label>
        <Select id={`${id}-motivo`} value={v.motivoId} onChange={(e) => elegirMotivo(e.target.value)}>
          <option value="">Sin motivo</option>
          {motivos.filter((m) => m.activo || m.id === v.motivoId).map((m) => <option key={m.id} value={m.id}>{m.nombre} · {m.duracion_min} min</option>)}
        </Select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor={`${id}-fecha`}>Día</Label>
          <Input id={`${id}-fecha`} type="date" value={v.fecha} onChange={(e) => poner("fecha", e.target.value)} invalid={!!errores.fecha} />
          <FieldError id={`${id}-fecha-error`}>{errores.fecha}</FieldError>
        </div>
        <div>
          <Label htmlFor={`${id}-hora`}>Hora</Label>
          <Input id={`${id}-hora`} type="time" step={config.intervalo_min * 60} value={v.hora} onChange={(e) => poner("hora", e.target.value)} invalid={!!errores.hora} />
          <FieldError id={`${id}-hora-error`}>{errores.hora}</FieldError>
        </div>
      </div>

      <div>
        <Label htmlFor={`${id}-duracion`}>Duración (minutos)</Label>
        <Input id={`${id}-duracion`} type="number" inputMode="numeric" min={5} max={480} step={5} value={v.duracion} onChange={(e) => poner("duracion", e.target.value)} invalid={!!errores.duracion || !!errores.fin} aria-describedby={`${id}-duracion-ayuda`} />
        <p id={`${id}-duracion-ayuda`} className="mt-1 text-sm text-tinta-suave">
          {Number.isFinite(duracion) && v.hora && !Number.isNaN(inicioMin) ? `Termina a las ${horaLegible((inicioMin + duracion) % 1440)} · ` : ""}Puedes cambiarla libremente.
        </p>
        <FieldError id={`${id}-duracion-error`}>{errores.duracion ?? errores.fin}</FieldError>
      </div>

      {festivo ? <Alert tone="aviso" title={`${fechaLarga(v.fecha)} es festivo`}>{festivo}. Puedes agendar igual.</Alert> : null}
      {fuera && !festivo ? <Alert tone="aviso">Esa hora queda fuera del horario de atención. Puedes agendar igual.</Alert> : null}

      <div>
        <Label htmlFor={`${id}-prof`}>Profesional</Label>
        <Select id={`${id}-prof`} value={v.professionalId} onChange={(e) => poner("professionalId", e.target.value)} invalid={!!errores.professional}>
          {activos.length === 0 ? <option value="">No hay profesionales</option> : null}
          {activos.map((p) => <option key={p.id} value={p.id}>{p.nombre}{p.activo ? "" : " (inactivo)"}</option>)}
        </Select>
        <FieldError id={`${id}-prof-error`}>{errores.professional}</FieldError>
      </div>

      <div>
        <Label htmlFor={`${id}-sillon`}>Sillón</Label>
        <Select id={`${id}-sillon`} value={v.chairId} onChange={(e) => poner("chairId", e.target.value)}>
          <option value="">Sin sillón asignado</option>
          {sillones.filter((s) => s.activa || s.id === v.chairId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      </div>

      <div>
        <Label htmlFor={`${id}-notas`}>Notas</Label>
        <textarea id={`${id}-notas`} rows={3} maxLength={2000} value={v.notas} onChange={(e) => poner("notas", e.target.value)} className="min-h-24 w-full rounded-lg border border-linea-fuerte bg-superficie px-3.5 py-2 text-base text-tinta hover:border-marino-400" />
      </div>

      {error ? <Alert tone="peligro">{error}</Alert> : null}
      <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-2 border-t border-linea bg-superficie px-4 py-3">
        <Button type="submit" loading={guardando} loadingText="Guardando…">{existente ? "Guardar cambios" : "Agendar cita"}</Button>
        <Button variant="fantasma" onClick={props.onVolver ?? props.onListo} disabled={guardando}>{existente ? "Volver" : "Cancelar"}</Button>
      </div>
    </form>
  );
}

function DetalleCita(props: Props & { cita: Cita; onReprogramar: () => void }) {
  const { cita, config, profesionales, sillones, motivos } = props;
  const id = useId();
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Sin useTransition: el cambio puede esperar la respuesta de un diálogo y la transición no dejaría mostrarlo.
  const [trabajando, setTrabajando] = useState(false);
  const empezar = (tarea: () => Promise<void>) => { setTrabajando(true); void tarea().finally(() => setTrabajando(false)); };
  const prof = profesionales.find((p) => p.id === cita.professional_id);
  const sillon = sillones.find((s) => s.id === cita.chair_id);
  const razon = motivos.find((m) => m.id === cita.visit_reason_id);
  const dia = fechaEnZona(cita.inicio, config.timezone);
  const router = useRouter();
  const urlHistoria = `/pacientes/${cita.patient_id}?pestana=historia`;
  const acciones = accionesPara(cita.estado);
  const etiqueta = (a: (typeof acciones)[number]) => (a.id === "atender" && props.historia.escribe ? "Atender y abrir historia" : a.etiqueta);
  const mensaje = mensajeRecordatorio({ plantilla: config.plantilla_whatsapp, paciente: cita.paciente.nombre, clinica: props.clinicaNombre, profesional: prof?.nombre ?? "tu profesional", inicio: cita.inicio, tz: config.timezone });
  const enlace = urlWhatsapp(cita.paciente.telefono, mensaje);
  const puedeRecordar = props.recordatorios && (cita.estado === "agendada" || cita.estado === "confirmada");

  function ir(accion: AccionRapida, destino: EstadoCita) {
    if (accion === "cancelar") return void setCancelando(true);
    setError(null);
    empezar(async () => {
      const r = await props.onEstado(cita, destino);
      if (!r.ok) return setError(r.error);
      props.onCerrar();
      if (accion === "atender" && props.historia.escribe) router.push(urlHistoria);
    });
  }
  function cancelar(e: React.FormEvent) {
    e.preventDefault();
    if (!motivo.trim()) return void setError("Escribe el motivo de la cancelación.");
    setError(null);
    empezar(async () => {
      const r = await props.onEstado(cita, "cancelada", motivo);
      if (!r.ok) setError(r.error);
      else props.onCerrar();
    });
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={ESTADO_TONO[cita.estado]}>{ESTADO_LABEL[cita.estado]}</Badge>
        {cita.sobrecupo ? <Badge tone="aviso">Sobrecupo</Badge> : null}
      </div>
      <div>
        <p className="text-2xl font-bold text-marino-900">{cita.paciente.nombre}</p>
        <p className="datos mt-1 text-base text-tinta">{fechaLarga(dia)} · {horaLegible(minutosDelDia(cita.inicio, config.timezone))} a {horaLegible(minutosDelDia(cita.fin, config.timezone))}</p>
      </div>
      <dl className="grid grid-cols-2 gap-3 rounded-lg border border-linea bg-superficie-2 p-3.5">
        <Fila etiqueta="Profesional">{prof?.nombre ?? "—"}</Fila>
        <Fila etiqueta="Sillón">{sillon?.name ?? "Sin asignar"}</Fila>
        <Fila etiqueta="Motivo">{razon?.nombre ?? "Sin motivo"}</Fila>
        <Fila etiqueta="Celular"><span className="datos">{cita.paciente.telefono ?? "Sin celular"}</span></Fila>
        {cita.notas ? <div className="col-span-2"><Fila etiqueta="Notas"><span className="whitespace-pre-line">{cita.notas}</span></Fila></div> : null}
        {cita.motivo_cancelacion ? <div className="col-span-2"><Fila etiqueta="Motivo de la cancelación">{cita.motivo_cancelacion}</Fila></div> : null}
      </dl>

      {error ? <Alert tone="peligro">{error}</Alert> : null}

      {cancelando ? (
        <form onSubmit={cancelar} className="grid gap-3 rounded-lg border border-peligro-borde bg-peligro-fondo/50 p-3.5" noValidate>
          <div>
            <Label htmlFor={`${id}-motivo`}>¿Por qué se cancela?</Label>
            <textarea id={`${id}-motivo`} rows={2} maxLength={500} autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} className="min-h-20 w-full rounded-lg border border-linea-fuerte bg-superficie px-3.5 py-2 text-base text-tinta" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="peligro" loading={trabajando} loadingText="Cancelando…">Cancelar la cita</Button>
            <Button variant="fantasma" onClick={() => { setCancelando(false); setError(null); }} disabled={trabajando}>No cancelar</Button>
          </div>
        </form>
      ) : (
        <>
          {acciones.length ? (
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Acciones rápidas">
              {acciones.map((a, i) => (
                <Button key={a.id} variant={i === 0 ? "primario" : a.id === "cancelar" ? "secundario" : "secundario"} onClick={() => ir(a.id, a.destino)} disabled={trabajando} className={etiqueta(a) === a.etiqueta ? undefined : "col-span-2"}>{etiqueta(a)}</Button>
              ))}
            </div>
          ) : null}
          {props.historia.lee ? (
            <Link href={urlHistoria} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-marino-900 bg-superficie px-5 text-base font-semibold text-marino-900 no-underline hover:bg-marino-50">
              <ClipboardList aria-hidden="true" className="size-5" />Abrir historia clínica
            </Link>
          ) : null}
          {puedeRecordar ? (
            enlace ? (
              <a href={enlace} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-exito bg-exito px-5 text-base font-semibold text-white hover:bg-[#165a39]">
                <MessageCircle aria-hidden="true" className="size-5" />Recordar por WhatsApp
              </a>
            ) : (
              <p className="rounded-lg border border-linea bg-superficie-2 p-3 text-sm text-tinta-suave">Para enviar el recordatorio por WhatsApp, el paciente necesita un celular válido en su ficha.</p>
            )
          ) : null}
          {sePuedeMover(cita.estado) ? <Button variant="secundario" onClick={props.onReprogramar}><CalendarClock aria-hidden="true" className="size-5" />Reprogramar</Button> : null}
          <Link href={`/pacientes/${cita.patient_id}`} className="inline-flex min-h-11 items-center font-semibold">Ver la ficha del paciente</Link>
        </>
      )}
    </div>
  );
}
