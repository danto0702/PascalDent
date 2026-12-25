"use server";

import { limpiarBusqueda } from "@/lib/pacientes/buscar";
import { revalidatePath } from "next/cache";
import { contextoAgenda } from "@/lib/agenda/data.server";
import { erroresDe, esquemaCita } from "@/lib/agenda/esquemas";
import { ESTADOS_CITA, type EstadoCita, type PacienteBusqueda, type ResultadoAgenda } from "@/lib/agenda/tipos";
import { cargarConfigCampos } from "@/lib/pacientes/data.server";
import { validarPaciente, type EntradaPaciente } from "@/lib/pacientes/esquema";
import { crearPaciente } from "@/app/(app)/pacientes/actions";

// Todo pasa por el cliente con la sesión del usuario: la base aplica RLS (clínica + feature «agenda») y es la que
// valida los choques y el sobrecupo según la política de la clínica. Nada de service_role.

const SIN_SESION = "Tu sesión terminó o tu cuenta no pertenece a una clínica. Vuelve a entrar.";

interface ErrorBase { code?: string; message?: string; hint?: string | null }

/** Traduce un error de la base a un resultado que la pantalla sabe mostrar (los choques abren el diálogo). */
function mapearError(error: ErrorBase): ResultadoAgenda<never> & { ok: false } {
  if (error.code === "P0001" && (error.hint === "conflicto" || error.hint === "bloqueado")) {
    return { ok: false, error: error.message ?? "El horario está ocupado.", conflicto: { tipo: error.hint, mensaje: error.message ?? "El horario está ocupado." } };
  }
  if (error.code === "P0001") return { ok: false, error: error.message ?? "No se pudo guardar la cita." };
  if (error.code === "42501") return { ok: false, error: "No tienes permiso para esto. Pídele a tu administrador que active la Agenda." };
  if (error.code === "23503") return { ok: false, error: "El paciente, el profesional o el sillón ya no están disponibles. Recarga la página." };
  if (error.code === "23514") return { ok: false, error: "Revisa los datos de la cita (hora, motivo de cancelación)." };
  return { ok: false, error: "No pudimos guardar los cambios. Intenta de nuevo." };
}

function refrescar() {
  revalidatePath("/agenda");
  revalidatePath("/pacientes/[id]", "page");
}

export interface EntradaCita {
  patient_id: string;
  professional_id: string;
  chair_id: string | null;
  visit_reason_id: string | null;
  inicio: string;
  fin: string;
  notas: string | null;
  sobrecupo: boolean;
}

async function sedeParaCita(ctx: NonNullable<Awaited<ReturnType<typeof contextoAgenda>>>, chairId: string | null): Promise<string | null> {
  if (chairId) {
    const { data } = await ctx.supabase.from("chairs").select("branch_id").eq("id", chairId).maybeSingle();
    if (data?.branch_id) return data.branch_id as string;
  }
  const { data } = await ctx.supabase.rpc("ensure_default_branch");
  return (data as string | null) ?? null;
}

export async function crearCita(entrada: EntradaCita): Promise<ResultadoAgenda<{ id: string }>> {
  const ctx = await contextoAgenda();
  if (!ctx) return { ok: false, error: SIN_SESION };
  const r = esquemaCita.safeParse(entrada);
  if (!r.success) return { ok: false, error: "Revisa los datos de la cita.", errores: erroresDe(r.error) };
  const sede = await sedeParaCita(ctx, r.data.chair_id);
  if (!sede) return { ok: false, error: "La clínica no tiene una sede configurada." };
  const { data, error } = await ctx.supabase.from("appointments")
    .insert({ ...r.data, notas: r.data.notas?.trim() || null, clinic_id: ctx.clinicId, branch_id: sede }).select("id").single();
  if (error || !data) return mapearError(error ?? {});
  refrescar();
  return { ok: true, id: data.id as string };
}

/** Mover (arrastrar, reprogramar) o editar una cita: la base vuelve a revisar los choques. */
export async function actualizarCita(id: string, entrada: Omit<EntradaCita, "patient_id">): Promise<ResultadoAgenda> {
  const ctx = await contextoAgenda();
  if (!ctx) return { ok: false, error: SIN_SESION };
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "Cita no válida." };
  const { data: actual } = await ctx.supabase.from("appointments").select("patient_id").eq("id", id).maybeSingle();
  if (!actual) return { ok: false, error: "No encontramos la cita." };
  const r = esquemaCita.safeParse({ ...entrada, patient_id: actual.patient_id });
  if (!r.success) return { ok: false, error: "Revisa los datos de la cita.", errores: erroresDe(r.error) };
  const { patient_id: _omitido, ...cambios } = r.data;
  void _omitido;
  const sede = await sedeParaCita(ctx, r.data.chair_id);
  const { data, error } = await ctx.supabase.from("appointments")
    .update({ ...cambios, notas: cambios.notas?.trim() || null, ...(sede ? { branch_id: sede } : {}) }).eq("id", id).select("id");
  if (error) return mapearError(error);
  if (!data?.length) return { ok: false, error: "No encontramos la cita." };
  refrescar();
  return { ok: true };
}

/** Confirmar, Llegó, Atender, Atendida, No asistió o Cancelar (con motivo). */
export async function cambiarEstadoCita(id: string, estado: EstadoCita, motivo?: string): Promise<ResultadoAgenda> {
  const ctx = await contextoAgenda();
  if (!ctx) return { ok: false, error: SIN_SESION };
  if (!/^[0-9a-f-]{36}$/i.test(id) || !(ESTADOS_CITA as readonly string[]).includes(estado)) return { ok: false, error: "Cita no válida." };
  const texto = (motivo ?? "").trim().slice(0, 500);
  if (estado === "cancelada" && !texto) return { ok: false, error: "Escribe el motivo de la cancelación.", errores: { motivo: "Escribe el motivo de la cancelación." } };
  const { data, error } = await ctx.supabase.from("appointments")
    .update({ estado, ...(estado === "cancelada" ? { motivo_cancelacion: texto } : {}) }).eq("id", id).select("id");
  if (error) return mapearError(error);
  if (!data?.length) return { ok: false, error: "No encontramos la cita." };
  refrescar();
  return { ok: true };
}

/** Búsqueda tolerante de pacientes (la misma de /pacientes). */
export async function buscarPacientesAgenda(q: string): Promise<ResultadoAgenda<{ items: PacienteBusqueda[] }>> {
  const ctx = await contextoAgenda();
  if (!ctx) return { ok: false, error: SIN_SESION };
  const texto = limpiarBusqueda(String(q ?? ""));
  if (texto.length < 2) return { ok: true, items: [] };
  const { data, error } = await ctx.supabase.rpc("search_patients", { p_q: texto, p_estado: "activo", p_cursor_orden: null, p_cursor_id: null, p_limit: 8 });
  if (error) return { ok: false, error: "No pudimos buscar pacientes. Revisa que el módulo Pacientes esté activo." };
  const filas = (data ?? []) as Array<{ id: string; nombres: string; apellidos: string; tipo_documento: string; numero_documento: string; telefono_movil: string | null }>;
  return { ok: true, items: filas.map((p) => ({ id: p.id, nombre: `${p.nombres} ${p.apellidos}`.trim(), documento: `${p.tipo_documento} ${p.numero_documento}`, telefono: p.telefono_movil })) };
}

/** Paciente nuevo con lo mínimo (los campos obligatorios de la clínica). Reusa la validación y el alta de Pacientes. */
export async function crearPacienteRapido(entrada: EntradaPaciente): Promise<ResultadoAgenda<{ paciente: PacienteBusqueda }>> {
  const ctx = await contextoAgenda();
  if (!ctx) return { ok: false, error: SIN_SESION };
  const config = await cargarConfigCampos(ctx.supabase);
  const v = validarPaciente(entrada, config);
  if (!v.ok) return { ok: false, error: "Revisa los datos marcados.", errores: v.errores as Record<string, string> };
  const r = await crearPaciente(entrada);
  if (!r.ok) return { ok: false, error: r.error, errores: r.errores };
  const d = v.datos;
  return { ok: true, paciente: { id: r.id, nombre: `${d.nombres} ${d.apellidos}`.trim(), documento: `${d.tipo_documento} ${d.numero_documento}`, telefono: (d.telefono_movil as string | null | undefined) ?? null } };
}
