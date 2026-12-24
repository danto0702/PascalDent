import { ImportarCups } from "@/components/cups/importar-cups";
import { LinkButton } from "@/components/ui/link-button";
import { requirePlatformAdmin } from "@/lib/auth.server";

export const metadata = { title: "Catálogo CUPS" };

const POR_PAGINA = 25;

export default async function CupsPage({ searchParams }: { searchParams: Promise<{ q?: string; pagina?: string; odonto?: string }> }) {
  const { supabase } = await requirePlatformAdmin();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const soloOdonto = sp.odonto === "1";
  const pagina = Math.max(1, Number.parseInt(sp.pagina ?? "1", 10) || 1);

  let consulta = supabase.from("cups_catalog").select("codigo, descripcion, capitulo, activo, vigencia_desde, vigencia_hasta, es_odontologico", { count: "exact" }).order("codigo");
  if (soloOdonto) consulta = consulta.eq("es_odontologico", true);
  if (q) {
    const seguro = q.replace(/[%,()\\]/g, " ").trim();
    if (seguro) consulta = consulta.or(`codigo.ilike.${seguro.toUpperCase()}%,descripcion.ilike.%${seguro}%`);
  }
  const { data, count } = await consulta.range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);
  const { count: total } = await supabase.from("cups_catalog").select("codigo", { count: "exact", head: true });
  const { count: odonto } = await supabase.from("cups_catalog").select("codigo", { count: "exact", head: true }).eq("es_odontologico", true);
  const { data: versiones } = await supabase.from("cups_versions").select("id, resolucion, vigencia_desde, estado, cantidad, created_at").order("created_at", { ascending: false }).limit(20);
  const hayVigente = (versiones ?? []).some((v) => v.estado === "vigente");
  const filas = data ?? [];
  const paginas = Math.max(1, Math.ceil((count ?? 0) / POR_PAGINA));
  const href = (p: number) => `/admin/cups?${new URLSearchParams({ ...(q ? { q } : {}), ...(soloOdonto ? { odonto: "1" } : {}), pagina: String(p) })}`;

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-3xl font-bold text-marino-900">Catálogo CUPS</h1>
        <p className="mt-1 max-w-3xl text-tinta-suave">
          Clasificación Única de Procedimientos en Salud. Carga aquí la resolución oficial del Ministerio de Salud / SISPRO (.csv, .xlsx o el PDF). El catálogo se entrega vacío: no se inventan códigos. Cada resolución nueva es una versión: los códigos que ya no están quedan inactivos, nunca se borran.
          Mientras esté vacío, el odontograma permite registrar tratamientos sin código CUPS; en cuanto tenga datos, el código es obligatorio en «tratamiento realizado».
        </p>
        <p className="datos mt-2 text-base font-semibold text-marino-900">{(total ?? 0).toLocaleString("es-CO")} códigos · {(odonto ?? 0).toLocaleString("es-CO")} odontológicos</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <LinkButton href="/admin/cie10" variant="secundario">Catálogo de diagnósticos CIE-10</LinkButton>
          <LinkButton href="/admin/rips" variant="secundario">Tablas de referencia de RIPS</LinkButton>
        </div>
      </div>

      <section aria-labelledby="versiones-cups" className="rounded-lg border border-linea bg-superficie p-5">
        <h2 id="versiones-cups" className="text-xl font-bold text-marino-900">Versiones</h2>
        {versiones?.length ? (
          <ul className="mt-3 divide-y divide-linea">
            {versiones.map((v) => (
              <li key={v.id as string} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-base">
                <span className="font-semibold">{v.resolucion as string}</span>
                <span className="datos text-tinta-suave">rige desde {v.vigencia_desde as string}</span>
                <span className="datos text-tinta-suave">{(v.cantidad as number).toLocaleString("es-CO")} códigos</span>
                <span className={v.estado === "vigente" ? "font-semibold text-exito" : "text-tinta-suave"}>{v.estado === "vigente" ? "Vigente" : v.estado === "borrador" ? "Borrador" : "Reemplazada"}</span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-base text-tinta-suave">Todavía no se ha cargado ninguna resolución.</p>}
      </section>

      <ImportarCups hayVigente={hayVigente} />

      <section aria-labelledby="ver-cups" className="rounded-lg border border-linea bg-superficie p-5">
        <h2 id="ver-cups" className="text-xl font-bold text-marino-900">Ver y buscar</h2>
        <form className="mt-3 flex flex-wrap items-end gap-3" action="/admin/cups">
          <div className="min-w-60 flex-1">
            <label htmlFor="q" className="mb-1.5 block text-base font-semibold">Código o texto</label>
            <input id="q" name="q" defaultValue={q} className="min-h-11 w-full rounded-lg border border-linea-fuerte bg-superficie px-3.5 text-base" placeholder="Código o parte de la descripción" />
          </div>
          <label className="flex min-h-11 items-center gap-2 text-base font-semibold"><input type="checkbox" name="odonto" value="1" defaultChecked={soloOdonto} className="size-5" />Solo odontológicos</label>
          <button type="submit" className="min-h-11 rounded-lg border border-marino-900 bg-superficie px-5 text-base font-semibold text-marino-900 hover:bg-marino-50">Buscar</button>
        </form>
        {filas.length ? (
          <div tabIndex={0} className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-base">
              <caption className="sr-only">Códigos CUPS</caption>
              <thead><tr className="border-b border-linea-fuerte text-sm text-tinta-suave"><th scope="col" className="py-2 pr-4">Código</th><th scope="col" className="pr-4">Descripción</th><th scope="col" className="pr-4">Capítulo</th><th scope="col" className="pr-4">Vigencia</th><th scope="col">Estado</th></tr></thead>
              <tbody className="divide-y divide-linea">
                {filas.map((f) => (
                  <tr key={f.codigo as string}>
                    <td className="datos py-2.5 pr-4 font-semibold">{f.codigo as string}</td>
                    <td className="pr-4">{f.descripcion as string}</td>
                    <td className="pr-4 text-tinta-suave">{(f.capitulo as string | null) ?? "—"}</td>
                    <td className="datos pr-4 text-tinta-suave">{(f.vigencia_desde as string | null) ?? "—"}{f.vigencia_hasta ? ` – ${f.vigencia_hasta as string}` : ""}</td>
                    <td>{f.activo ? "Activo" : "Inactivo"}{f.es_odontologico ? " · Odontológico" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-base text-tinta-suave">{total ? "Ningún código coincide con la búsqueda." : "El catálogo está vacío. Sube el archivo oficial arriba."}</p>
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
