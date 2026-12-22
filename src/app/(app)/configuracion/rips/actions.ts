"use server";

import { revalidatePath } from "next/cache";
import { contextoRips, type ContextoRips } from "@/lib/rips/data.server";
import { mensajeRips, RIPS_APAGADO, validarDocumentoProfesional, validarFacturador, validarHabilitacion } from "@/lib/rips/datos";

export type ResultadoRips = { ok: true } | { ok: false; error: string };

const UUID = /^[0-9a-f-]{36}$/i;
const SIN_PERMISO = "Solo el dueño o un administrador de la clínica cambia estos datos.";

/** La feature y el rol se comprueban aquí; la base vuelve a exigirlos. */
async function contextoAdmin(): Promise<{ ctx: ContextoRips } | { error: string }> {
  const ctx = await contextoRips();
  if (!ctx) return { error: RIPS_APAGADO };
  if (!ctx.admin) return { error: SIN_PERMISO };
  return { ctx };
}

function terminar(error: { code?: string; hint?: string } | null, filas: unknown[] | null): ResultadoRips {
  if (error) return { ok: false, error: mensajeRips(error) ?? (error.code === "42501" ? SIN_PERMISO : "No pudimos guardar. Intenta de nuevo.") };
  if (!filas?.length) return { ok: false, error: "No se guardó: no encontramos el registro o no tienes permiso." };
  revalidatePath("/configuracion/rips");
  return { ok: true };
}

export async function guardarFacturador(entrada: Record<string, unknown>): Promise<ResultadoRips> {
  const c = await contextoAdmin();
  if ("error" in c) return { ok: false, error: c.error };
  const v = validarFacturador(entrada ?? {});
  if (!v.ok) return { ok: false, error: v.error };
  const { data, error } = await c.ctx.supabase.from("clinic_rips_settings").upsert({ ...v.datos, clinic_id: c.ctx.clinicId }, { onConflict: "clinic_id" }).select("clinic_id");
  return terminar(error, data);
}

export async function guardarCodigoSede(branchId: string, codigo: string): Promise<ResultadoRips> {
  const c = await contextoAdmin();
  if ("error" in c) return { ok: false, error: c.error };
  const v = validarHabilitacion(codigo);
  if (!v.ok) return { ok: false, error: v.error };
  if (!UUID.test(branchId)) return { ok: false, error: "Sede no válida." };
  const { data, error } = await c.ctx.supabase.from("branches").update({ codigo_habilitacion: v.datos }).eq("id", branchId).eq("clinic_id", c.ctx.clinicId).select("id");
  return terminar(error, data);
}

export async function guardarDocumentoProfesional(professionalId: string, tipo: string, numero: string): Promise<ResultadoRips> {
  const c = await contextoAdmin();
  if ("error" in c) return { ok: false, error: c.error };
  const v = validarDocumentoProfesional(tipo, numero);
  if (!v.ok) return { ok: false, error: v.error };
  if (!UUID.test(professionalId)) return { ok: false, error: "Profesional no válido." };
  const { data, error } = await c.ctx.supabase.from("professionals").update(v.datos).eq("id", professionalId).eq("clinic_id", c.ctx.clinicId).select("id");
  return terminar(error, data);
}
