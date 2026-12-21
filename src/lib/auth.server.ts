import "server-only";
import { notFound, redirect } from "next/navigation";
import { createClient } from "./supabase/server";

export interface SessionState {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: { id: string; email?: string };
  profile: { clinic_id: string | null; is_platform_admin: boolean; full_name: string | null; roleCode: string | null } | null;
}

/** Sesión actual con su perfil. null si no hay sesión o falta configuración. */
export async function getSessionState(): Promise<SessionState | null> {
  let supabase;
  try {
    supabase = await createClient();
  } catch {
    return null;
  }
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: row } = await supabase.from("profiles").select("clinic_id, is_platform_admin, full_name, roles(code)").eq("user_id", data.user.id).maybeSingle();
  const role = row?.roles as { code?: string } | { code?: string }[] | null | undefined;
  const roleCode = (Array.isArray(role) ? role[0]?.code : role?.code) ?? null;
  const profile = row ? { clinic_id: row.clinic_id as string | null, is_platform_admin: row.is_platform_admin === true, full_name: row.full_name as string | null, roleCode } : null;
  return { supabase, user: { id: data.user.id, email: data.user.email }, profile };
}

/** Para páginas y layouts del super administrador: sin sesión → /login; no super admin → 404. */
export async function requirePlatformAdmin(): Promise<SessionState> {
  const state = await getSessionState();
  if (!state) redirect("/login");
  if (!state.profile?.is_platform_admin) notFound();
  return state;
}
