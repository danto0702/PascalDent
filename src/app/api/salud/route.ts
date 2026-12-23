import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
const SIN_CACHE = { "Cache-Control": "no-store" };

/**
 * Para el vigilante externo: 200 si la aplicación y la base de datos responden, 503 si no. No devuelve datos.
 * Sin sesión la base niega la consulta (42501): esa negativa es la prueba de que está viva.
 */
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let base = false;
  if (url && key) {
    try {
      const r = await fetch(`${url}/rest/v1/plans?select=id&limit=1`, { headers: { apikey: key, "Accept-Profile": "pascaldent" }, cache: "no-store", signal: AbortSignal.timeout(8000) });
      base = r.ok || ((await r.json()) as { code?: string }).code === "42501";
    } catch { base = false; }
  }
  return NextResponse.json({ ok: base }, { status: base ? 200 : 503, headers: SIN_CACHE });
}
