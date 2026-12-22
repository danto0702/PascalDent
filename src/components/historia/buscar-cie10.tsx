"use client";

import { X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { buscarCie10 } from "@/app/(app)/pacientes/clinica-actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatoCie10 } from "@/lib/historia/evolucion";
import type { OpcionCie10 } from "@/lib/historia/tipos";
import { conRespuesta, SIN_CARGA } from "@/lib/respuesta";

/** Buscador CIE-10 por código (con o sin punto) o nombre. Los odontológicos (K00–K14) salen primero. */
export function BuscarCie10({ etiqueta, valor, onChange, onTextoLibre, catalogoConDatos, textoLibre }: {
  etiqueta: string;
  valor: OpcionCie10 | null;
  onChange: (o: OpcionCie10 | null) => void;
  onTextoLibre: (t: string) => void;
  catalogoConDatos: boolean;
  textoLibre: string;
}) {
  const id = useId();
  const [q, setQ] = useState("");
  const [items, setItems] = useState<OpcionCie10[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!catalogoConDatos || valor) return;
    let vigente = true;
    const t = setTimeout(async () => {
      setCargando(true);
      const r = await conRespuesta(buscarCie10(q, false), 25_000, SIN_CARGA);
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
  }, [q, valor, catalogoConDatos]);

  if (!catalogoConDatos) {
    return (
      <div>
        <Label htmlFor={id}>{etiqueta}</Label>
        <Input id={id} value={textoLibre} onChange={(e) => onTextoLibre(e.target.value)} maxLength={500} placeholder="Escribe el diagnóstico" autoComplete="off" />
        <p className="mt-1 text-sm text-tinta-suave">El catálogo CIE-10 aún no está cargado: por ahora el diagnóstico va escrito. Cuando el administrador lo cargue, se elegirá por código.</p>
      </div>
    );
  }
  if (valor) {
    return (
      <div>
        <p className="mb-1.5 text-base font-semibold text-tinta">{etiqueta}</p>
        <div className="flex min-h-12 items-center gap-3 rounded-lg border border-marino-300 bg-marino-50 px-3.5">
          <span className="datos font-bold text-marino-900">{formatoCie10(valor.codigo)}</span>
          <span className="min-w-0 flex-1 text-base">{valor.nombre}</span>
          <button type="button" onClick={() => onChange(null)} aria-label={`Quitar el diagnóstico ${formatoCie10(valor.codigo)}`} className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-marino-100"><X aria-hidden="true" className="size-5" /></button>
        </div>
      </div>
    );
  }
  return (
    <div>
      <Label htmlFor={id}>{etiqueta}</Label>
      <Input id={id} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Código (K02.1) o nombre (caries)" autoComplete="off" />
      {error ? <p role="alert" className="text-sm font-semibold text-peligro">{error}</p> : null}
      <ul aria-label="Resultados CIE-10" aria-busy={cargando} className="mt-1 max-h-56 divide-y divide-linea overflow-y-auto rounded-lg border border-linea bg-superficie">
        {items.map((o) => (
          <li key={o.codigo}>
            <button type="button" onClick={() => { onChange(o); setQ(""); }} className="flex min-h-12 w-full items-center gap-3 px-3.5 py-1.5 text-left hover:bg-marino-50">
              <span className="datos w-14 shrink-0 font-bold text-marino-900">{formatoCie10(o.codigo)}</span>
              <span className="flex-1 text-base">{o.nombre}</span>
              {o.es_odontologico ? <span className="shrink-0 rounded bg-marino-100 px-1.5 text-sm font-semibold text-marino-900">Odonto</span> : null}
            </button>
          </li>
        ))}
        {!items.length && !cargando ? <li className="px-3.5 py-3 text-base text-tinta-suave">Ningún diagnóstico coincide.</li> : null}
      </ul>
    </div>
  );
}
