"use server";

import { revalidatePath } from "next/cache";
import { getSessionState } from "@/lib/auth.server";
import { TAMANO_LOTE_RIPS, validarLoteRef } from "@/lib/rips/importar";
import { tablaRipsDe } from "@/lib/rips/tablas";

export type ResultadoRipsAdmin = { ok: true; aplicada: boolean; cantidad: number; nuevos: number; inactivados: number } | { ok: false; error: string };

export interface LoteRips {
  tabla: string;
  /** Identificador de esta carga: el mismo en todos sus lotes y en los reintentos. */
  carga: string;
  filas: unknown;
  final: boolean;
  archivo: string;
  total: number;
}

/** Envía un lote de una tabla de referencia. Solo el super administrador; la tabla se reemplaza al llegar el último lote. */
export async function cargarLoteRips(lote: LoteRips): Promise<ResultadoRipsAdmin> {
  const s = await getSessionState();
  if (!s) return { ok: false, error: "Tu sesión terminó. Vuelve a ingresar." };
  if (!s.profile?.is_platform_admin) return { ok: false, error: "No tienes permiso para cargar las tablas de referencia." };
  const tabla = tablaRipsDe(String(lote?.tabla ?? ""));
  const filas = validarLoteRef(lote?.filas);
  const total = Number(lote?.total);
  if (!tabla || !filas || !/^[0-9a-f-]{36}$/i.test(String(lote?.carga)) || !Number.isInteger(total) || total < 1 || total > 20000 || filas.length > TAMANO_LOTE_RIPS) {
    return { ok: false, error: "El lote no es válido. Vuelve a elegir el archivo." };
  }
  const { data, error } = await s.supabase.rpc("import_rips_ref", {
    p_table: tabla, p_carga: lote.carga, p_filas: filas, p_final: lote.final === true, p_archivo: String(lote.archivo ?? "").slice(0, 260), p_total: total,
  });
  if (error) {
    if (error.code === "42501") return { ok: false, error: "La base de datos rechazó la carga por permisos." };
    if (error.hint === "carga_incompleta") return { ok: false, error: "La carga llegó incompleta y no se cambió nada. Elige el archivo de nuevo." };
    return { ok: false, error: "No pudimos guardar esta tabla. Puedes reintentar: la tabla no cambia hasta que llegue completa." };
  }
  const r = (data ?? {}) as { aplicada?: boolean; cantidad?: number; nuevos?: number; inactivados?: number };
  return { ok: true, aplicada: r.aplicada === true, cantidad: r.cantidad ?? 0, nuevos: r.nuevos ?? 0, inactivados: r.inactivados ?? 0 };
}

export async function terminarCargaRips(): Promise<void> {
  revalidatePath("/admin/rips");
}
