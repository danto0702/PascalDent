"use server";

import { getSessionState } from "@/lib/auth.server";
import { cargarAyuda } from "@/lib/ayuda/acceso.server";
import { limpiarDuda } from "@/lib/ayuda/buscar";
import { GUIAS } from "@/lib/ayuda/guias";
import { PREGUNTAS, type Acceso } from "@/lib/ayuda/preguntas";

export interface DatosFlor { acceso: Acceso; guias: Array<{ id: string; titulo: string; hecha: boolean }> }

/** Lo que Pascalia necesita saber de quien pregunta. Se pide al abrirla, para no hacer más lenta cada pantalla. */
export async function abrirFlor(): Promise<{ ok: true; datos: DatosFlor } | { ok: false; error: string }> {
  const s = await getSessionState();
  if (!s) return { ok: false, error: "Tu sesión terminó. Vuelve a entrar." };
  const { acceso, guias, hechas } = await cargarAyuda(s);
  return { ok: true, datos: { acceso, guias: guias.map((g) => ({ id: g.id, titulo: g.titulo, hecha: hechas.includes(g.id) })) } };
}

export async function terminarGuia(id: string): Promise<{ ok: boolean }> {
  const s = await getSessionState();
  if (!s || !GUIAS.some((g) => g.id === id)) return { ok: false };
  const { error } = await s.supabase.from("help_progress").upsert({ user_id: s.user.id, guia: id }, { onConflict: "user_id,guia", ignoreDuplicates: true });
  return { ok: !error };
}

/** Guarda lo que Pascalia no supo responder o no sirvió, para mejorar las respuestas. */
export async function anotarDuda(d: { texto: string; pantalla: string; motivo: "sin_respuesta" | "no_sirvio"; respuesta?: string }): Promise<{ ok: boolean }> {
  const texto = limpiarDuda(String(d.texto ?? ""));
  const motivo = d.motivo === "no_sirvio" ? "no_sirvio" : "sin_respuesta";
  if (texto.length < 2) return { ok: false };
  const s = await getSessionState();
  if (!s) return { ok: false };
  const { error } = await s.supabase.rpc("log_help_question", { p_texto: texto, p_pantalla: String(d.pantalla ?? "").slice(0, 200), p_motivo: motivo, p_respuesta: PREGUNTAS.some((q) => q.id === d.respuesta) ? d.respuesta : null });
  return { ok: !error };
}
