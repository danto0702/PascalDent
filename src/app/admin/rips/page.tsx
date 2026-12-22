import { ImportarRips } from "@/components/rips/importar-rips";
import { Badge } from "@/components/ui/badge";
import { requirePlatformAdmin } from "@/lib/auth.server";

export const metadata = { title: "Tablas de RIPS" };

interface Tabla { code: string; nombre: string; para_que: string; obligatoria: boolean; cargada_en: string | null; archivo: string | null; cantidad: number }

export default async function RipsAdminPage() {
  const { supabase } = await requirePlatformAdmin();
  const { data, error } = await supabase.from("rips_ref_tables").select("code, nombre, para_que, obligatoria, cargada_en, archivo, cantidad").order("nombre");
  const tablas = (data ?? []) as Tabla[];
  const faltan = tablas.filter((t) => t.obligatoria && !t.cargada_en).length;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <div>
        <h1 className="text-3xl font-bold text-marino-900">Tablas de referencia de RIPS</h1>
        <p className="mt-1 max-w-3xl text-tinta-suave">
          Listas oficiales del Ministerio de Salud (Resolución 948 de 2026). Descárgalas de web.sispro.gov.co y súbelas aquí. Llegan vacías: no se inventan códigos.
          Sirven para todas las clínicas.
        </p>
        {error ? null : <p className="datos mt-2 text-base font-semibold text-marino-900">{faltan ? `Faltan ${faltan} tablas obligatorias por cargar.` : "Las tablas obligatorias están cargadas."}</p>}
      </div>

      <ImportarRips />

      <section aria-labelledby="estado-tablas" className="rounded-lg border border-linea bg-superficie p-5">
        <h2 id="estado-tablas" className="text-xl font-bold text-marino-900">Estado de las tablas</h2>
        {error ? <p className="mt-3 text-base text-peligro">No pudimos cargar la lista. Actualiza la página.</p> : null}
        <ul className="mt-3 divide-y divide-linea">
          {tablas.map((t) => (
            <li key={t.code} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
              <div className="min-w-0 flex-1 basis-64">
                <p className="text-lg font-bold text-tinta">{t.nombre} <span className="datos text-sm font-normal text-tinta-suave [overflow-wrap:anywhere]">{t.code}</span></p>
                <p className="text-base text-tinta-suave">{t.para_que}{t.obligatoria ? "" : " (opcional)"}</p>
              </div>
              {t.cargada_en ? (
                <p className="datos min-w-0 text-base">{t.cantidad.toLocaleString("es-CO")} códigos · {new Date(t.cargada_en).toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "long", year: "numeric" })}{t.archivo ? <span className="block text-sm text-tinta-suave [overflow-wrap:anywhere]">{t.archivo}</span> : null}</p>
              ) : null}
              {t.cargada_en ? <Badge tone="exito">Cargada</Badge> : <Badge tone={t.obligatoria ? "aviso" : "neutro"}>Falta</Badge>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
