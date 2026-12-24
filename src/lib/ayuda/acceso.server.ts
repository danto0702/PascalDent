import "server-only";
import { redirect } from "next/navigation";
import { getSessionState, type SessionState } from "@/lib/auth.server";
import { perfilDe, type Perfil } from "@/lib/perfiles";
import { GUIAS, guiasPara, type Guia } from "./guias";
import { PREGUNTAS, type Acceso } from "./preguntas";

export interface MiAyuda { acceso: Acceso; guias: Guia[]; hechas: string[]; perfil: Perfil | null }

/** Rol, funciones encendidas, tutoriales que le sirven y los que ya terminó. El super administrador sin clínica ve todo. */
export async function cargarAyuda(s: SessionState): Promise<MiAyuda> {
  const clinic = s.profile?.clinic_id;
  const codigos = [...new Set([...GUIAS, ...PREGUNTAS].flatMap((x) => (x.feature ? [x.feature] : [])))];
  const avance = s.supabase.from("help_progress").select("guia");
  if (!clinic) {
    const todo = s.profile?.is_platform_admin === true;
    const { data } = await avance;
    return { acceso: { rol: todo ? "owner" : null, atiende: false, activas: Object.fromEntries(codigos.map((c) => [c, todo])) }, guias: todo ? guiasPara("owner", Object.fromEntries(codigos.map((c) => [c, true]))) : [], hechas: (data ?? []).map((x) => x.guia as string), perfil: null };
  }
  const rol = s.profile?.roleCode ?? null;
  const [funciones, atiende, hechas] = await Promise.all([
    Promise.all(codigos.map(async (code) => [code, (await s.supabase.rpc("feature_enabled", { clinic, user: s.user.id, code })).data === true] as const)),
    s.supabase.rpc("atiende_pacientes"),
    avance,
  ]);
  const acceso: Acceso = { rol, atiende: atiende.data === true, activas: Object.fromEntries(funciones) };
  return { acceso, guias: guiasPara(rol, acceso.activas, rol === "admin" && acceso.atiende), hechas: (hechas.data ?? []).map((x) => x.guia as string), perfil: rol ? perfilDe(rol, acceso.atiende) : null };
}

export async function miAyuda(): Promise<MiAyuda> {
  const s = await getSessionState();
  if (!s) redirect("/login");
  return cargarAyuda(s);
}
