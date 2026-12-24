"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { leerFirmaPng } from "@/lib/historia/consentimiento";
import { contextoPresupuestos } from "@/lib/presupuestos/data.server";
import { esModoFirma, type ModoFirma } from "@/lib/presupuestos/firmas";

export type ResultadoFirmas = { ok: true } | { ok: false; error: string };
const UUID = /^[0-9a-f-]{36}$/i;
const AJENA = "Esa firma solo la puede guardar su dueño, desde su propio usuario.";

/** Guarda la firma (o la quita, si `png` es null). La base vuelve a exigir que sea la propia, o la de la clínica si es administrador. */
export async function guardarFirma(e: { professionalId: string | null; nombre: string; cargo: string; png: string | null }): Promise<ResultadoFirmas> {
  const ctx = await contextoPresupuestos();
  if (!ctx) return { ok: false, error: "Tu sesión terminó. Vuelve a entrar." };
  if (e.professionalId !== null && !UUID.test(String(e.professionalId))) return { ok: false, error: "Profesional no válido." };
  const { data: puede } = await ctx.supabase.rpc("can_set_budget_signature", { p_professional: e.professionalId });
  if (puede !== true) return { ok: false, error: AJENA };

  const p: Record<string, unknown> = { professional_id: e.professionalId };
  if (e.png !== null) {
    const nombre = String(e.nombre ?? "").trim().replace(/\s+/g, " "), cargo = String(e.cargo ?? "").trim().replace(/\s+/g, " ");
    if (nombre.length < 2 || nombre.length > 120) return { ok: false, error: "Escribe el nombre que va debajo de la firma." };
    if (cargo.length > 120) return { ok: false, error: "El cargo o registro es muy largo: máximo 120 letras." };
    const f = leerFirmaPng(e.png);
    if (!f.ok) return { ok: false, error: f.error };
    const path = `${ctx.clinicId}/firmas/${randomUUID()}.png`;
    const { error } = await ctx.supabase.storage.from("pascaldent-presupuestos").upload(path, f.bytes, { contentType: "image/png", upsert: false });
    if (error) return { ok: false, error: "No pudimos subir la firma. Revisa tu conexión e inténtalo de nuevo." };
    Object.assign(p, { nombre, cargo, path, sha256: f.sha256 });
  }
  const { error } = await ctx.supabase.rpc("save_budget_signature", { p });
  if (error) return { ok: false, error: error.code === "42501" ? AJENA : "No pudimos guardar la firma. Inténtalo de nuevo." };
  revalidatePath("/configuracion/firmas");
  return { ok: true };
}

export async function guardarModoFirma(modo: ModoFirma): Promise<ResultadoFirmas> {
  const ctx = await contextoPresupuestos();
  if (!ctx) return { ok: false, error: "Tu sesión terminó. Vuelve a entrar." };
  if (!esModoFirma(modo)) return { ok: false, error: "Opción no válida." };
  const { error } = await ctx.supabase.rpc("set_budget_signature_mode", { p_modo: modo });
  if (error) return { ok: false, error: error.code === "42501" ? "Solo el dueño o un administrador elige esto." : "No pudimos guardar. Inténtalo de nuevo." };
  revalidatePath("/configuracion/firmas");
  return { ok: true };
}
