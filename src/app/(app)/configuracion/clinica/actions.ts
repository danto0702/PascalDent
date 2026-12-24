"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getSessionState } from "@/lib/auth.server";
import { cargarFilaMembrete } from "@/lib/membrete/data.server";
import { BUCKET_MARCA, CAMPOS_MEMBRETE, validarLogo, validarMembrete, type EntradaMembrete } from "@/lib/membrete/membrete";

export type ResultadoMembrete = { ok: true } | { ok: false; error: string; errores?: Partial<Record<keyof EntradaMembrete, string>> };

/** Guarda los datos y, si viene, el logotipo nuevo. La base vuelve a exigir que sea el dueño o un administrador. */
export async function guardarMembrete(f: FormData): Promise<ResultadoMembrete> {
  const s = await getSessionState();
  const clinicId = s?.profile?.clinic_id;
  if (!s || !clinicId) return { ok: false, error: "Tu sesión terminó. Vuelve a entrar." };
  if (!["owner", "admin"].includes(s.profile?.roleCode ?? "")) return { ok: false, error: "Solo el dueño o un administrador cambia los datos de la clínica." };
  const v = validarMembrete(Object.fromEntries(CAMPOS_MEMBRETE.map((c) => [c, f.get(c)])));
  if (!v.ok) return { ok: false, error: "Revisa los campos marcados.", errores: v.errores };

  let logo: string | null = null;
  const archivo = f.get("logo");
  if (archivo instanceof File && archivo.size > 0) {
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    const l = validarLogo(bytes);
    if (!l.ok) return { ok: false, error: l.error };
    logo = `${clinicId}/logo/${randomUUID()}.png`;
    const { error } = await s.supabase.storage.from(BUCKET_MARCA).upload(logo, bytes, { contentType: "image/png", upsert: false });
    if (error) return { ok: false, error: "No pudimos subir el logotipo. Revisa tu conexión e inténtalo de nuevo." };
  } else if (f.get("quitarLogo") !== "si") {
    logo = (await cargarFilaMembrete(s.supabase, clinicId)).fila?.logo_path ?? null;
  }
  const { error } = await s.supabase.rpc("save_letterhead", { p: { ...v.datos, logo_path: logo } });
  if (error) return { ok: false, error: error.code === "42501" ? "Solo el dueño o un administrador cambia los datos de la clínica." : "No pudimos guardar. Revisa los datos e inténtalo de nuevo." };
  revalidatePath("/", "layout");
  return { ok: true };
}
