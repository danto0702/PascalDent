import "server-only";
import { getSessionState } from "@/lib/auth.server";
import type { Supabase } from "@/lib/pacientes/data.server";
import type { ListaRef, Opcion } from "./datos";
import { sirvePara, type UsoLista } from "./referencias";

export interface ContextoRips {
  supabase: Supabase;
  userId: string;
  clinicId: string;
  /** Dueño o administrador de la clínica. */
  admin: boolean;
}

/** Sesión + clínica + feature «rips» del usuario. null si no la tiene: así cada acción la comprueba en el servidor. */
export async function contextoRips(): Promise<ContextoRips | null> {
  const s = await getSessionState();
  const clinicId = s?.profile?.clinic_id;
  if (!s || !clinicId) return null;
  if (s.activas.rips !== true) return null;
  return { supabase: s.supabase, userId: s.user.id, clinicId, admin: s.profile?.roleCode === "owner" || s.profile?.roleCode === "admin" };
}

/** Permiso solo para los «Datos para RIPS» de la ficha: quien tiene la feature «rips» y también recepción (sin abrirle nada más). */
export async function puedeLlenarRipsPaciente(): Promise<boolean> {
  return (await getSessionState())?.llenaRips === true;
}

/** Códigos activos de varias tablas de referencia. Una tabla sin cargar vuelve con cargada = false y sin opciones. */
export async function cargarListas(supabase: Supabase, tablas: readonly string[]): Promise<Record<string, ListaRef>> {
  const unicas = [...new Set(tablas)];
  // Los valores se piden al tiempo que la lista de tablas: casi siempre están cargadas.
  const tablasRef = supabase.from("rips_ref_tables").select("code, nombre, cargada_en").in("code", unicas).then((r) => r.data ?? []);
  const listas = await Promise.all(unicas.map(async (tabla): Promise<ListaRef> => {
    const [filas, r] = await Promise.all([tablasRef, supabase.from("rips_ref_values").select("codigo, nombre, extra").eq("table_code", tabla).eq("activo", true).order("codigo").limit(1000)]);
    const t = filas.find((x) => x.code === tabla);
    const cargada = !!t?.cargada_en;
    let opciones: Opcion[] = [];
    if (cargada) {
      // Finalidad, causa, vía y modalidad dicen para qué sirve cada código: la pantalla ofrece solo los que aplican.
      opciones = ((r.data ?? []) as Array<{ codigo: string; nombre: string; extra: Record<string, string> | null }>).map((v) => ({
        codigo: v.codigo, nombre: v.nombre, usos: (["consulta", "procedimiento"] as UsoLista[]).filter((u) => sirvePara(v.extra, u)),
      }));
    }
    return { tabla, titulo: (t?.nombre as string | undefined) ?? tabla, cargada, opciones };
  }));
  return Object.fromEntries(listas.map((l) => [l.tabla, l]));
}
