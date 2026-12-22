"use server";

import { contextoPacientes } from "@/lib/pacientes/data.server";
import type { Municipio } from "@/lib/pacientes/municipios";

export async function buscarMunicipios(q: string): Promise<{ ok: true; items: Municipio[] } | { ok: false; error: string }> {
  const ctx = await contextoPacientes();
  if (!ctx || typeof q !== "string" || q.length > 60) return { ok: false, error: "No pudimos cargar, intenta de nuevo." };
  const { data, error } = await ctx.supabase.rpc("search_municipios", { p_q: q });
  if (error) return { ok: false, error: "No pudimos cargar, intenta de nuevo." };
  return { ok: true, items: (data ?? []) as Municipio[] };
}
