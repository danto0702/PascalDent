import { ArrowRight, Check, ChevronRight, Play } from "lucide-react";
import Link from "next/link";
import { DetallePerfil } from "@/components/admin/elegir-perfil";
import { BuscadorAyuda, PreguntasFrecuentes } from "@/components/ayuda/preguntas-view";
import { Alert } from "@/components/ui/alert";
import { miAyuda } from "@/lib/ayuda/acceso.server";
import { separarPorPantalla, type Guia } from "@/lib/ayuda/guias";

export const metadata = { title: "Ayuda" };

function Lista({ titulo, guias, hechas }: { titulo: string; guias: Guia[]; hechas: readonly string[] }) {
  return (
    <section className="grid gap-2">
      <h3 className="text-lg font-bold text-marino-900">{titulo}</h3>
      <ul className="divide-y divide-linea overflow-hidden rounded-lg border border-linea-fuerte bg-superficie">
        {guias.map((g) => {
          const hecha = hechas.includes(g.id);
          return (
            <li key={g.id}>
              <Link href={`/ayuda/${g.id}`} className="flex min-h-16 items-center gap-3 p-3 no-underline hover:bg-amarillo-50 sm:px-4">
                <span className={`flex size-11 shrink-0 items-center justify-center rounded-lg ${hecha ? "bg-exito-fondo text-exito" : "bg-amarillo-200 text-marino-900"}`}>{hecha ? <Check aria-hidden="true" className="size-6" /> : <Play aria-hidden="true" className="size-5" />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-bold text-marino-900">{g.titulo}{hecha ? <span className="sr-only"> (visto)</span> : null}</span>
                  <span className="block text-base text-tinta-suave">{g.resumen} <span className="datos whitespace-nowrap">{g.pasos.length} pasos.</span></span>
                </span>
                <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-marino-700" />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default async function AyudaPage({ searchParams }: { searchParams: Promise<{ desde?: string | string[] }> }) {
  const { desde } = await searchParams;
  const { acceso, guias, hechas, perfil } = await miAyuda();
  const { deAqui, otras } = separarPorPantalla(guias, typeof desde === "string" ? desde : undefined);
  const vistas = guias.filter((g) => hechas.includes(g.id)).length;
  const siguiente = guias.find((g) => !hechas.includes(g.id));
  const ids = guias.map((g) => g.id);
  return (
    <main className="mx-auto grid max-w-3xl grid-cols-1 gap-6 p-4 lg:p-8">
      <header>
        <h1 className="text-2xl font-bold text-marino-900 sm:text-3xl">¿Qué quieres hacer?</h1>
        <p className="mt-1 text-base text-tinta-suave">Escríbelo con tus palabras o elige un tutorial.</p>
      </header>
      <BuscadorAyuda acceso={acceso} guias={ids}>
        {guias.length === 0 ? <Alert tone="aviso">Tu usuario todavía no tiene tareas con tutorial. Pregúntale al administrador de tu clínica.</Alert> : (
          <section aria-labelledby="tutoriales-t" className="grid gap-4">
            <div className="grid gap-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <h2 id="tutoriales-t" className="text-xl font-bold text-marino-900">Tus tutoriales</h2>
                <p className="datos text-base text-tinta-suave">{vistas === guias.length ? "Ya los viste todos" : `${vistas} de ${guias.length} vistos`}</p>
              </div>
              <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-marino-100"><div className="h-full rounded-full bg-exito" style={{ width: `${(vistas / guias.length) * 100}%` }} /></div>
              {siguiente ? (
                <Link href={`/ayuda/${siguiente.id}`} className="mt-1 flex min-h-14 items-center gap-3 rounded-lg bg-amarillo-400 px-4 py-2 text-lg font-bold text-marino-900 no-underline hover:bg-amarillo-300">
                  <span className="flex-1">{vistas ? "Seguir con" : "Empezar por"}: {siguiente.titulo}</span><ArrowRight aria-hidden="true" className="size-6 shrink-0" />
                </Link>
              ) : null}
            </div>
            {deAqui.length ? <Lista titulo="En la pantalla donde estabas" guias={deAqui} hechas={hechas} /> : null}
            {[...new Set(otras.map((x) => x.bloque))].map((b) => { const g = otras.filter((x) => x.bloque === b); return <Lista key={b} titulo={b} guias={g} hechas={hechas} />; })}
          </section>
        )}
        <PreguntasFrecuentes acceso={acceso} guias={ids} />
        <section aria-label="Conocer PascalDent" className="flex flex-wrap gap-x-6 gap-y-1">
          <Link href="/recorrido?desde=ayuda" className="enlace inline-flex min-h-11 items-center text-base font-semibold">Ver el recorrido de un día</Link>
          <Link href="/inicio?bienvenida=1" className="enlace inline-flex min-h-11 items-center text-base font-semibold">Abrir la bienvenida otra vez</Link>
        </section>
        {perfil ? (
          <details className="rounded-lg border border-linea-fuerte bg-superficie">
            <summary className="flex min-h-14 cursor-pointer items-center px-4 text-lg font-bold text-marino-900">Qué puede hacer tu usuario</summary>
            <div className="grid gap-3 px-4 pb-4">
              <p className="text-base text-tinta-suave">{perfil.resumen} Lo que ves también depende de las funciones que tenga tu clínica.</p>
              <DetallePerfil puede={perfil.puede} noPuede={perfil.noPuede} />
            </div>
          </details>
        ) : null}
      </BuscadorAyuda>
    </main>
  );
}
