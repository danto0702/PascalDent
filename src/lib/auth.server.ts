import "server-only";
import { notFound, redirect } from "next/navigation";
import { gatePath, mfaGate, requiresTwoFactor } from "./mfa-gate";
import { createClient } from "./supabase/server";

export interface SessionState {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: { id: string; email?: string };
  profile: { clinic_id: string | null; is_platform_admin: boolean; full_name: string | null; roleCode: string | null } | null;
  /** Ruta del paso de 2FA pendiente (activar o verificar), o null si la sesión ya cumple. */
  mfaPath: string | null;
}

/** Sesión actual con perfil y estado del segundo factor. null si no hay sesión o falta configuración. */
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
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const required = requiresTwoFactor({ isPlatformAdmin: profile?.is_platform_admin === true, roleCode });
  const mfaPath = gatePath(mfaGate({ required, currentLevel: aal?.currentLevel, nextLevel: aal?.nextLevel }));
  return { supabase, user: { id: data.user.id, email: data.user.email }, profile, mfaPath };
}

/** Para páginas y layouts del super administrador: sin sesión → /login; sin 2FA → su paso; no super admin → 404. */
export async function requirePlatformAdmin(): Promise<SessionState> {
  const state = await getSessionState();
  if (!state) redirect("/login");
  if (!state.profile?.is_platform_admin) notFound();
  if (state.mfaPath) redirect(state.mfaPath);
  return state;
}
