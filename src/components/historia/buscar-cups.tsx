"use client";

import { X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { buscarCups } from "@/app/(app)/pacientes/historia-actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OpcionCups, ResultadoHistoria } from "@/lib/historia/tipos";
import { conRespuesta, SIN_CARGA } from "@/lib/respuesta";

type Buscar = (q: string, soloOdonto: boolean) => Promise<ResultadoHistoria<{ items: OpcionCups[] }>>;

/** Buscador de CUPS por código o texto: solo odontológicos por defecto y los más usados por la clínica primero. */
export function BuscarCups({ valor, onChange, obligatorio, catalogoConDatos, etiqueta = "Código CUPS", ayuda, buscar = buscarCups }: { valor: OpcionCups | null; onChange: (o: OpcionCups | null) => void; obligatorio: boolean; catalogoConDatos: boolean; etiqueta?: string; ayuda?: string; /** Quién busca; por defecto la búsqueda de la historia clínica. */ buscar?: Buscar }) {
  const id = useId();
  const [q, setQ] = useState("");
  const [soloOdonto, setSoloOdonto] = useState(true);
  const [items, setItems] = useState<OpcionCups[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!catalogoConDatos || valor) return;
    let vigente = true;
    const t = setTimeout(async () => {
      setCargando(true);
      const r = await conRespuesta(buscar(q, soloOdonto), 25_000, SIN_CARGA);
      if (!vigente) return;
      setCargando(false);
      if (r.ok) {
        setItems(r.items);
        setError(null);
      } else setError(r.error);
    }, 250);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [q, soloOdonto, valor, catalogoConDatos, buscar]);

  if (!catalogoConDatos) {
    return <p className="rounded-lg border border-linea bg-superficie-2 p-3 text-base text-tinta-suave">El catálogo CUPS aún no está cargado: puedes guardar sin código. Cuando el administrador lo cargue, el código será obligatorio en los tratamientos realizados.</p>;
  }
  if (valor) {
    return (
      <div>
        <p className="mb-1.5 text-base font-semibold text-tinta">{etiqueta}</p>
        <div className="flex min-h-12 items-center gap-3 rounded-lg border border-marino-300 bg-marino-50 px-3.5">
          <span className="datos font-bold text-marino-900">{valor.codigo}</span>
          <span className="min-w-0 flex-1 text-base">{valor.descripcion}</span>
          <button type="button" onClick={() => onChange(null)} aria-label="Quitar el código CUPS" className="grid size-11 place-items-center rounded-lg hover:bg-marino-100"><X aria-hidden="true" className="size-5" /></button>
        </div>
      </div>
    );
  }
  return (
    <div>
      <Label htmlFor={id}>{etiqueta}{obligatorio ? " *" : " (opcional)"}</Label>
      {ayuda ? <p className="mb-1.5 text-base text-tinta-suave">{ayuda}</p> : null}
      <Input id={id} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Código o parte del nombre" autoComplete="off" />
      <label className="mt-2 flex min-h-11 items-center gap-2 text-base"><input type="checkbox" className="size-5" checked={soloOdonto} onChange={(e) => setSoloOdonto(e.target.checked)} />Solo procedimientos odontológicos</label>
      {error ? <p role="alert" className="text-sm font-semibold text-peligro">{error}</p> : null}
      <ul aria-label="Resultados CUPS" aria-busy={cargando} className="mt-1 max-h-56 divide-y divide-linea overflow-y-auto rounded-lg border border-linea bg-superficie">
        {items.map((o) => (
          <li key={o.codigo}>
            <button type="button" onClick={() => onChange(o)} className="flex min-h-12 w-full items-center gap-3 px-3.5 py-1.5 text-left hover:bg-marino-50">
              <span className="datos font-bold text-marino-900">{o.codigo}</span>
              <span className="flex-1 text-base">{o.descripcion}</span>
              {o.usos > 0 ? <span className="datos text-sm text-tinta-suave">{o.usos} {o.usos === 1 ? "uso" : "usos"}</span> : null}
            </button>
          </li>
        ))}
        {!items.length && !cargando ? <li className="px-3.5 py-3 text-base text-tinta-suave">Ningún código coincide.</li> : null}
      </ul>
    </div>
  );
}
