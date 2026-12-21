import "server-only";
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

export async function esAdminDeClinica(supabase: Supabase): Promise<boolean> {
  const { data } = await supabase.rpc("is_clinic_admin");
  return data === true;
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

type FilaCita = Omit<Cita, "paciente">;

export async function cargarCitas(supabase: Supabase, desde: Date, hasta: Date): Promise<Cita[]> {
  const { data } = await supabase.from("appointments")
    .select("id, branch_id, chair_id, professional_id, patient_id, visit_reason_id, inicio, fin, estado, notas, sobrecupo, motivo_cancelacion")
    .lt("inicio", hasta.toISOString()).gt("fin", desde.toISOString()).neq("estado", "reprogramada").order("inicio").limit(1000);
  const filas = (data ?? []) as FilaCita[];
  return conPacientes(supabase, filas);
}

async function conPacientes(supabase: Supabase, filas: FilaCita[]): Promise<Cita[]> {
  const ids = [...new Set(filas.map((f) => f.patient_id))];
  const mapa = new Map<string, { nombre: string; telefono: string | null }>();
  if (ids.length) {
    const { data } = await supabase.from("patients").select("id, nombres, apellidos, telefono_movil").in("id", ids);
    for (const p of (data ?? []) as Array<{ id: string; nombres: string; apellidos: string; telefono_movil: string | null }>) mapa.set(p.id, { nombre: nombreCompleto(p), telefono: p.telefono_movil });
  }
  return filas.map((f) => ({ ...f, estado: f.estado as EstadoCita, paciente: mapa.get(f.patient_id) ?? { nombre: "Paciente", telefono: null } }));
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
  const { data: activa } = await supabase.rpc("feature_enabled", { clinic: ctx.clinicId, user: ctx.userId, code: "agenda" });
  if (activa !== true) return null;
  const { data, error } = await supabase.from("appointments")
    .select("id, inicio, fin, estado, professional_id, visit_reason_id")
    .eq("patient_id", patientId).gte("fin", new Date().toISOString()).in("estado", ["agendada", "confirmada", "en_sala", "en_atencion"]).order("inicio").limit(5);
  if (error) return null;
  const filas = (data ?? []) as Array<{ id: string; inicio: string; fin: string; estado: EstadoCita; professional_id: string; visit_reason_id: string | null }>;
  const [prof, mot, cfg] = await Promise.all([
    supabase.from("professionals").select("id, nombre"),
    supabase.from("visit_reasons").select("id, nombre"),
    cargarConfig(supabase),
  ]);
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
  const config = await cargarConfig(supabase);
  const hoy = fechaEnZona(new Date(), config.timezone);
  const p = leerParametros(sp, hoy);
  const primero = p.vista === "semana" ? lunesDe(p.fecha) : p.fecha;
  const ultimo = p.vista === "semana" ? sumarDias(primero, 7) : sumarDias(primero, 1);
  const desde = aInstante(primero, 0, config.timezone);
  const hasta = aInstante(ultimo, 0, config.timezone);

  const [sedeRes, catalogos, citas, bloqueos, clinica, recordatorios, reglasPaciente] = await Promise.all([
    supabase.rpc("ensure_default_branch"),
    cargarCatalogos(supabase),
    cargarCitas(supabase, desde, hasta),
    cargarBloqueos(supabase, desde, hasta),
    supabase.from("clinics").select("name").eq("id", ctx.clinicId).maybeSingle(),
    supabase.rpc("feature_enabled", { clinic: ctx.clinicId, user: ctx.userId, code: "recordatorios" }),
    supabase.from("patient_field_config").select("campo, visible, requerido"),
  ]);
  return {
    parametros: p,
    hoy,
    config,
    sedeId: (sedeRes.data as string | null) ?? null,
    clinicaNombre: (clinica.data?.name as string | undefined) ?? "tu clínica",
    recordatorios: recordatorios.data === true,
    reglasPaciente: (reglasPaciente.data ?? []) as Array<{ campo: string; visible: boolean; requerido: boolean }>,
    citas,
    bloqueos,
    ...catalogos,
  };
}

export type DatosAgenda = Awaited<ReturnType<typeof cargarAgenda>>;
