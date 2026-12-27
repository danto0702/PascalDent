import "server-only";
import { getSessionState } from "@/lib/auth.server";
import { contextoPacientes, type ContextoPacientes, type Supabase } from "@/lib/pacientes/data.server";
import { aInstante, esFechaValida, fechaEnZona, lunesDe, sumarDias, ZONA_POR_DEFECTO } from "./tiempo";
import type { ModoColumnas, VistaAgenda } from "./data.shared";
import { PLANTILLA_POR_DEFECTO } from "./whatsapp";
import type { Bloqueo, Cita, ConfigAgenda, EstadoCita, Motivo, PoliticaSobrecupo, Profesional, Sillon, TramoHorario } from "./tipos";

export type ContextoAgenda = ContextoPacientes;
export const contextoAgenda = contextoPacientes;

export const CONFIG_POR_DEFECTO: ConfigAgenda = {
  timezone: ZONA_POR_DEFECTO,
  duracion_cita_min: 30,
  intervalo_min: 15,
  politica_sobrecupo: "preguntar",
  plantilla_whatsapp: PLANTILLA_POR_DEFECTO,
};

const hhmm = (t: string) => t.slice(0, 5);
const nombreCompleto = (p: { nombres: string; apellidos: string }) => `${p.nombres} ${p.apellidos}`.replace(/\s+/g, " ").trim();

export async function esAdminDeClinica(): Promise<boolean> {
  return (await getSessionState())?.adminClinica === true;
}

export async function cargarConfig(supabase: Supabase): Promise<ConfigAgenda> {
  const { data } = await supabase.from("clinic_agenda_settings").select("timezone, duracion_cita_min, intervalo_min, politica_sobrecupo, plantilla_whatsapp").maybeSingle();
  if (!data) return CONFIG_POR_DEFECTO;
  return { ...data, politica_sobrecupo: data.politica_sobrecupo as PoliticaSobrecupo } as ConfigAgenda;
}

/** Profesionales, sillones, motivos, horarios y bloqueos: lo que no depende del día. */
export async function cargarCatalogos(supabase: Supabase) {
  const [prof, sillones, motivos, horarios] = await Promise.all([
    supabase.from("professionals").select("id, nombre, color, especialidad, registro_profesional, activo, profile_id").order("nombre"),
    supabase.from("chairs").select("id, name, branch_id, activa").order("name"),
    supabase.from("visit_reasons").select("id, nombre, duracion_min, color, activo, orden").order("orden").order("nombre"),
    supabase.from("work_hours").select("id, professional_id, branch_id, dia_semana, hora_inicio, hora_fin").eq("activo", true).order("dia_semana").order("hora_inicio"),
  ]);
  return {
    profesionales: (prof.data ?? []) as Profesional[],
    sillones: (sillones.data ?? []) as Sillon[],
    motivos: (motivos.data ?? []) as Motivo[],
    horarios: ((horarios.data ?? []) as TramoHorario[]).map((h) => ({ ...h, hora_inicio: hhmm(h.hora_inicio), hora_fin: hhmm(h.hora_fin) })),
  };
}

export async function cargarBloqueos(supabase: Supabase, desde: Date, hasta: Date): Promise<Bloqueo[]> {
  const { data } = await supabase.from("schedule_blocks").select("id, professional_id, branch_id, inicio, fin, tipo, motivo, activo")
    .eq("activo", true).lt("inicio", hasta.toISOString()).gt("fin", desde.toISOString()).order("inicio");
  return (data ?? []) as Bloqueo[];
}

type FilaCita = Omit<Cita, "paciente"> & { paciente: { nombres: string; apellidos: string; telefono_movil: string | null } | null };

export async function cargarCitas(supabase: Supabase, desde: Date, hasta: Date): Promise<Cita[]> {
  const { data } = await supabase.from("appointments")
    .select("id, branch_id, chair_id, professional_id, patient_id, visit_reason_id, inicio, fin, estado, notas, sobrecupo, motivo_cancelacion, paciente:patients(nombres, apellidos, telefono_movil)")
    .lt("inicio", hasta.toISOString()).gt("fin", desde.toISOString()).neq("estado", "reprogramada").order("inicio").limit(1000);
  return ((data ?? []) as unknown as FilaCita[]).map((f) => ({ ...f, estado: f.estado as EstadoCita, paciente: f.paciente ? { nombre: nombreCompleto(f.paciente), telefono: f.paciente.telefono_movil } : { nombre: "Paciente", telefono: null } }));
}

export interface CitaProxima {
  id: string;
  inicio: string;
  fin: string;
  estado: EstadoCita;
  profesional: string;
  motivo: string | null;
}

/** Próximas citas de un paciente (para la pestaña Resumen). null si la agenda no está disponible para el usuario. */
export async function proximasCitasDePaciente(ctx: ContextoAgenda, patientId: string): Promise<{ citas: CitaProxima[]; timezone: string } | null> {
  const { supabase } = ctx;
  if (!/^[0-9a-f-]{36}$/i.test(patientId)) return null;
  if (ctx.activas.agenda !== true) return null;
  const [{ data, error }, prof, mot, cfg] = await Promise.all([
    supabase.from("appointments")
      .select("id, inicio, fin, estado, professional_id, visit_reason_id")
      .eq("patient_id", patientId).gte("fin", new Date().toISOString()).in("estado", ["agendada", "confirmada", "en_sala", "en_atencion"]).order("inicio").limit(5),
    supabase.from("professionals").select("id, nombre"),
    supabase.from("visit_reasons").select("id, nombre"),
    cargarConfig(supabase),
  ]);
  if (error) return null;
  const filas = (data ?? []) as Array<{ id: string; inicio: string; fin: string; estado: EstadoCita; professional_id: string; visit_reason_id: string | null }>;
  const np = new Map(((prof.data ?? []) as Array<{ id: string; nombre: string }>).map((x) => [x.id, x.nombre]));
  const nm = new Map(((mot.data ?? []) as Array<{ id: string; nombre: string }>).map((x) => [x.id, x.nombre]));
  return {
    timezone: cfg.timezone,
    citas: filas.map((f) => ({ id: f.id, inicio: f.inicio, fin: f.fin, estado: f.estado, profesional: np.get(f.professional_id) ?? "Profesional", motivo: f.visit_reason_id ? (nm.get(f.visit_reason_id) ?? null) : null })),
  };
}

export type { VistaAgenda, ModoColumnas };

export interface ParametrosAgenda {
  fecha: string;
  vista: VistaAgenda;
  modo: ModoColumnas;
  /** Profesional (semana y móvil) o sillón (móvil, modo sillón) seleccionado. */
  col: string | null;
}

export function leerParametros(sp: Record<string, string | string[] | undefined>, hoy: string): ParametrosAgenda {
  const uno = (k: string) => (Array.isArray(sp[k]) ? sp[k]?.[0] : sp[k]);
  const f = uno("fecha");
  const col = uno("col");
  return {
    fecha: f && esFechaValida(f) ? f : hoy,
    vista: uno("vista") === "semana" ? "semana" : "dia",
    modo: uno("modo") === "sillon" ? "sillon" : "profesional",
    col: col && /^[0-9a-f-]{36}$/i.test(col) ? col : null,
  };
}

/** Todo lo que necesita la pantalla de agenda para un día o una semana. */
export async function cargarAgenda(ctx: ContextoAgenda, sp: Record<string, string | string[] | undefined>) {
  const { supabase } = ctx;
  // Lo que no depende del día se pide al tiempo que la configuración; las citas la esperan porque necesitan la zona horaria.
  const fijos = Promise.all([
    supabase.rpc("ensure_default_branch"),
    cargarCatalogos(supabase),
    supabase.from("clinics").select("name").eq("id", ctx.clinicId).maybeSingle(),
    supabase.from("patient_field_config").select("campo, visible, requerido"),
  ]);
  const config = await cargarConfig(supabase);
  const hoy = fechaEnZona(new Date(), config.timezone);
  const p = leerParametros(sp, hoy);
  const primero = p.vista === "semana" ? lunesDe(p.fecha) : p.fecha;
  const ultimo = p.vista === "semana" ? sumarDias(primero, 7) : sumarDias(primero, 1);
  const desde = aInstante(primero, 0, config.timezone);
  const hasta = aInstante(ultimo, 0, config.timezone);

  const [[sedeRes, catalogos, clinica, reglasPaciente], citas, bloqueos] = await Promise.all([fijos, cargarCitas(supabase, desde, hasta), cargarBloqueos(supabase, desde, hasta)]);
  return {
    parametros: p,
    hoy,
    config,
    sedeId: (sedeRes.data as string | null) ?? null,
    clinicaNombre: (clinica.data?.name as string | undefined) ?? "tu clínica",
    recordatorios: ctx.activas.recordatorios === true,
    reglasPaciente: (reglasPaciente.data ?? []) as Array<{ campo: string; visible: boolean; requerido: boolean }>,
    citas,
    bloqueos,
    ...catalogos,
  };
}

export type DatosAgenda = Awaited<ReturnType<typeof cargarAgenda>>;
