import { createBrowserClient } from "@supabase/ssr";

/** Indica si las variables públicas de Supabase están configuradas (se leen en el build). */
export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/** Cliente de Supabase para el navegador. Devuelve null si faltan las variables de entorno. */
export function createBrowserSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createBrowserClient(url, key, { db: { schema: "pascaldent" } });
}
