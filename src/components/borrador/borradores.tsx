"use client";

import { PencilLine } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { borrar, borrarTodos, destino, escuchar, guardar, leer, pendientes, type Borrador } from "@/lib/borrador";

const Usuario = createContext("");

function usePendientes(): string[] {
  const usuario = useContext(Usuario);
  const texto = useSyncExternalStore(escuchar, () => pendientes(usuario), () => "");
  return texto ? texto.split("|") : [];
}

/** Envuelve la app: sabe de quién son los borradores, descarta los de otra persona y avisa antes de cerrar la ventana. */
export function ProveedorBorradores({ usuario, children }: { usuario: string; children: React.ReactNode }) {
  useEffect(() => { borrarTodos(usuario); }, [usuario]);
  return <Usuario.Provider value={usuario}><AvisoAlCerrar />{children}</Usuario.Provider>;
}

function AvisoAlCerrar() {
  const hay = usePendientes().length > 0;
  useEffect(() => {
    if (!hay) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [hay]);
  return null;
}

/** Franja en las demás pantallas: recuerda lo que quedó a medias y lleva de vuelta. */
export function FranjaBorradores() {
  const ruta = usePathname();
  const otros = usePendientes().map(destino).filter((d): d is NonNullable<typeof d> => !!d && d.ruta !== ruta);
  if (!otros.length) return null;
  return (
    <div className="px-4 pt-4 lg:px-8 print:hidden">
      <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-aviso-borde bg-aviso-fondo px-4 py-1.5 text-base text-aviso">
        <span className="flex items-center gap-2 font-semibold"><PencilLine aria-hidden="true" className="size-5 shrink-0" />Dejaste sin guardar:</span>
        {otros.map((d) => <Link key={d.href + d.nombre} href={d.href} className="inline-flex min-h-11 items-center font-bold text-marino-900 underline underline-offset-4">Seguir con {d.nombre}</Link>)}
      </div>
    </div>
  );
}

/** ¿Hay algo a medias en alguna de estas claves? */
export function useTieneBorrador(...claves: string[]) {
  const hay = usePendientes();
  return claves.some((c) => hay.includes(c));
}

export function SinGuardar() {
  return <span className="ml-2 rounded-md bg-aviso-fondo px-1.5 py-0.5 text-sm font-semibold text-aviso">Sin guardar</span>;
}

/** Lo que quedó escrito la última vez. Se lee una sola vez, al abrir el formulario. */
export function useRecuperado<T>(clave: string): Borrador<T> | null {
  const usuario = useContext(Usuario);
  return useState(() => leer<T>(usuario, clave))[0];
}

/** Guarda cada cambio mientras haya algo escrito. Devuelve cómo borrarlo (al guardar, cancelar o descartar). */
export function useGuardarBorrador(clave: string, valor: unknown, hay: boolean, base = "") {
  const usuario = useContext(Usuario);
  const texto = hay ? JSON.stringify(valor) : null;
  // Solo borra lo que este formulario escribió: otro que se abra vacío no puede llevarse un borrador ajeno.
  const escribio = useRef(false);
  useEffect(() => {
    if (texto !== null) escribio.current = guardar(usuario, clave, JSON.parse(texto), base);
    else if (escribio.current) borrar(usuario, clave);
  }, [usuario, clave, texto, base]);
  return useCallback(() => borrar(usuario, clave), [usuario, clave]);
}

/** Cancelar con algo escrito pide confirmación: es la única salida que sí borra. */
export const confirmarDescarte = (hay: boolean) => !hay || window.confirm("Vas a borrar lo que escribiste y no has guardado. ¿Lo borramos?");

export function AvisoRecuperado({ onDescartar, cambio }: { onDescartar: () => void; /** Mientras tanto alguien guardó otra versión. */ cambio?: boolean }) {
  const [visible, setVisible] = useState(true);
  if (!visible) return null;
  return (
    <Alert tone={cambio ? "aviso" : "info"} title="Recuperamos lo que estabas escribiendo">
      <p>{cambio ? "Ojo: después de escribirlo se guardó otra versión. Compáralas antes de guardar esta." : "Todavía no está guardado. Revísalo y guárdalo."}</p>
      <Button variant="secundario" className="mt-2" onClick={() => { if (!confirmarDescarte(true)) return; setVisible(false); onDescartar(); }}>Borrar y empezar de nuevo</Button>
    </Alert>
  );
}

const sinCambios = () => () => {};
/** false en el servidor y al hidratar; true después. Para no leer el borrador antes de tiempo. */
export function useEnNavegador() {
  return useSyncExternalStore(sinCambios, () => true, () => false);
}
