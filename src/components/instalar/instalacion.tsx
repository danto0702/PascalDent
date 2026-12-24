"use client";

import { Check, ChevronDown, Download, X } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";
import { detectar, PASOS, type Equipo, type Guia } from "@/lib/instalar";

interface AvisoNavegador extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

// El navegador avisa una sola vez que se puede instalar: se guarda aquí para usarlo cuando la persona toque el botón.
let aviso: AvisoNavegador | null = null;
let recien = false;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());
if (typeof window !== "undefined") {
  aviso = (window as Window & { __pdInstalar?: AvisoNavegador }).__pdInstalar ?? null; // Lo guardó el script de layout.tsx.
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); aviso = e as AvisoNavegador; avisar(); });
  window.addEventListener("appinstalled", () => { aviso = null; recien = true; avisar(); });
}
const suscribir = (f: () => void) => { oyentes.add(f); return () => void oyentes.delete(f); };
const suelta = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const leer = (): Equipo | "recien" => (recien ? "recien" : detectar({ ua: navigator.userAgent, toques: navigator.maxTouchPoints, suelta: suelta(), aviso: aviso !== null }));

/** null mientras no se sabe (en el servidor). */
export const useEquipo = () => useSyncExternalStore<Equipo | "recien" | null>(suscribir, leer, () => null);

async function instalar() {
  const a = aviso;
  if (!a) return;
  aviso = null; // El navegador solo deja usarlo una vez.
  await a.prompt();
  await a.userChoice.catch(() => undefined);
  avisar();
}

/** Instala de una vez si el navegador lo permite; si no, lleva a los pasos. Sin JavaScript también funciona, porque es un enlace. */
export function BotonInstalar({ className, texto = "Descargar la aplicación", icono = true }: { className?: string; texto?: string; icono?: boolean }) {
  const equipo = useEquipo();
  if (equipo === "instalada") return null;
  if (equipo === "recien") return <span role="status" className={cn(className, "pointer-events-none")}><Check aria-hidden="true" className="size-5" />Instalada</span>;
  return (
    <Link href="/instalar" className={className} onClick={(e) => { if (aviso) { e.preventDefault(); void instalar(); } }}>
      {icono ? <Download aria-hidden="true" className="size-5 shrink-0" /> : null}{texto}
    </Link>
  );
}

const ORDEN: readonly Guia[] = ["android", "ios", "escritorio", "mac", "integrado"];
function Lista({ g }: { g: Guia }) {
  return (
    <ol className="grid gap-3">
      {PASOS[g].pasos.map((p, i) => (
        <li key={p} className="flex gap-3 text-lg text-tinta"><span aria-hidden="true" className="datos flex size-9 shrink-0 items-center justify-center rounded-full bg-marino-900 text-base font-bold text-white">{i + 1}</span><span className="pt-1">{p}</span></li>
      ))}
    </ol>
  );
}

/** Pasos del equipo desde el que se mira, y los demás debajo. */
export function PasosInstalar() {
  const equipo = useEquipo();
  const mio = ORDEN.find((g) => g === equipo);
  return (
    <div className="grid gap-6">
      {equipo === "instalada" || equipo === "recien" ? (
        <p role="status" className="flex items-start gap-3 rounded-lg border border-exito-borde bg-exito-fondo p-4 text-lg font-semibold text-exito"><Check aria-hidden="true" className="mt-0.5 size-6 shrink-0" />{equipo === "recien" ? "Listo, ya quedó instalada. Búscala con el ícono de la muela amarilla." : "Ya la tienes instalada: la estás usando en este momento."}</p>
      ) : null}
      {equipo === "directo" ? <BotonInstalar className="inline-flex min-h-14 items-center justify-center gap-2 justify-self-start rounded-lg border border-amarillo-500 bg-amarillo-400 px-7 text-xl font-bold text-marino-900 no-underline hover:bg-amarillo-300" texto="Instalar en este equipo" /> : null}
      {equipo === "otro" ? <p className="rounded-lg border border-aviso-borde bg-aviso-fondo p-4 text-lg text-aviso">Este navegador no instala aplicaciones. Abre pascaldent.pascalia.lat/instalar en Chrome, Edge o Safari.</p> : null}
      {mio ? <section aria-labelledby="mi-equipo" className="grid gap-4"><h2 id="mi-equipo" className="text-2xl font-bold text-marino-900">{PASOS[mio].titulo}</h2><Lista g={mio} /></section> : null}
      <section aria-label="Otros equipos" className="grid gap-3">
        <h2 className="text-xl font-bold text-marino-900">{mio ? "En otros equipos" : "Paso a paso en cada equipo"}</h2>
        <div className="divide-y divide-linea overflow-hidden rounded-lg border border-linea-fuerte bg-superficie">
          {ORDEN.filter((g) => g !== mio).map((g) => (
            <details key={g} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 text-lg font-semibold text-marino-900 hover:bg-amarillo-50 [&::-webkit-details-marker]:hidden">{PASOS[g].titulo}<ChevronDown aria-hidden="true" className="size-6 shrink-0 group-open:rotate-180" /></summary>
              <div className="px-4 pt-1 pb-5"><Lista g={g} /></div>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}

const DESPUES = "pascaldent-instalar-despues";
const DIAS = 30 * 86_400_000;
const pospuesto = () => { try { return Date.now() - Number(localStorage.getItem(DESPUES) ?? 0) < DIAS; } catch { return true; } };

/** En Inicio: invita a instalarla. «Ahora no» la guarda por 30 días. */
export function AvisoInstalar() {
  const equipo = useEquipo();
  const guardado = useSyncExternalStore(suscribir, pospuesto, () => true);
  const [cerrado, setCerrado] = useState(false);
  if (guardado || cerrado || equipo === null || equipo === "instalada" || equipo === "otro") return null;
  const cerrar = () => { try { localStorage.setItem(DESPUES, String(Date.now())); } catch { /* se cierra por esta vez */ } setCerrado(true); };
  return (
    <section aria-label="Descargar la aplicación" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-amarillo-100 py-3 pr-2 pl-4 print:hidden">
      <p className="min-w-0 flex-1 basis-56 text-base text-tinta"><strong className="block text-lg text-marino-900">{equipo === "recien" ? "¡Listo! Ya quedó instalada" : "Ten PascalDent a un toque"}</strong>{equipo === "recien" ? "Ábrela con el ícono de la muela amarilla." : "Instálala en este equipo y ábrela con su propio ícono."}</p>
      <div className="flex items-center gap-1">
        {equipo === "recien" ? null : <BotonInstalar texto="Descargar" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-marino-900 bg-superficie px-4 text-base font-semibold text-marino-900 no-underline hover:bg-marino-50" />}
        <button type="button" onClick={cerrar} aria-label="Ahora no" title="Ahora no" className="flex size-11 items-center justify-center rounded-lg text-marino-900 hover:bg-amarillo-200"><X aria-hidden="true" className="size-5" /></button>
      </div>
    </section>
  );
}
