"use server";

import { revalidatePath } from "next/cache";
import { getSessionState } from "@/lib/auth.server";
import { fechaIsoValida, validarLoteCups } from "@/lib/cups/importar";

export interface CambioCups {
  cambio: "nuevo" | "eliminado" | "cambiado";
  codigo: string;
  descripcion_anterior: string | null;
  descripcion_nueva: string | null;
}
export interface DiffCups {
  nuevos: number;
  eliminados: number;
  cambiados: number;
  /** Primeros cambios de cada tipo (el resto se cuenta, no se lista). */
  muestra: CambioCups[];
}
export type ResultadoCups<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function admin() {
  const s = await getSessionState();
  if (!s) return { ok: false as const, error: "Tu sesión terminó. Vuelve a ingresar." };
  if (!s.profile?.is_platform_admin) return { ok: false as const, error: "No tienes permiso para cargar el catálogo." };
  return { ok: true as const, db: s.supabase, userId: s.user.id };
}

const UUID = /^[0-9a-f-]{36}$/i;
const POR_TIPO = 40;

/** Paso 1: crea el borrador de una resolución nueva. El catálogo vigente no cambia hasta publicar. */
export async function crearBorradorCups(datos: { resolucion: string; vigencia_desde: string; archivo: string }): Promise<ResultadoCups<{ versionId: string }>> {
  const a = await admin();
  if (!a.ok) return { ok: false, error: a.error };
  const resolucion = String(datos.resolucion ?? "").trim();
  const vigencia = fechaIsoValida(datos.vigencia_desde);
  if (resolucion.length < 3 || resolucion.length > 200) return { ok: false, error: "Escribe la resolución, por ejemplo «Res. 2706 de 2025»." };
  if (!vigencia) return { ok: false, error: "Indica la fecha desde la que rige la resolución." };
  const { data, error } = await a.db.from("cups_versions").insert({ resolucion, vigencia_desde: vigencia, archivo: String(datos.archivo ?? "").slice(0, 200) || null, cargada_por: a.userId }).select("id").single();
  if (error || !data) return { ok: false, error: "No pudimos crear el borrador. Intenta de nuevo." };
  return { ok: true, versionId: data.id as string };
}

/** Paso 2: agrega un lote de filas al borrador (upsert por código, por eso se puede reintentar). */
export async function cargarLoteBorradorCups(versionId: string, filas: unknown): Promise<ResultadoCups<{ guardadas: number }>> {
  const a = await admin();
  if (!a.ok) return { ok: false, error: a.error };
  if (!UUID.test(versionId)) return { ok: false, error: "Versión no válida." };
  const lote = validarLoteCups(filas);
  if (!lote) return { ok: false, error: "El lote no es válido. Revisa el archivo e inténtalo de nuevo." };
  const { error } = await a.db.from("cups_version_items").upsert(lote.map((f) => ({ ...f, version_id: versionId })), { onConflict: "version_id,codigo" });
  if (error) return { ok: false, error: error.code === "42501" ? "La base de datos rechazó la carga por permisos." : "No pudimos guardar este lote. Puedes reintentar: lo ya cargado no se repite." };
  return { ok: true, guardadas: lote.length };
}

/** Paso 3: vista previa frente a la versión vigente (nuevos, eliminados y descripción cambiada). */
export async function diffBorradorCups(versionId: string): Promise<ResultadoCups<{ diff: DiffCups; total: number }>> {
  const a = await admin();
  if (!a.ok) return { ok: false, error: a.error };
  if (!UUID.test(versionId)) return { ok: false, error: "Versión no válida." };
  const { data, error } = await a.db.rpc("cups_version_diff", { p_version: versionId }).range(0, 49999);
  if (error) return { ok: false, error: "No pudimos comparar con la versión vigente." };
  const filas = (data ?? []) as CambioCups[];
  const { count } = await a.db.from("cups_version_items").select("codigo", { count: "exact", head: true }).eq("version_id", versionId);
  await a.db.from("cups_versions").update({ cantidad: count ?? 0 }).eq("id", versionId).eq("estado", "borrador");
  const cuenta = (t: CambioCups["cambio"]) => filas.filter((f) => f.cambio === t).length;
  const muestra = (["nuevo", "cambiado", "eliminado"] as const).flatMap((t) => filas.filter((f) => f.cambio === t).slice(0, POR_TIPO));
  return { ok: true, total: count ?? 0, diff: { nuevos: cuenta("nuevo"), eliminados: cuenta("eliminado"), cambiados: cuenta("cambiado"), muestra } };
}

/** Paso 4: «Publicar como vigente». La función SQL es transaccional y exige al super administrador. */
export async function publicarVersionCups(versionId: string): Promise<ResultadoCups<{ resumen: { total: number; nuevos: number; cambiados: number; dados_de_baja: number } }>> {
  const a = await admin();
  if (!a.ok) return { ok: false, error: a.error };
  if (!UUID.test(versionId)) return { ok: false, error: "Versión no válida." };
  const { data, error } = await a.db.rpc("publish_cups_version", { p_version: versionId });
  if (error) return { ok: false, error: error.code === "23514" ? "Esta versión ya no es un borrador o no tiene códigos." : "No pudimos publicar la versión. No se cambió nada." };
  revalidatePath("/admin/cups");
  return { ok: true, resumen: data as { total: number; nuevos: number; cambiados: number; dados_de_baja: number } };
}

/** Descarta un borrador (solo borradores: las versiones publicadas no se tocan). */
export async function descartarBorradorCups(versionId: string): Promise<ResultadoCups> {
  const a = await admin();
  if (!a.ok) return { ok: false, error: a.error };
  if (!UUID.test(versionId)) return { ok: false, error: "Versión no válida." };
  const { data: v } = await a.db.from("cups_versions").select("estado").eq("id", versionId).maybeSingle();
  if (v?.estado !== "borrador") return { ok: false, error: "Solo se pueden descartar borradores." };
  await a.db.from("cups_version_items").delete().eq("version_id", versionId);
  await a.db.from("cups_versions").delete().eq("id", versionId).eq("estado", "borrador");
  revalidatePath("/admin/cups");
  return { ok: true };
}
