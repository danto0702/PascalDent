import { ChevronRight, Play } from "lucide-react";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { DetallePerfil } from "@/components/admin/elegir-perfil";
import { miPerfil, misGuias } from "@/lib/ayuda/acceso.server";
import { separarPorPantalla, type Guia } from "@/lib/ayuda/guias";

export const metadata = { title: "Ayuda" };

function Lista({ titulo, guias }: { titulo: string; guias: Guia[] }) {
  return (
    <section className="grid gap-2">
      <h2 className="text-xl font-bold text-marino-900">{titulo}</h2>
      <ul className="divide-y divide-linea overflow-hidden rounded-lg border border-linea-fuerte bg-superficie">
        {guias.map((g) => (
          <li key={g.id}>
            <Link href={`/ayuda/${g.id}`} className="flex min-h-16 items-center gap-3 p-3 no-underline hover:bg-amarillo-50 sm:px-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-amarillo-200 text-marino-900"><Play aria-hidden="true" className="size-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-bold text-marino-900">{g.titulo}</span>
                <span className="block text-base text-tinta-suave">{g.resumen} <span className="datos whitespace-nowrap">{g.pasos.length} pasos.</span></span>
              </span>
              <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-marino-700" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function AyudaPage({ searchParams }: { searchParams: Promise<{ desde?: string | string[] }> }) {
  const { desde } = await searchParams;
  const [guias, perfil] = await Promise.all([misGuias(), miPerfil()]);
  const { deAqui, otras } = separarPorPantalla(guias, typeof desde === "string" ? desde : undefined);
  return (
    <main className="mx-auto grid max-w-3xl grid-cols-1 gap-6 p-4 lg:p-8">
      <header>
        <h1 className="text-2xl font-bold text-marino-900 sm:text-3xl">¿Qué quieres hacer?</h1>
        <p className="mt-1 text-base text-tinta-suave">Elige una tarea y te mostramos dónde tocar, paso a paso.</p>
      </header>
      {guias.length === 0 ? <Alert tone="aviso">Tu usuario todavía no tiene tareas con guía. Pregúntale al administrador de tu clínica.</Alert> : null}
      {deAqui.length ? <Lista titulo="En la pantalla donde estabas" guias={deAqui} /> : null}
      {otras.length ? <Lista titulo={deAqui.length ? "Otras tareas" : "Tus tareas"} guias={otras} /> : null}
      {perfil ? (
        <details className="rounded-lg border border-linea-fuerte bg-superficie">
          <summary className="flex min-h-14 cursor-pointer items-center px-4 text-lg font-bold text-marino-900">Qué puede hacer tu usuario</summary>
          <div className="grid gap-3 px-4 pb-4">
            <p className="text-base text-tinta-suave">{perfil.resumen} Lo que ves también depende de las funciones que tenga tu clínica.</p>
            <DetallePerfil puede={perfil.puede} noPuede={perfil.noPuede} />
          </div>
        </details>
      ) : null}
    </main>
  );
}
