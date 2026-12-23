import "server-only";
import { redirect } from "next/navigation";
import { getSessionState } from "@/lib/auth.server";
import { GUIAS, guiasPara, type Guia } from "./guias";

/** Guías según el rol y las funciones encendidas. El super administrador sin clínica las ve todas. */
export async function misGuias(): Promise<Guia[]> {
  const s = await getSessionState();
  if (!s) redirect("/login");
  const clinic = s.profile?.clinic_id;
  if (!clinic) return s.profile?.is_platform_admin ? [...GUIAS] : [];
  const codigos = [...new Set(GUIAS.map((g) => g.feature))];
  const activas = Object.fromEntries(await Promise.all(codigos.map(async (code) => [code, (await s.supabase.rpc("feature_enabled", { clinic, user: s.user.id, code })).data === true] as const)));
  return guiasPara(s.profile?.roleCode ?? null, activas);
}
