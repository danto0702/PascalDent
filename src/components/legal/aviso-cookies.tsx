"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

const CLAVE = "pascaldent-aviso-cookies";
const PUBLICAS = /^\/($|(login|recuperar|restablecer|legal|instalar)(\/|$))/;
const sinCambios = () => () => {};

function yaVisto(): boolean {
  try { return window.localStorage.getItem(CLAVE) !== null; } catch { return false; }
}

/** Solo hay cookies necesarias, así que el aviso informa: no hay nada opcional que aceptar o rechazar. No tapa el contenido (ocupa su espacio). */
export function AvisoCookies() {
  const ruta = usePathname();
  const visto = useSyncExternalStore(sinCambios, yaVisto, () => true);
  const [cerrado, setCerrado] = useState(false);
  if (visto || cerrado || !PUBLICAS.test(ruta)) return null;

  function cerrar() {
    try { window.localStorage.setItem(CLAVE, new Date().toISOString()); } catch { /* sin almacenamiento: se cierra por esta vez */ }
    setCerrado(true);
  }

  return (
    <section aria-label="Aviso de cookies" className="sticky bottom-0 z-20 border-t border-linea-fuerte bg-superficie print:hidden">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3">
        <p className="min-w-0 flex-1 basis-72 text-base text-tinta">Usamos solo las cookies necesarias para que puedas entrar. No hay publicidad ni seguimiento. <Link href="/legal/cookies" className="enlace">Ver más</Link></p>
        <Button onClick={cerrar}>Entendido</Button>
      </div>
    </section>
  );
}
