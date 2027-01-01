"use server";

import { revalidatePath } from "next/cache";
import { contextoAgenda } from "@/lib/agenda/data.server";
import { erroresDe, esquemaAjustes, esquemaBloqueo, esquemaHorarios, esquemaMotivo, esquemaProfesional, esquemaSillon } from "@/lib/agenda/esquemas";
import type { CitaAfectada, ResultadoAgenda } from "@/lib/agenda/tipos";

// Solo dueño o administrador: lo garantiza la base (RLS con is_clinic_admin y la feature «agenda»). Sin service_role.

const SIN_SESION = "Tu sesión terminó o tu cuenta no pertenece a una clínica. Vuelve a entrar.";

function mapear(error: { code?: string; message?: string; hint?: string | null }): { ok: false; error: string; errores?: Record<string, string> } {
  if (error.hint === "solo_dueno_atiende") return { ok: false, error: "Solo el dueño decide si un administrador atiende pacientes, porque eso le abre la historia clínica.", errores: { profile_id: "Pídeselo al dueño." } };
  if (error.code === "42501") return { ok: false, error: "Solo el dueño o un administrador de la clínica puede cambiar la configuración de la agenda." };
  if (error.code === "23505") return { ok: false, error: "Ya existe uno con ese nombre.", errores: { nombre: "Ya existe uno con ese nombre." } };
  if (error.code === "23514") return { ok: false, error: "Revisa los valores: alguno no es válido." };
  return { ok: false, error: "No pudimos guardar los cambios. Intenta de nuevo." };
}

const fin = (): ResultadoAgenda => {
  revalidatePath("/agenda");
  revalidatePath("/configuracion/agenda");
  return { ok: true };
};

export async function guardarAjustes(entrada: unknown): Promise<ResultadoAgenda> {
  const ctx = await contextoAgenda();
  if (!ctx) return { ok: false, error: SIN_SESION };
  const r = esquemaAjustes.safeParse(entrada);
  if (!r.success) return { ok: false, error: "Revisa los datos marcados.", errores: erroresDe(r.error) };
  const { data, error } = await ctx.supabase.from("clinic_agenda_settings").update(r.data).eq("clinic_id", ctx.clinicId).select("clinic_id");
  if (error) return mapear(error);
  if (!data?.length) return mapear({ code: "42501" });
  return fin();
}

/** Reemplaza el horario semanal de la clínica (professional_id nulo) o de un profesional; vacío = vuelve al horario general. */
export async function guardarHorarios(entrada: unknown): Promise<ResultadoAgenda> {
  const ctx = await contextoAgenda();
  if (!ctx) return { ok: false, error: SIN_SESION };
  const r = esquemaHorarios.safeParse(entrada);
  if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? "Revisa los horarios." };
  const { error } = await ctx.supabase.rpc("save_work_hours", { p_professional: r.data.professional_id, p_branch: null, p_horarios: r.data.tramos });
  if (error) return mapear(error);
  return fin();
}

export async function guardarMotivo(entrada: unknown): Promise<ResultadoAgenda> {
  const ctx = await contextoAgenda();
  if (!ctx) return { ok: false, error: SIN_SESION };
  const r = esquemaMotivo.safeParse(entrada);
  if (!r.success) return { ok: false, error: "Revisa los datos marcados.", errores: erroresDe(r.error) };
  const { id, ...campos } = r.data;
  const q = id
    ? ctx.supabase.from("visit_reasons").update(campos).eq("id", id).select("id")
    : ctx.supabase.from("visit_reasons").insert({ ...campos, clinic_id: ctx.clinicId, orden: 100 }).select("id");
  const { data, error } = await q;
  if (error) return mapear(error);
  if (!data?.length) return mapear({ code: "42501" });
  return fin();
}

export async function guardarProfesional(entrada: unknown): Promise<ResultadoAgenda> {
  const ctx = await contextoAgenda();
  if (!ctx) return { ok: false, error: SIN_SESION };
  const r = esquemaProfesional.safeParse(entrada);
  if (!r.success) return { ok: false, error: "Revisa los datos marcados.", errores: erroresDe(r.error) };
  const { id, ...campos } = r.data;
  const q = id
    ? ctx.supabase.from("professionals").update(campos).eq("id", id).select("id")
    : ctx.supabase.from("professionals").insert({ ...campos, clinic_id: ctx.clinicId }).select("id");
  const { data, error } = await q;
  if (error) return error.code === "23505" ? { ok: false, error: "Esa cuenta de usuario ya está vinculada a otro profesional.", errores: { profile_id: "Ya está vinculada." } } : mapear(error);
  if (!data?.length) return mapear({ code: "42501" });
  return fin();
}

export async function guardarSillon(entrada: unknown): Promise<ResultadoAgenda> {
  const ctx = await contextoAgenda();
  if (!ctx) return { ok: false, error: SIN_SESION };
  const r = esquemaSillon.safeParse(entrada);
  if (!r.success) return { ok: false, error: "Revisa los datos marcados.", errores: erroresDe(r.error) };
  const { id, ...campos } = r.data;
  let q;
  if (id) q = ctx.supabase.from("chairs").update({ name: campos.name, activa: campos.activa }).eq("id", id).select("id");
  else {
    const { data: sede } = await ctx.supabase.rpc("ensure_default_branch");
    if (!sede) return { ok: false, error: "La clínica no tiene una sede configurada." };
    q = ctx.supabase.from("chairs").insert({ name: campos.name, activa: campos.activa, clinic_id: ctx.clinicId, branch_id: sede as string }).select("id");
  }
  const { data, error } = await q;
  if (error) return mapear(error);
  if (!data?.length) return mapear({ code: "42501" });
  return fin();
}

const MAX_LISTA = 50;

/** Si ya hay citas en ese horario, las devuelve sin bloquear; con `confirmado` bloquea y las citas quedan como están. */
export async function crearBloqueo(entrada: unknown, confirmado = false): Promise<ResultadoAgenda> {
  const ctx = await contextoAgenda();
  if (!ctx) return { ok: false, error: SIN_SESION };
  const r = esquemaBloqueo.safeParse(entrada);
  if (!r.success) return { ok: false, error: "Revisa los datos marcados.", errores: erroresDe(r.error) };
  if (!confirmado) {
    let q = ctx.supabase.from("appointments").select("id, inicio, paciente:patients(nombres, apellidos), profesional:professionals(nombre)", { count: "exact" })
      .in("estado", ["agendada", "confirmada", "en_sala", "en_atencion"]).lt("inicio", r.data.fin).gt("fin", r.data.inicio).order("inicio").limit(MAX_LISTA);
    if (r.data.professional_id) q = q.eq("professional_id", r.data.professional_id);
    const { data, count } = await q;
    const filas = (data ?? []) as unknown as Array<{ id: string; inicio: string; paciente: { nombres: string; apellidos: string } | null; profesional: { nombre: string } | null }>;
    if (filas.length) {
      const n = count ?? filas.length;
      const citas: CitaAfectada[] = filas.map((f) => ({ id: f.id, inicio: f.inicio, paciente: f.paciente ? `${f.paciente.nombres} ${f.paciente.apellidos}`.trim() : "Paciente", profesional: f.profesional?.nombre ?? "" }));
      return { ok: false, error: n === 1 ? "Ya hay 1 cita en ese horario." : `Ya hay ${n} citas en ese horario.`, citas };
    }
  }
  const { error } = await ctx.supabase.from("schedule_blocks").insert({ ...r.data, motivo: r.data.motivo || null, clinic_id: ctx.clinicId });
  if (error) return mapear(error);
  return fin();
}

/** Los bloqueos no se borran: se desactivan y quedan en la auditoría. */
export async function desactivarBloqueo(id: string): Promise<ResultadoAgenda> {
  const ctx = await contextoAgenda();
  if (!ctx) return { ok: false, error: SIN_SESION };
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "Bloqueo no válido." };
  const { data, error } = await ctx.supabase.from("schedule_blocks").update({ activo: false }).eq("id", id).select("id");
  if (error) return mapear(error);
  if (!data?.length) return mapear({ code: "42501" });
  return fin();
}
