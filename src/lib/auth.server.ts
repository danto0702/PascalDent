import "server-only";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import type { Suscripcion } from "./suscripciones";
import { createClient } from "./supabase/server";

/** Respuesta de my_context(): todo lo que las pantallas preguntan sobre quién entra, en un solo viaje a la base. */
interface Contexto {
  user_id: string;
  clinic_id: string | null;
  full_name: string | null;
  is_platform_admin: boolean;
  role_code: string | null;
  clinica: { name: string; ui_mode_code: string } | null;
  funciones: Record<string, boolean>;
  admin_clinica: boolean;
  atiende: boolean;
  firma_recepcion: boolean;
  llena_rips: boolean;
  solo_consulta: boolean;
  suscripcion: Suscripcion | null;
}

export interface SessionState {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: { id: string; email?: string };
  profile: { clinic_id: string | null; is_platform_admin: boolean; full_name: string | null; roleCode: string | null } | null;
  /** true: la base no respondió; no se sabe si la cuenta tiene perfil. */
  falla: boolean;
  /** null con profile.clinic_id presente: clínica suspendida o usuario desactivado. */
  clinica: { name: string; modo: string } | null;
  /** Funciones encendidas para esta persona (feature_enabled de la base). Lo que no está es false. */
  activas: Readonly<Record<string, boolean>>;
  adminClinica: boolean;
  atiende: boolean;
  firmaRecepcion: boolean;
  llenaRips: boolean;
  soloConsulta: boolean;
  /** Solo la recibe el dueño o el administrador. */
  suscripcion: Suscripcion | null;
}

/**
 * Sesión actual con su perfil, clínica y permisos. null si no hay sesión o falta configuración.
 * La sesión se valida con el servidor al mismo tiempo que se piden los permisos. `cache` la comparte entre el marco y la página
 * mientras se arma una pantalla; no guarda nada entre visitas, así que un permiso quitado se nota de inmediato.
 */
export const getSessionState = cache(async (): Promise<SessionState | null> => {
  let supabase;
  try {
    supabase = await createClient();
  } catch {
    return null;
  }
  // Solo mira si hay cookie de sesión, para no preguntar a la base por quien no ha entrado. No prueba nada: eso lo hace getUser().
  if (!(await supabase.auth.getSession()).data.session) return null;
  const [{ data }, contexto] = await Promise.all([supabase.auth.getUser(), supabase.rpc("my_context")]);
  if (!data.user) return null;
  const c = contexto.data as Contexto | null;
  if (c && c.user_id !== data.user.id) return null;
  return {
    supabase,
    user: { id: data.user.id, email: data.user.email },
    profile: c ? { clinic_id: c.clinic_id, is_platform_admin: c.is_platform_admin === true, full_name: c.full_name, roleCode: c.role_code } : null,
    falla: contexto.error !== null,
    clinica: c?.clinica ? { name: c.clinica.name, modo: c.clinica.ui_mode_code } : null,
    activas: c?.funciones ?? {},
    adminClinica: c?.admin_clinica === true,
    atiende: c?.atiende === true,
    firmaRecepcion: c?.firma_recepcion === true,
    llenaRips: c?.llena_rips === true,
    soloConsulta: c?.solo_consulta === true,
    suscripcion: c?.suscripcion ?? null,
  };
});

/** Para páginas y layouts del super administrador: sin sesión → /login; no super admin → 404. */
export async function requirePlatformAdmin(): Promise<SessionState> {
  const state = await getSessionState();
  if (!state) redirect("/login");
  if (!state.profile?.is_platform_admin) notFound();
  return state;
}
