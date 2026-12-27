import "server-only";
import type { Supabase } from "./data.server";
import type { Municipio } from "./municipios";

/** null si la tabla de municipios no está cargada (la ficha sigue pidiendo el código). */
export async function buscadorMunicipio(supabase: Supabase, codigo?: string | null): Promise<{ actual: Municipio | null } | null> {
  const [tabla, r] = await Promise.all([
    supabase.from("rips_ref_tables").select("cargada_en").eq("code", "Municipio").maybeSingle(),
    codigo ? supabase.rpc("search_municipios", { p_q: codigo, p_limit: 1 }) : null,
  ]);
  if (!tabla.data?.cargada_en) return null;
  return { actual: ((r?.data ?? []) as Municipio[]).find((x) => x.codigo === codigo) ?? null };
}
