import { limpiarBusqueda } from "@/lib/pacientes/buscar";
import "server-only";
import { resolverConfig, type ConfigCampos } from "./constantes";
import { createClient } from "@/lib/supabase/server";
import { TAMANO_PAGINA, type CursorPacientes, type FiltroEstado, type PacienteFila } from "./tipos";

export type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface ContextoPacientes {
  supabase: Supabase;
  userId: string;
  clinicId: string;
  /** Modo de interfaz de la clínica: simple, estandar o completo. */
  modo: string;
}

/** Sesión + clínica del usuario. null si no hay sesión o no pertenece a una clínica. La base aplica RLS y la feature en cada consulta. */
export async function contextoPacientes(): Promise<ContextoPacientes | null> {
  let supabase: Supabase;
  try {
    supabase = await createClient();
  } catch {
    return null;
  }
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: perfil } = await supabase.from("profiles").select("clinic_id").eq("user_id", data.user.id).maybeSingle();
  const clinicId = perfil?.clinic_id as string | null | undefined;
  if (!clinicId) return null;
  const { data: clinica } = await supabase.from("clinics").select("ui_mode_code").eq("id", clinicId).maybeSingle();
  return { supabase, userId: data.user.id, clinicId, modo: (clinica?.ui_mode_code as string | undefined) ?? "simple" };
}

export async function cargarConfigCampos(supabase: Supabase): Promise<ConfigCampos> {
  const { data } = await supabase.from("patient_field_config").select("campo, visible, requerido");
  return resolverConfig(data as Array<{ campo: string; visible: boolean; requerido: boolean }> | null);
}

/** Una página de pacientes (búsqueda tolerante y cursor). Pide uno de más para saber si hay página siguiente. */
export async function buscarPacientes(
  supabase: Supabase,
  { q, estado, cursor, limite = TAMANO_PAGINA }: { q?: string; estado: FiltroEstado; cursor?: CursorPacientes | null; limite?: number },
): Promise<{ items: PacienteFila[]; siguiente: CursorPacientes | null; error?: string }> {
  const { data, error } = await supabase.rpc("search_patients", {
    p_q: limpiarBusqueda(q ?? "") || null,
    p_estado: estado === "todos" ? null : estado,
    p_cursor_orden: cursor?.orden ?? null,
    p_cursor_id: cursor?.id ?? null,
    p_limit: limite + 1,
  });
  if (error) return { items: [], siguiente: null, error: "No pudimos cargar los pacientes. Intenta de nuevo." };
  const filas = (data ?? []) as PacienteFila[];
  const items = filas.slice(0, limite);
  const ultimo = items[items.length - 1];
  return { items, siguiente: filas.length > limite && ultimo ? { orden: ultimo.orden, id: ultimo.id } : null };
}

export async function obtenerPaciente(supabase: Supabase, id: string): Promise<PacienteFila | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await supabase.from("patients").select("*").eq("id", id).maybeSingle();
  return (data as PacienteFila | null) ?? null;
}
