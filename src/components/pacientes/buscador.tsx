"use client";

import { Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Spinner } from "@/components/ui/spinner";
import type { FiltroEstado } from "@/lib/pacientes/tipos";

/** Buscador grande: actualiza la lista mientras se escribe (con una pausa breve) o al pulsar Enter. */
export function Buscador({ valorInicial, estado }: { valorInicial: string; estado: FiltroEstado }) {
  const router = useRouter();
  const [valor, setValor] = useState(valorInicial);
  const [pendiente, empezar] = useTransition();
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => void (temporizador.current && clearTimeout(temporizador.current)), []);

  function ir(texto: string) {
    const params = new URLSearchParams();
    if (texto.trim()) params.set("q", texto.trim());
    if (estado !== "activo") params.set("estado", estado);
    empezar(() => router.replace(`/pacientes${params.size ? `?${params}` : ""}`));
  }
  function cambiar(texto: string) {
    setValor(texto);
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => ir(texto), 350);
  }

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (temporizador.current) clearTimeout(temporizador.current);
        ir(valor);
      }}
    >
      <label htmlFor="buscar-paciente" className="sr-only">Buscar paciente por nombre, documento o teléfono</label>
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-6 -translate-y-1/2 text-marino-700" />
        <input
          id="buscar-paciente"
          type="search"
          value={valor}
          onChange={(e) => cambiar(e.target.value)}
          placeholder="Nombre, cédula o celular"
          autoComplete="off"
          enterKeyHint="search"
          className="min-h-14 w-full rounded-lg border border-linea-fuerte bg-superficie py-3 pl-13 pr-14 text-lg text-tinta shadow-sm placeholder:text-tinta-suave hover:border-marino-400"
        />
        <div className="absolute inset-y-0 right-2 flex items-center gap-1">
          {pendiente ? <Spinner label="Buscando" className="text-marino-700" /> : null}
          {valor ? (
            <button type="button" aria-label="Borrar búsqueda" onClick={() => { setValor(""); ir(""); }} className="flex size-11 items-center justify-center rounded-lg text-marino-800 hover:bg-marino-50">
              <X aria-hidden="true" className="size-5" />
            </button>
          ) : null}
        </div>
      </div>
    </form>
  );
}
