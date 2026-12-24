"use client";

import { X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Lugar } from "@/lib/ayuda/preguntas";
import { encontrar, EVENTO_MOSTRAR } from "@/lib/ayuda/senalar";

const FICHA = /^\/pacientes\/[0-9a-f-]{36}$/;
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Caja = { x: number; y: number; w: number; h: number };

/** Atiende «Muéstrame dónde»: abre la pantalla, busca el control real y lo ilumina hasta que la persona toque algo. */
export function Senalador() {
  const router = useRouter();
  const pathname = usePathname();
  const ruta = useRef(pathname);
  const turno = useRef(0);
  const [pendiente, setPendiente] = useState<Lugar | null>(null);
  const [blanco, setBlanco] = useState<HTMLElement | null>(null);
  const [caja, setCaja] = useState<Caja | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const cerrar = useCallback(() => { turno.current++; setPendiente(null); setBlanco(null); setCaja(null); setAviso(null); }, []);

  /** Espera a que aparezca (la pantalla puede estar cargando). Se rinde si la persona pidió otra cosa. */
  const buscar = useCallback(async (mio: number, f: () => HTMLElement | null, ms = 8000) => {
    for (const fin = Date.now() + ms; Date.now() < fin; await espera(150)) {
      if (turno.current !== mio) return null;
      const el = f();
      if (el) return el;
    }
    return null;
  }, []);

  const senalar = useCallback(async (mio: number, l: Lugar) => {
    let el: HTMLElement | null = null;
    if (l.pestana) {
      el = await buscar(mio, () => document.getElementById(`tab-${l.pestana}`) ?? (l.pestana === "consentimientos" ? document.getElementById("tab-historia") : null));
      el?.click();
      // El odontólogo tiene los consentimientos dentro de la historia.
      if (el?.id === "tab-historia" && l.pestana === "consentimientos") (await buscar(mio, () => encontrar("Consentimientos")))?.click();
    }
    if (l.toca) el = await buscar(mio, () => encontrar(l.toca!), 7000);
    if (turno.current !== mio) return;
    if (!el) {
      if (l.toca || l.pestana) setAviso(`Es en esta pantalla, pero ahora no veo «${l.toca ?? "esa pestaña"}». Puede que ya esté hecho o que falte un paso antes.`);
      else if (l.pista) setAviso(l.pista);
      return;
    }
    el.scrollIntoView({ block: "center", inline: "center" });
    el.focus({ preventScroll: true });
    setBlanco(el);
  }, [buscar]);

  useEffect(() => {
    const alPedir = (e: Event) => {
      const l = (e as CustomEvent<Lugar>).detail;
      cerrar();
      const mio = turno.current;
      if (l.ruta === "ficha" && !FICHA.test(ruta.current)) {
        setPendiente(l);
        if (ruta.current !== "/pacientes") router.push("/pacientes");
        return;
      }
      if (l.ruta !== "ficha") {
        const [camino, consulta] = l.ruta.split("?");
        if (ruta.current !== camino || (consulta && window.location.search !== `?${consulta}`)) router.push(l.ruta);
        void (async () => {
          for (let n = 0; n < 60 && ruta.current !== camino; n++) await espera(150);
          await espera(150);
          if (turno.current === mio) await senalar(mio, l);
        })();
        return;
      }
      void senalar(mio, l);
    };
    window.addEventListener(EVENTO_MOSTRAR, alPedir);
    return () => window.removeEventListener(EVENTO_MOSTRAR, alPedir);
  }, [cerrar, router, senalar]);

  // Al abrir un paciente se retoma lo pendiente; si se va a otra parte, se olvida.
  useEffect(() => {
    const antes = ruta.current;
    ruta.current = pathname;
    if (!pendiente || antes === pathname) return;
    const t = setTimeout(() => {
      if (FICHA.test(pathname)) { const l = pendiente; setPendiente(null); void senalar(turno.current, l); }
      else if (!pathname.startsWith("/pacientes")) cerrar();
    }, 0);
    return () => clearTimeout(t);
  }, [pathname, pendiente, senalar, cerrar]);

  // La luz sigue al control mientras la pantalla se mueve, y se apaga con el primer toque o con Escape.
  useEffect(() => {
    if (!blanco) return;
    let cuadro = 0;
    let previa = "";
    const seguir = () => {
      const r = blanco.getBoundingClientRect();
      if (!blanco.isConnected || r.width === 0) return cerrar();
      const firma = `${r.x},${r.y},${r.width},${r.height}`;
      if (firma !== previa) { previa = firma; setCaja({ x: r.x, y: r.y, w: r.width, h: r.height }); }
      cuadro = requestAnimationFrame(seguir);
    };
    cuadro = requestAnimationFrame(seguir);
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape" || e.key === "Enter" || e.key === " ") cerrar(); };
    const reloj = setTimeout(cerrar, 15_000);
    window.addEventListener("pointerdown", cerrar, true);
    window.addEventListener("keydown", tecla, true);
    return () => { cancelAnimationFrame(cuadro); clearTimeout(reloj); window.removeEventListener("pointerdown", cerrar, true); window.removeEventListener("keydown", tecla, true); };
  }, [blanco, cerrar]);

  const texto = pendiente ? "Abre un paciente y te muestro dónde." : aviso;
  const arriba = caja !== null && caja.y > 130;
  return (
    <div data-flor="" className="print:hidden">
      <p aria-live="polite" className="sr-only">{caja ? "Es aquí. El control quedó seleccionado." : ""}</p>
      {caja ? (
        <>
          <span aria-hidden="true" className="foco-guia foco-real" style={{ left: caja.x - 6, top: caja.y - 6, width: caja.w + 12, height: caja.h + 12 }} />
          <span aria-hidden="true" className="foco-real rounded-lg bg-marino-900 px-3 py-1.5 text-base font-bold text-white shadow-lg" style={{ top: arriba ? caja.y - 52 : caja.y + caja.h + 16, left: `clamp(8px, ${caja.x + caja.w / 2 - 38}px, calc(100vw - 92px))` }}>Es aquí</span>
        </>
      ) : null}
      {texto ? (
        <div role="status" className="superficie-marino fixed inset-x-4 bottom-38 z-[56] mx-auto flex max-w-xl items-center gap-2 rounded-lg bg-marino-900 py-2 pr-2 pl-4 text-white shadow-lg lg:bottom-6">
          <p className="flex-1 text-base font-semibold">{texto}</p>
          <button type="button" onClick={cerrar} aria-label="Cerrar aviso" className="flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-white/10"><X aria-hidden="true" className="size-5" /></button>
        </div>
      ) : null}
    </div>
  );
}
