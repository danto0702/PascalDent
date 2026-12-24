import { FunctionsHttpError } from "@supabase/supabase-js";
import { createBrowserSupabase } from "@/lib/supabase/client";
import type { UserRequest } from "@/lib/usuarios";

export type UsuariosResult = { ok: true; username?: string; userId?: string } | { ok: false; error: string; field?: string };

/** Llama a la Edge Function pascaldent-usuarios con la sesión actual (supabase-js agrega el token). */
export async function callUsuarios(body: UserRequest): Promise<UsuariosResult> {
  const supabase = createBrowserSupabase();
  if (!supabase) return { ok: false, error: "Falta configurar el servidor de acceso. Avisa a soporte." };
  try {
    const { data, error } = await supabase.functions.invoke("pascaldent-usuarios", { body });
    if (error) {
      if (error instanceof FunctionsHttpError) {
        const detail = (await error.context.json().catch(() => null)) as { error?: string; field?: string } | null;
        return { ok: false, error: detail?.error ?? "No pudimos completar la acción. Inténtalo de nuevo.", field: detail?.field };
      }
      return { ok: false, error: "No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo." };
    }
    const d = data as { username?: string; userId?: string } | null;
    return { ok: true, username: d?.username, userId: d?.userId };
  } catch {
    return { ok: false, error: "No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo." };
  }
}
