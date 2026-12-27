import "server-only";
import { redirect } from "next/navigation";
import type { FeatureCode } from "./features";
import { getSessionState } from "./auth.server";

/** Resultado de evaluar una feature para el usuario actual. */
export type FeatureCheck = "ok" | "denied" | "anonymous";

/** Núcleo testeable: recibe quién consulta y cómo se pregunta a la base. */
export async function checkFeature(
  code: FeatureCode | string,
  deps: {
    getUser: () => Promise<{ id: string } | null>;
    getClinicId: (userId: string) => Promise<string | null>;
    isEnabled: (clinicId: string, userId: string, code: string) => Promise<boolean>;
  },
): Promise<FeatureCheck> {
  const user = await deps.getUser();
  if (!user) return "anonymous";
  const clinicId = await deps.getClinicId(user.id);
  if (!clinicId) return "denied";
  return (await deps.isEnabled(clinicId, user.id, code)) ? "ok" : "denied";
}

/**
 * Bloquea la ruta (Server Component, layout o Route Handler) si la feature está apagada para el usuario.
 * Sin sesión redirige a /login; sin permiso devuelve "denied" y el layout muestra el estado vacío (no un 404 crudo).
 * La decisión la toma la función SQL feature_enabled(), la misma que usa la base de datos.
 */
export async function requireFeature(code: FeatureCode): Promise<"ok" | "denied"> {
  const s = await getSessionState();
  if (s?.falla) throw new Error("La base de datos no respondió");
  const result = await checkFeature(code, {
    getUser: async () => s?.user ?? null,
    getClinicId: async () => s?.profile?.clinic_id ?? null,
    isEnabled: async (_clinic, _user, c) => s?.activas[c] === true,
  });
  if (result === "anonymous") redirect("/login");
  return result === "denied" ? "denied" : "ok";
}
