"use client";

import { Settings, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { actualizarCita, cambiarEstadoCita, crearCita } from "@/app/(app)/agenda/actions";
import { Alert } from "@/components/ui/alert";
import type { ParametrosAgenda } from "@/lib/agenda/data.server";
import { decidirSobrecupo, detectarChoques, mensajeChoque, type Candidata } from "@/lib/agenda/choques";
import { ESTADO_LABEL } from "@/lib/agenda/estados";
import { nombreFestivo } from "@/lib/agenda/festivos";
import { rangoVisible, tramosDelDia, type Rango } from "@/lib/agenda/grilla";
import { aInstante, diasDeSemana, fechaCorta, fechaEnZona, fechaLarga, minutosDelDia, nombreDia, sumarDias } from "@/lib/agenda/tiempo";
import type { Bloqueo, Cita, ConfigAgenda, EstadoCita, Motivo, PacienteBusqueda, Profesional, ResultadoAgenda, Sillon, TramoHorario } from "@/lib/agenda/tipos";
import { hrefAgenda } from "@/lib/agenda/url";
import { BarraAgenda } from "./barra-agenda";
import { DialogoSobrecupo, type DatosDialogo } from "./dialogo-sobrecupo";
import { GrillaAgenda } from "./grilla-agenda";
import { PanelCita, type EntradaPanel, type ModoPanel } from "./panel-cita";
import type { CambioCita, Columna } from "./tipos-vista";
import { conRespuesta } from "@/lib/respuesta";

export interface DatosVista {
  parametros: ParametrosAgenda;
  hoy: string;
  config: ConfigAgenda;
  sedeId: string | null;
  clinicaNombre: string;
  recordatorios: boolean;
  reglasPaciente: Array<{ campo: string; visible: boolean; requerido: boolean }>;
  citas: Cita[];
  bloqueos: Bloqueo[];
  profesionales: Profesional[];
  sillones: Sillon[];
  motivos: Motivo[];
  horarios: TramoHorario[];
  esAdmin: boolean;
  /** Quién puede ver y llenar la historia: su botón sale en la cita. */
  historia: { lee: boolean; escribe: boolean };
  pacienteInicial: PacienteBusqueda | null;
}

type Aviso = { tono: "exito" | "peligro" | "info"; texto: string } | null;

const OCULTAS: readonly EstadoCita[] = ["cancelada", "reprogramada"];

function recortarBloqueo(b: Bloqueo, fecha: string, tz: string): { inicio: number; fin: number } | null {
  const d0 = aInstante(fecha, 0, tz).getTime();
  const d1 = aInstante(sumarDias(fecha, 1), 0, tz).getTime();
  const i = Math.max(Date.parse(b.inicio), d0);
  const f = Math.min(Date.parse(b.fin), d1);
  if (f <= i) return null;
  return { inicio: Math.round((i - d0) / 60000), fin: Math.round((f - d0) / 60000) };
}

export function AgendaView({ datos }: { datos: DatosVista }) {
  const router = useRouter();
  const { parametros, hoy, config, citas, bloqueos, horarios, sedeId } = datos;
  const tz = config.timezone;
  const activos = useMemo(() => datos.profesionales.filter((p) => p.activo), [datos.profesionales]);
  const sillonesActivos = useMemo(() => datos.sillones.filter((s) => s.activa), [datos.sillones]);
  const motivosPorId = useMemo(() => new Map(datos.motivos.map((m) => [m.id, m])), [datos.motivos]);
  const nombreProf = useCallback((id: string) => datos.profesionales.find((p) => p.id === id)?.nombre ?? "el profesional", [datos.profesionales]);
  const nombreSillon = useCallback((id: string | null) => datos.sillones.find((s) => s.id === id)?.name ?? "ese sillón", [datos.sillones]);

  const { vista, modo, fecha } = parametros;
  const usaSillones = vista === "dia" && modo === "sillon";
  const lista = usaSillones ? sillonesActivos.map((s) => s.id) : activos.map((p) => p.id);
  const seleccion = parametros.col && lista.includes(parametros.col) ? parametros.col : (lista[0] ?? null);
  const profSeleccionado = vista === "semana" || modo === "profesional" ? seleccion : activos[0]?.id ?? null;

  // ───────── Columnas ─────────
  const columnas = useMemo<Columna[]>(() => {
    const visibles = citas.filter((c) => !OCULTAS.includes(c.estado));
    const delDia = (f: string) => visibles.filter((c) => fechaEnZona(c.inicio, tz) === f);
    const bloqueosDe = (f: string, prof: string | null) =>
      bloqueos.flatMap((b) => {
        if (b.professional_id && prof && b.professional_id !== prof) return [];
        if (b.professional_id && !prof) return [];
        const r = recortarBloqueo(b, f, tz);
        return r ? [{ bloqueo: b, ...r }] : [];
      });
    const estadoUrl = { fecha, vista, modo, col: parametros.col };

    if (vista === "semana") {
      const prof = activos.find((p) => p.id === profSeleccionado);
      if (!prof) return [];
      return diasDeSemana(fecha)
        .map((f, i) => {
          const dow = i + 1;
          const tramos = tramosDelDia(horarios, { diaSemana: dow, profesionalId: prof.id, sedeId });
          const cs = delDia(f).filter((c) => c.professional_id === prof.id);
          return { f, dow, tramos, cs };
        })
        .filter((d) => d.dow <= 6 || d.tramos.length > 0 || d.cs.length > 0)
        .map<Columna>(({ f, tramos, cs }) => ({
          clave: f, fecha: f, titulo: `${nombreDia(f, true)} ${Number(f.slice(8))}`, subtitulo: f === hoy ? "Hoy" : undefined,
          professionalId: prof.id, chairId: null, tramos, festivo: nombreFestivo(f), citas: cs, bloqueos: bloqueosDe(f, prof.id),
          href: hrefAgenda(estadoUrl, { vista: "dia", fecha: f, col: prof.id }, hoy),
        }));
    }

    const dow = diasDeSemana(fecha).indexOf(fecha) + 1;
    const cs = delDia(fecha);
    if (usaSillones) {
      const cols = sillonesActivos.map<Columna>((s) => ({
        clave: s.id, fecha, titulo: s.name, professionalId: null, chairId: s.id, ocultaEnMovil: s.id !== seleccion,
        tramos: tramosDelDia(horarios, { diaSemana: dow, sedeId }), festivo: null, citas: cs.filter((c) => c.chair_id === s.id), bloqueos: bloqueosDe(fecha, null),
      }));
      const sin = cs.filter((c) => !c.chair_id || !sillonesActivos.some((s) => s.id === c.chair_id));
      if (sin.length) cols.push({ clave: "sin-sillon", fecha, titulo: "Sin sillón", professionalId: null, chairId: null, ocultaEnMovil: seleccion !== "sin-sillon" && cols.length > 0, tramos: tramosDelDia(horarios, { diaSemana: dow, sedeId }), festivo: null, citas: sin, bloqueos: [] });
      return cols;
    }
    return activos.map<Columna>((p) => ({
      clave: p.id, fecha, titulo: p.nombre, subtitulo: p.especialidad ?? undefined, color: p.color, professionalId: p.id, chairId: null, ocultaEnMovil: p.id !== seleccion,
      tramos: tramosDelDia(horarios, { diaSemana: dow, profesionalId: p.id, sedeId }), festivo: null, citas: cs.filter((c) => c.professional_id === p.id), bloqueos: bloqueosDe(fecha, p.id),
    }));
  }, [citas, bloqueos, horarios, sedeId, tz, vista, modo, fecha, hoy, activos, sillonesActivos, usaSillones, profSeleccionado, seleccion, parametros.col]);

  const rango = useMemo<Rango>(() => {
    const tramos = columnas.flatMap((c) => c.tramos);
    const extra = columnas.flatMap((c) => c.citas.map((x) => ({ inicio: minutosDelDia(x.inicio, tz), fin: Math.max(minutosDelDia(x.fin, tz), minutosDelDia(x.inicio, tz) + 1) })));
    return rangoVisible(tramos, extra);
  }, [columnas, tz]);

  // ───────── Estado de la interfaz ─────────
  const [panel, setPanel] = useState<ModoPanel | null>(() =>
    datos.pacienteInicial ? { tipo: "nueva", fecha, minutos: null, professionalId: profSeleccionado, chairId: null, paciente: datos.pacienteInicial } : null,
  );
  const [dialogo, setDialogo] = useState<DatosDialogo | null>(null);
  const [aviso, setAviso] = useState<Aviso>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const temporizadorAviso = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mostrarAviso = useCallback((a: NonNullable<Aviso>) => {
    setAviso(a);
    if (temporizadorAviso.current) clearTimeout(temporizadorAviso.current);
    if (a.tono !== "peligro") temporizadorAviso.current = setTimeout(() => setAviso(null), 5000);
  }, []);
  useEffect(() => () => void (temporizadorAviso.current && clearTimeout(temporizadorAviso.current)), []);

  const nombres = useMemo(() => ({ profesional: nombreProf, sillon: nombreSillon }), [nombreProf, nombreSillon]);

  function consultar(modoDialogo: "preguntar" | "bloqueado", mensajes: string[], verbo: "agendar" | "mover"): Promise<"si" | "otra"> {
    return new Promise((resolve) => {
      setDialogo({ modo: modoDialogo, mensajes, verbo, onSi: () => { setDialogo(null); resolve("si"); }, onOtra: () => { setDialogo(null); resolve("otra"); } });
    });
  }

  function revisar(mensajes: string[], textos: NonNullable<DatosDialogo["textos"]>): Promise<boolean> {
    return new Promise((resolve) => {
      setDialogo({ modo: "revisar", mensajes, verbo: "agendar", textos, onSi: () => { setDialogo(null); resolve(true); }, onOtra: () => { setDialogo(null); resolve(false); } });
    });
  }

  /** Flujo único de guardado: avisa de choques según la política, pregunta, y deja la última palabra a la base. */
  async function guardar(entrada: EntradaPanel, existente: Cita | null): Promise<ResultadoAgenda> {
    const cand: Candidata = { professionalId: entrada.professional_id, chairId: entrada.chair_id, inicio: Date.parse(entrada.inicio), fin: Date.parse(entrada.fin), excluirId: existente?.id };
    const choques = detectarChoques(cand, citas, bloqueos);
    const decision = decidirSobrecupo(config.politica_sobrecupo, choques);
    const verbo = existente ? "mover" : "agendar";
    const ejecutar = (sobrecupo: boolean, confirmado: boolean) => (existente ? conRespuesta(actualizarCita(existente.id, { ...entrada, sobrecupo }, confirmado)) : conRespuesta(crearCita({ ...entrada, sobrecupo }, confirmado)));
    const cancelado: ResultadoAgenda = { ok: false, error: "" };
    const mensajes = choques.map((c) => mensajeChoque(c, nombres));

    let sobrecupo = false;
    if (decision === "bloqueado") { await consultar("bloqueado", mensajes, verbo); return cancelado; }
    if (decision === "preguntar") {
      if ((await consultar("preguntar", mensajes, verbo)) === "otra") return cancelado;
      sobrecupo = true;
    }
    if (decision === "automatico") sobrecupo = true;

    let r = await ejecutar(sobrecupo, false);
    // Fecha rara, paciente inactivo o con otra cita a esa hora: se avisa y la persona decide.
    let confirmado = false;
    if (!r.ok && r.avisos?.length) {
      if (!(await revisar(r.avisos, { pregunta: existente ? "¿Guardar el cambio así?" : "¿Agendar así?", si: existente ? "Sí, guardar" : "Sí, agendar", no: "Corregir" }))) return cancelado;
      confirmado = true;
      r = await ejecutar(sobrecupo, true);
    }
    // La base manda: otra persona pudo agendar a la vez. Se vuelve a preguntar con su mensaje.
    if (!r.ok && r.conflicto) {
      if (r.conflicto.tipo === "bloqueado" || config.politica_sobrecupo === "bloquear") {
        await consultar("bloqueado", [r.conflicto.mensaje], verbo);
        return cancelado;
      }
      if (!sobrecupo) {
        if (config.politica_sobrecupo === "preguntar" && (await consultar("preguntar", [r.conflicto.mensaje], verbo)) === "otra") return cancelado;
        r = await ejecutar(true, confirmado);
      }
    }
    if (r.ok) {
      mostrarAviso({ tono: "exito", texto: existente ? "Listo, la cita quedó actualizada." : "Listo, la cita quedó agendada." });
      router.refresh();
    }
    return r;
  }

  async function cambiarEstado(cita: Cita, estado: EstadoCita, motivo?: string): Promise<ResultadoAgenda> {
    let r = await conRespuesta(cambiarEstadoCita(cita.id, estado, motivo));
    if (!r.ok && r.avisos?.length) {
      const seguir = await revisar(r.avisos, { pregunta: estado === "en_sala" ? "¿Marcar que el paciente ya llegó?" : `¿Marcarla como «${ESTADO_LABEL[estado]}»?`, si: "Sí, marcar", no: "No, dejarla igual" });
      if (!seguir) return { ok: false, error: "" };
      r = await conRespuesta(cambiarEstadoCita(cita.id, estado, motivo, true));
    }
    if (r.ok) {
      mostrarAviso({ tono: "exito", texto: estado === "cancelada" ? "La cita quedó cancelada." : "Listo, cambiamos el estado de la cita." });
      router.refresh();
    }
    return r;
  }

  async function moverArrastrando(c: CambioCita) {
    const { cita, columna } = c;
    setOcupado("Moviendo la cita…");
    const entrada: EntradaPanel = {
      patient_id: cita.patient_id,
      professional_id: usaSillones ? cita.professional_id : (columna.professionalId ?? cita.professional_id),
      chair_id: usaSillones ? columna.chairId : cita.chair_id,
      visit_reason_id: cita.visit_reason_id,
      inicio: new Date(c.inicio).toISOString(),
      fin: new Date(c.fin).toISOString(),
      notas: cita.notas,
    };
    const r = await guardar(entrada, cita);
    setOcupado(null);
    if (!r.ok && r.error) mostrarAviso({ tono: "peligro", texto: r.error });
  }

  function abrirNueva(col: Columna | null, minutos: number | null) {
    setPanel({
      tipo: "nueva", fecha: col?.fecha ?? fecha, minutos,
      professionalId: col?.professionalId ?? profSeleccionado, chairId: col?.chairId ?? null, paciente: null,
    });
  }

  const sinProfesionales = activos.length === 0;
  const festivoDelDia = vista === "dia" ? nombreFestivo(fecha) : null;
  const etiqueta = vista === "semana" ? `Agenda de la semana de ${fechaCorta(diasDeSemana(fecha)[0])}` : `Agenda del ${fechaLarga(fecha)}`;
  const totalDia = vista === "dia" ? columnas.reduce((n, c) => n + c.citas.length, 0) : null;

  return (
    <main className="grid gap-2 p-3 md:gap-3 lg:p-6">
      <h1 className="sr-only">Agenda</h1>
      <BarraAgenda estado={{ fecha, vista, modo, col: parametros.col }} hoy={hoy} profesionales={datos.profesionales} sillones={datos.sillones} seleccion={seleccion} onNueva={() => abrirNueva(null, null)} />

      <div aria-live="polite" className="grid gap-2 empty:hidden">
        {aviso ? <Alert tone={aviso.tono}>{aviso.texto}</Alert> : null}
        {ocupado ? <Alert tone="info">{ocupado}</Alert> : null}
        {festivoDelDia ? (
          <Alert tone="aviso" title={`${fechaLarga(fecha)} es festivo`}>
            {festivoDelDia}. Puedes agendar igual.
          </Alert>
        ) : null}
      </div>

      {sinProfesionales ? (
        <div className="rounded-lg border border-linea bg-superficie p-6 text-center">
          <TriangleAlert aria-hidden="true" className="mx-auto size-8 text-aviso" />
          <h2 className="mt-2 text-xl font-bold text-marino-900">Todavía no hay profesionales en la agenda</h2>
          <p className="mx-auto mt-1 max-w-md text-base text-tinta-suave">
            {datos.esAdmin ? "Agrega al menos un profesional para empezar a agendar citas." : "Pídele a tu administrador que agregue a los profesionales de la clínica."}
          </p>
          {datos.esAdmin ? (
            <Link href="/configuracion/agenda" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg border border-amarillo-500 bg-amarillo-400 px-5 text-base font-semibold text-marino-900 hover:bg-amarillo-300 no-underline">
              <Settings aria-hidden="true" className="size-5" />Configurar la agenda
            </Link>
          ) : null}
        </div>
      ) : (
        <>
          <GrillaAgenda
            columnas={columnas}
            rango={rango}
            intervalo={config.intervalo_min}
            timezone={tz}
            motivos={motivosPorId}
            citaSeleccionada={panel?.tipo === "cita" ? panel.cita.id : null}
            etiqueta={etiqueta}
            onHueco={abrirNueva}
            onCita={(c) => setPanel({ tipo: "cita", cita: c })}
            onCambio={moverArrastrando}
          />
          <p className="text-sm text-tinta-suave">
            {totalDia !== null ? `${totalDia} ${totalDia === 1 ? "cita" : "citas"} este día. ` : ""}
            Toca un hueco para agendar. En el computador puedes arrastrar una cita para moverla o estirar su borde inferior; en el celular, abre la cita y pulsa «Reprogramar».
          </p>
        </>
      )}

      {panel ? (
        <PanelCita
          key={panel.tipo === "cita" ? panel.cita.id : `nueva-${panel.fecha}-${panel.minutos}-${panel.professionalId}-${panel.chairId}`}
          modo={panel}
          config={config}
          clinicaNombre={datos.clinicaNombre}
          profesionales={datos.profesionales}
          sillones={datos.sillones}
          motivos={datos.motivos}
          horarios={horarios}
          sedeId={sedeId}
          reglasPaciente={datos.reglasPaciente}
          recordatorios={datos.recordatorios}
          historia={datos.historia}
          bloqueaEscape={dialogo !== null}
          onCerrar={() => setPanel(null)}
          onGuardar={guardar}
          onEstado={cambiarEstado}
        />
      ) : null}
      {dialogo ? <DialogoSobrecupo datos={dialogo} /> : null}
    </main>
  );
}
