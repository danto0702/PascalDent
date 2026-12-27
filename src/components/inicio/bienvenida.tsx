"use client";

import { ChevronRight, GraduationCap, MonitorPlay, Rocket, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Flor } from "@/components/ayuda/flor";
import { faltaBienvenida, recordarBienvenida } from "@/lib/ayuda/bienvenida";

const sinCambios = () => () => {};
const fila = "flex min-h-18 w-full items-center gap-3 rounded-lg border border-linea-fuerte bg-superficie p-3 text-left no-underline hover:border-marino-400 hover:bg-marino-50";

function Contenido({ icono: Icono, titulo, children }: { icono: typeof Rocket; titulo: string; children: React.ReactNode }) {
  return (
    <>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-amarillo-200 text-marino-900"><Icono aria-hidden="true" className="size-6" /></span>
      <span className="min-w-0 flex-1"><span className="block text-lg leading-snug font-bold text-marino-900">{titulo}</span><span className="block text-base text-tinta-suave">{children}</span></span>
      <ChevronRight aria-hidden="true" className="hidden size-6 shrink-0 text-marino-700 sm:block" />
    </>
  );
}

/** Se abre sola la primera vez que un usuario entra en un equipo. `pedida` = la abrió desde Ayuda. */
export function Bienvenida({ usuario, nombre, pedida }: { usuario: string; nombre: string; pedida: boolean }) {
  const falta = useSyncExternalStore(sinCambios, () => faltaBienvenida(usuario), () => false);
  const [cerrada, setCerrada] = useState(false);
  const visible = (falta || pedida) && !cerrada;
  const caja = useRef<HTMLDialogElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const router = useRouter();

  useEffect(() => {
    const d = caja.current;
    if (visible && d && !d.open) { d.showModal(); titulo.current?.focus(); }
  }, [visible]);

  if (!visible) return null;
  const listo = () => recordarBienvenida(usuario);
  const cerrar = () => { listo(); setCerrada(true); if (pedida) router.replace("/inicio", { scroll: false }); };
  return (
    <dialog ref={caja} aria-labelledby="bv-t" onCancel={(e) => { e.preventDefault(); cerrar(); }}
      className="m-auto max-h-[94dvh] w-[min(32rem,calc(100vw-1.5rem))] overflow-y-auto rounded-xl border border-linea-fuerte bg-hueso p-0 text-tinta shadow-lg backdrop:bg-marino-950/60">
      <div className="superficie-marino relative flex items-center gap-3 bg-marino-900 py-3 pr-12 pl-3 sm:py-4 sm:pl-4 text-white">
        <Flor pose="saluda" className="size-16 shrink-0 sm:size-20" />
        <div className="min-w-0">
          <h2 id="bv-t" ref={titulo} tabIndex={-1} style={{ outline: "none", boxShadow: "none" }} className="text-xl leading-tight font-bold sm:text-2xl">{nombre ? `Hola, ${nombre}` : "Hola"}</h2>
          <p className="mt-1 text-base leading-snug text-marino-50 sm:text-lg">Soy Pascalia. Te ayudo a conocer PascalDent.</p>
        </div>
        <button type="button" onClick={cerrar} aria-label="Cerrar la bienvenida" className="absolute top-1.5 right-1.5 flex size-11 items-center justify-center rounded-lg hover:bg-white/10"><X aria-hidden="true" className="size-6" /></button>
      </div>
      <div className="grid gap-3 p-4">
        <p className="text-lg font-semibold text-marino-900">¿Cómo quieres empezar?</p>
        <Link href="/recorrido?desde=inicio" onClick={listo} className={fila}><Contenido icono={MonitorPlay} titulo="Ver el recorrido">Un día en un consultorio.</Contenido></Link>
        {/* Es una ruta que redirige: sin precarga, para que se calcule al tocar. */}
        <Link href="/ayuda/empezar" prefetch={false} onClick={listo} className={fila}><Contenido icono={GraduationCap} titulo="Aprender lo básico de mi trabajo">Un tutorial corto, paso a paso.</Contenido></Link>
        <button type="button" onClick={cerrar} className={fila}><Contenido icono={Rocket} titulo="Empezar ya">Si tienes dudas, tócame: siempre estoy abajo, en una esquina.</Contenido></button>
        <p className="text-base text-tinta-suave">Todo esto queda guardado en «Ayuda».</p>
      </div>
    </dialog>
  );
}
