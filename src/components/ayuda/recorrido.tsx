"use client";

import { ArrowLeft, ArrowRight, Maximize, MessageCircle } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ESCENAS, zonaDe } from "@/lib/ayuda/guias";
import { cn } from "@/lib/cn";
import { Captura } from "./captura";

const WHATSAPP = "https://wa.me/573123885012?text=" + encodeURIComponent("Hola, vi el recorrido de PascalDent y quiero conocerlo.");
const FIN = ESCENAS.length + 1; // 0 = portada, 1…n = escenas, FIN = cierre
const amarillo = "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-amarillo-400 px-6 text-lg font-bold text-marino-900 no-underline hover:bg-amarillo-300";
const claro = "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-marino-300 px-5 text-lg font-semibold text-white no-underline hover:bg-white/10 disabled:opacity-40";

/** Presentación pública: un día en una clínica inventada. Se maneja con botones, flechas del teclado o la barra de horas. */
export function Recorrido({ volver }: { /** Quien ya es usuario vuelve a la aplicación; no se le invita a comprar. */ volver?: "/inicio" | "/ayuda" }) {
  const [i, setI] = useState(0);
  const titulo = useRef<HTMLHeadingElement>(null);
  const horas = useRef<HTMLOListElement>(null);
  const ir = useCallback((n: number) => setI(Math.max(0, Math.min(FIN, n))), []);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") setI((n) => Math.min(FIN, n + 1));
      else if (e.key === "ArrowLeft" || e.key === "PageUp") setI((n) => Math.max(0, n - 1));
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  useEffect(() => {
    if (i === 0) return;
    titulo.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
    const b = horas.current?.querySelector<HTMLElement>("[aria-current]");
    if (b && horas.current) horas.current.scrollTo({ left: b.offsetLeft - horas.current.clientWidth / 2 + b.offsetWidth / 2 });
  }, [i]);

  const e = ESCENAS[i - 1];
  // El celular se pone del lado contrario a lo señalado, para no taparlo.
  const zona = e ? zonaDe(e.captura, "d") : null;
  const aLaIzquierda = zona !== null && zona[0] > 50;
  const proxima = ESCENAS[i]?.captura;

  return (
    <div className="superficie-marino flex min-h-dvh flex-col bg-marino-900 text-white">
      <header className="flex items-center gap-3 px-4 py-3 lg:px-10">
        <Image src="/brand/logo-app.png" alt="" width={44} height={44} priority className="size-11 rounded-[10px]" />
        <span className="flex-1 text-xl font-bold">PascalDent</span>
        <button type="button" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())} className="hidden min-h-11 items-center gap-2 rounded-lg px-3 text-base font-semibold hover:bg-white/10 lg:flex"><Maximize aria-hidden="true" className="size-5" />Pantalla completa</button>
        <Link href={volver ?? "/login"} className="flex min-h-11 items-center rounded-lg px-3 text-base font-semibold text-white no-underline hover:bg-white/10">{volver ? "Salir" : "Entrar"}</Link>
      </header>

      <main className="flex flex-1 items-center px-4 py-4 lg:px-10">
        {e ? (
          <div className="mx-auto grid w-full max-w-[1400px] grid-cols-1 items-center gap-6 lg:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)] lg:gap-14">
            <div>
              <p className="datos text-3xl font-bold text-amarillo-400">{e.hora}</p>
              <p className="text-lg text-marino-100">{e.quien}</p>
              <h1 ref={titulo} tabIndex={-1} style={{ outline: "none", boxShadow: "none" }} className="mt-3 text-3xl leading-tight font-bold text-balance lg:text-[2.75rem]">{e.titulo}</h1>
              <p className="mt-3 text-lg text-marino-50 lg:text-xl">{e.texto}</p>
            </div>
            {/* El computador y el celular muestran la misma tarea: son la misma aplicación. */}
            <div className={cn("relative max-lg:hidden lg:pb-10", aLaIzquierda ? "lg:pl-16" : "lg:pr-16")} style={{ maxWidth: "calc((100dvh - 15rem) * 1.6 + 4rem)" }}>
              <Captura id={e.captura} tipo="d" prioridad alt={`PascalDent en el computador: ${e.titulo}`} className="border-marino-700" />
              <div className={cn("absolute bottom-0 w-[22%]", aLaIzquierda ? "left-0" : "right-0")}><Captura id={e.captura} tipo="m" prioridad senalar={false} alt="La misma tarea en el celular" className="border-4 border-marino-950" /></div>
            </div>
            <Captura id={e.captura} tipo="m" alt={`PascalDent en el celular: ${e.titulo}`} className="mx-auto w-full max-w-72 border-4 border-marino-950 lg:hidden" />
            {proxima ? <div hidden><link rel="prefetch" as="image" href={`/ayuda/${proxima}-d.webp`} /></div> : null}
          </div>
        ) : i === 0 ? (
          <div className="mx-auto grid w-full max-w-[1400px] grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(22rem,34rem)_minmax(0,1fr)] lg:gap-14">
            <div>
              <h1 className="text-[2.5rem] leading-[1.08] font-bold text-balance lg:text-[4rem]">Un día en tu consultorio, de la primera cita al cierre de caja</h1>
              <p className="mt-5 max-w-[34ch] text-xl text-marino-50">Acompaña a una clínica inventada y mira cómo se trabaja con PascalDent.</p>
              <button type="button" onClick={() => ir(1)} className={cn(amarillo, "mt-7")}>Empezar el día<ArrowRight aria-hidden="true" className="size-5" /></button>
              <p className="mt-4 text-base text-marino-100">{ESCENAS.length} momentos.<span className="max-lg:hidden"> También puedes usar las flechas del teclado.</span></p>
            </div>
            <Captura id="agenda" tipo="d" senalar={false} prioridad alt="La agenda del día en PascalDent" className="border-marino-700 max-lg:hidden" />
            <Captura id="agenda" tipo="m" senalar={false} alt="La agenda del día en el celular" className="mx-auto w-full max-w-64 border-4 border-marino-950 lg:hidden" />
          </div>
        ) : (
          <div className="mx-auto w-full max-w-4xl">
            <h1 ref={titulo} tabIndex={-1} style={{ outline: "none", boxShadow: "none" }} className="text-[2.5rem] leading-[1.08] font-bold text-balance lg:text-[4rem]">{volver ? "Así es un día con PascalDent" : "Mañana puede ser así en tu consultorio"}</h1>
            <ul className="mt-7 grid gap-3 text-xl text-marino-50">
              <li><strong className="text-white">Solo lo que usas.</strong> Las funciones que no necesitas se apagan y no estorban.</li>
              <li><strong className="text-white">Computador y celular.</strong> Funciona en el navegador y se puede instalar.</li>
              <li><strong className="text-white">Pensado para Colombia.</strong> CUPS, CIE-10, RIPS e historia clínica que no se borra.</li>
              <li><strong className="text-white">Con guías adentro.</strong> Cada tarea se explica paso a paso, donde se necesita.</li>
            </ul>
            <div className="mt-9 flex flex-wrap gap-3">
              {volver ? <Link href="/ayuda/empezar" prefetch={false} className={amarillo}>Aprender lo básico<ArrowRight aria-hidden="true" className="size-5" /></Link> : <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className={amarillo}><MessageCircle aria-hidden="true" className="size-5" />Escríbenos al 312 388 5012</a>}
              <button type="button" onClick={() => ir(0)} className={claro}>Ver de nuevo</button>
              {volver ? <Link href={volver} className={claro}>{volver === "/inicio" ? "Ir a Inicio" : "Volver a Ayuda"}</Link> : null}
            </div>
          </div>
        )}
      </main>

      {i > 0 ? (
        <nav aria-label="Momentos del día" className="sticky bottom-0 flex items-center gap-2 border-t border-marino-700 bg-marino-900 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:px-10">
          <button type="button" onClick={() => ir(i - 1)} aria-label="Anterior" className={cn(claro, "px-4")}><ArrowLeft aria-hidden="true" className="size-5" /></button>
          <ol ref={horas} className="relative flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] lg:justify-center">
            {ESCENAS.map((x, n) => (
              <li key={x.hora}><button type="button" onClick={() => ir(n + 1)} aria-current={n + 1 === i ? "step" : undefined} aria-label={`${x.hora}: ${x.titulo}`} className={cn("datos min-h-11 rounded-lg px-3 text-base font-semibold", n + 1 === i ? "bg-white text-marino-900" : "text-marino-100 hover:bg-white/10")}>{x.hora}</button></li>
            ))}
          </ol>
          {i < FIN ? <button type="button" onClick={() => ir(i + 1)} className={cn(amarillo, "px-4 lg:px-6")}><span className="max-sm:sr-only">Siguiente</span><ArrowRight aria-hidden="true" className="size-5" /></button> : null}
        </nav>
      ) : null}
      <p className="px-4 pb-3 text-center text-sm text-marino-100">La clínica, las personas y los valores son inventados. Las pantallas son de la aplicación real.</p>
    </div>
  );
}
