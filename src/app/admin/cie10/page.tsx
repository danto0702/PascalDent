import { ImportarCie10 } from "@/components/cie10/importar-cie10";
import { LinkButton } from "@/components/ui/link-button";
import { requirePlatformAdmin } from "@/lib/auth.server";

export const metadata = { title: "Catálogo CIE-10" };

const POR_PAGINA = 25;

export default async function Cie10Page({ searchParams }: { searchParams: Promise<{ q?: string; pagina?: string; odonto?: string }> }) {
  const { supabase } = await requirePlatformAdmin();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const soloOdonto = sp.odonto === "1";
  const pagina = Math.max(1, Number.parseInt(sp.pagina ?? "1", 10) || 1);

  let consulta = supabase.from("cie10_catalog").select("codigo, nombre, capitulo, activo, es_odontologico", { count: "exact" }).order("codigo");
  if (soloOdonto) consulta = consulta.eq("es_odontologico", true);
  if (q) {
    const seguro = q.replace(/[%,()\\.]/g, " ").trim();
    if (seguro) consulta = consulta.or(`codigo.ilike.${seguro.toUpperCase()}%,nombre.ilike.%${seguro}%`);
  }
  const { data, count } = await consulta.range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);
  const { count: total } = await supabase.from("cie10_catalog").select("codigo", { count: "exact", head: true });
  const { count: odonto } = await supabase.from("cie10_catalog").select("codigo", { count: "exact", head: true }).eq("es_odontologico", true);
  const filas = data ?? [];
  const paginas = Math.max(1, Math.ceil((count ?? 0) / POR_PAGINA));
  const href = (p: number) => `/admin/cie10?${new URLSearchParams({ ...(q ? { q } : {}), ...(soloOdonto ? { odonto: "1" } : {}), pagina: String(p) })}`;

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-3xl font-bold text-marino-900">Catálogo CIE-10</h1>
        <p className="mt-1 max-w-3xl text-tinta-suave">
          Clasificación Internacional de Enfermedades, 10.ª revisión (Tabla de Referencia del SISPRO). El catálogo se entrega vacío: no se inventan códigos.
          Mientras esté vacío, las evoluciones aceptan el diagnóstico escrito a mano; en cuanto tenga datos, el diagnóstico se elige del catálogo (los odontológicos, K00–K14, salen primero).
        </p>
        <p className="datos mt-2 text-base font-semibold text-marino-900">{(total ?? 0).toLocaleString("es-CO")} códigos · {(odonto ?? 0).toLocaleString("es-CO")} odontológicos</p>
      </div>

      <ImportarCie10 />

      <section aria-labelledby="ver-cie10" className="rounded-lg border border-linea bg-superficie p-5">
        <h2 id="ver-cie10" className="text-xl font-bold text-marino-900">Códigos cargados</h2>
        <form className="mt-3 flex flex-wrap items-end gap-3" action="/admin/cie10">
          <div className="min-w-64 flex-1">
            <label htmlFor="q-cie10" className="mb-1.5 block text-base font-semibold">Buscar por código o nombre</label>
            <input id="q-cie10" name="q" defaultValue={q} maxLength={80} className="min-h-11 w-full rounded-lg border border-linea-fuerte bg-superficie px-3.5 py-2 text-base" />
          </div>
          <label className="flex min-h-11 items-center gap-2 text-base"><input type="checkbox" name="odonto" value="1" defaultChecked={soloOdonto} className="size-5" />Solo odontológicos</label>
          <button type="submit" className="min-h-11 rounded-lg border border-marino-900 px-5 text-base font-semibold text-marino-900 hover:bg-marino-50">Buscar</button>
        </form>
        {filas.length ? (
          <div tabIndex={0} className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-base">
              <caption className="sr-only">Catálogo CIE-10</caption>
              <thead><tr className="border-b border-linea-fuerte text-sm text-tinta-suave"><th scope="col" className="py-2 pr-4">Código</th><th scope="col" className="pr-4">Nombre</th><th scope="col">Estado</th></tr></thead>
              <tbody className="divide-y divide-linea">
                {filas.map((f) => (
                  <tr key={f.codigo as string}>
                    <td className="datos py-2 pr-4 font-bold">{f.codigo as string}</td>
                    <td className="pr-4">{f.nombre as string}</td>
                    <td>{f.activo ? "Activo" : "Inactivo"}{f.es_odontologico ? " · Odontológico" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-base text-tinta-suave">{total ? "Ningún código coincide con la búsqueda." : "El catálogo está vacío. Sube el archivo del SISPRO arriba."}</p>
        )}
        {paginas > 1 ? (
          <nav aria-label="Páginas" className="mt-4 flex items-center gap-3">
            {pagina > 1 ? <LinkButton href={href(pagina - 1)} variant="secundario">Anterior</LinkButton> : null}
            <span className="datos text-base text-tinta-suave">Página {pagina} de {paginas}</span>
            {pagina < paginas ? <LinkButton href={href(pagina + 1)} variant="secundario">Siguiente</LinkButton> : null}
          </nav>
        ) : null}
      </section>
    </div>
  );
}
