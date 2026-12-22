import "server-only";
import type { Supabase } from "./data.server";
import type { Municipio } from "./municipios";

/** null si la tabla de municipios no está cargada (la ficha sigue pidiendo el código). */
export async function buscadorMunicipio(supabase: Supabase, codigo?: string | null): Promise<{ actual: Municipio | null } | null> {
  const { data } = await supabase.from("rips_ref_tables").select("cargada_en").eq("code", "Municipio").maybeSingle();
  if (!data?.cargada_en) return null;
  if (!codigo) return { actual: null };
  const r = await supabase.rpc("search_municipios", { p_q: codigo, p_limit: 1 });
  const m = ((r.data ?? []) as Municipio[]).find((x) => x.codigo === codigo);
  return { actual: m ?? null };
}
