"use server";

import { revalidatePath } from "next/cache";
import { getSessionState } from "@/lib/auth.server";
import { validarLoteCie10 } from "@/lib/cie10/importar";

export type ResultadoCie10Admin<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Carga un lote del catálogo CIE-10 (hasta 500 filas). Solo el super administrador; reintentar es seguro (upsert por código). */
export async function cargarLoteCie10(filas: unknown): Promise<ResultadoCie10Admin<{ guardadas: number }>> {
  const s = await getSessionState();
  if (!s) return { ok: false, error: "Tu sesión terminó. Vuelve a ingresar." };
  if (!s.profile?.is_platform_admin) return { ok: false, error: "No tienes permiso para cargar el catálogo." };
  const lote = validarLoteCie10(filas);
  if (!lote) return { ok: false, error: "El lote no es válido. Revisa el archivo e inténtalo de nuevo." };
  const { data, error } = await s.supabase.rpc("import_cie10", { p_filas: lote });
  if (error) return { ok: false, error: error.code === "42501" ? "La base de datos rechazó la carga por permisos." : "No pudimos guardar este lote. Puedes reintentar: lo ya cargado no se repite." };
  return { ok: true, guardadas: Number(data ?? lote.length) };
}

export async function terminarCargaCie10(): Promise<void> {
  revalidatePath("/admin/cie10");
}
