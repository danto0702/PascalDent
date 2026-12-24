import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requirePlatformAdmin } from "@/lib/auth.server";
import { PREGUNTAS } from "@/lib/ayuda/preguntas";
import { revisarDudas } from "./actions";

export const metadata = { title: "Dudas de los usuarios" };

interface Fila { id: string; rol: string | null; pantalla: string; texto: string; motivo: string; respuesta: string | null; created_at: string }
const FECHA = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeZone: "America/Bogota" });

/** Lo que la gente preguntó y Pascalia no supo, o respondió sin que sirviera. Las iguales se juntan. */
export default async function DudasPage() {
  const { supabase } = await requirePlatformAdmin();
  const { data, error } = await supabase.from("help_questions").select("id, rol, pantalla, texto, motivo, respuesta, created_at").is("revisada_en", null).order("created_at", { ascending: false }).limit(500);
  const grupos = new Map<string, Fila[]>();
  for (const f of (data ?? []) as Fila[]) {
    const clave = `${f.motivo}|${f.respuesta ?? ""}|${f.texto.toLowerCase().normalize("NFD").replace(/[^a-z0-9 ]/g, "").trim()}`;
    grupos.set(clave, [...(grupos.get(clave) ?? []), f]);
  }
  const lista = [...grupos.values()].sort((a, b) => b.length - a.length);
  return (
    <div className="grid gap-6">
      <header>
        <h1 className="text-3xl font-bold text-marino-900">Dudas de los usuarios</h1>
        <p className="mt-1 max-w-[68ch] text-base text-tinta-suave">Lo que le preguntaron a Pascalia y no supo responder, o no les sirvió. Sirve para decidir qué respuesta o tutorial agregar.</p>
      </header>
      {error ? <p className="text-base">No pudimos cargar las dudas. Actualiza la página.</p> : lista.length === 0 ? <p className="text-lg text-tinta">No hay dudas pendientes.</p> : (
        <ul className="divide-y divide-linea overflow-hidden rounded-lg border border-linea-fuerte bg-superficie">
          {lista.map((g) => {
            const f = g[0];
            const dada = PREGUNTAS.find((q) => q.id === f.respuesta);
            return (
              <li key={f.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-64 flex-1">
                  <p className="text-lg font-bold text-marino-900">{f.texto}</p>
                  <p className="datos text-base text-tinta-suave">{g.length === 1 ? "1 vez" : `${g.length} veces`}, la última el {FECHA.format(new Date(f.created_at))}. En {[...new Set(g.map((x) => x.pantalla))].slice(0, 3).join(", ")}. {[...new Set(g.map((x) => x.rol).filter(Boolean))].join(", ")}</p>
                  {dada ? <p className="text-base text-tinta">Pascalia respondió: {dada.p}</p> : null}
                </div>
                <Badge tone="aviso">{f.motivo === "no_sirvio" ? "No le sirvió" : "Sin respuesta"}</Badge>
                <form action={revisarDudas}>{g.map((x) => <input key={x.id} type="hidden" name="id" value={x.id} />)}<Button type="submit" variant="secundario">Marcar revisada</Button></form>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
