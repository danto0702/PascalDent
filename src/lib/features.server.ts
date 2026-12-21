import "server-only";
import { redirect } from "next/navigation";
import type { FeatureCode } from "./features";
import { createClient } from "./supabase/server";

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
  const supabase = await createClient();
  const result = await checkFeature(code, {
    getUser: async () => {
      const { data } = await supabase.auth.getUser();
      return data.user ? { id: data.user.id } : null;
    },
    getClinicId: async (userId) => {
      const { data } = await supabase.from("profiles").select("clinic_id").eq("user_id", userId).maybeSingle();
      return data?.clinic_id ?? null;
    },
    isEnabled: async (clinic, user, c) => {
      const { data, error } = await supabase.rpc("feature_enabled", { clinic, user, code: c });
      if (error) throw error;
      return data === true;
    },
  });
  if (result === "anonymous") redirect("/login");
  return result === "denied" ? "denied" : "ok";
}
