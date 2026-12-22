"use server";

import { getSessionState } from "@/lib/auth.server";
import { errorPeriodo } from "@/lib/reportes/periodo";
import type { DatosGestion, FilaCitas, FilaProduccion, FilaServicio, ReporteGestion, ResumenPresupuestos } from "@/lib/reportes/tipos";

const FUNCION: Record<ReporteGestion, string> = { produccion: "report_production", servicios: "report_services", citas: "report_appointments", presupuestos: "report_plans" };
const n = (v: unknown): number => Number(v ?? 0);

/** Reportes de gestión. Quién puede y con qué módulos lo decide la base; aquí solo se valida la forma del pedido. */
export async function cargarGestion(tipo: ReporteGestion, desde: string, hasta: string): Promise<{ ok: true; datos: DatosGestion } | { ok: false; error: string }> {
  if (!Object.hasOwn(FUNCION, tipo)) return { ok: false, error: "Reporte no válido." };
  const mal = errorPeriodo({ desde, hasta });
  if (mal) return { ok: false, error: mal };
  const s = await getSessionState();
  if (!s?.profile?.clinic_id) return { ok: false, error: "Tu sesión terminó o tu cuenta no pertenece a una clínica. Vuelve a entrar." };
  const { data, error } = await s.supabase.rpc(FUNCION[tipo], { p_desde: desde, p_hasta: hasta });
  if (error) return { ok: false, error: error.code === "42501" ? "No tienes permiso para este reporte, o el módulo está apagado en tu clínica." : "No pudimos cargar el reporte. Intenta de nuevo." };
  const filas = (data ?? []) as Array<Record<string, unknown>>;
  switch (tipo) {
    case "produccion":
      return { ok: true, datos: { tipo, filas: filas.map((f) => ({ ...(f as unknown as FilaProduccion), items: n(f.items), valor: n(f.valor) })) } };
    case "servicios":
      return { ok: true, datos: { tipo, filas: filas.map((f) => ({ ...(f as unknown as FilaServicio), cantidad: n(f.cantidad), valor: n(f.valor) })) } };
    case "citas":
      return { ok: true, datos: { tipo, filas: filas.map((f) => ({ ...(f as unknown as FilaCitas), total: n(f.total), atendidas: n(f.atendidas), canceladas: n(f.canceladas), no_asistio: n(f.no_asistio), base_inasistencia: n(f.base_inasistencia), pct_inasistencia: f.pct_inasistencia === null ? null : n(f.pct_inasistencia) })) } };
    case "presupuestos": {
      const f = filas[0] ?? {};
      const resumen: ResumenPresupuestos = { creados: n(f.creados), presentados: n(f.presentados), aceptados: n(f.aceptados), rechazados: n(f.rechazados), valor_aceptado: n(f.valor_aceptado), tasa_aceptacion: f.tasa_aceptacion === null || f.tasa_aceptacion === undefined ? null : n(f.tasa_aceptacion) };
      return { ok: true, datos: { tipo, resumen } };
    }
  }
}
