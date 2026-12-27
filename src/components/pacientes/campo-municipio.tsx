"use client";

import { useEffect, useState } from "react";
import { buscarMunicipios } from "@/app/(app)/pacientes/municipios-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { conRespuesta, SIN_CARGA } from "@/lib/respuesta";
import type { Municipio } from "@/lib/pacientes/municipios";

export interface BuscadorMunicipio { actual: Municipio | null }

/** Busca el municipio por nombre; lo que se guarda sigue siendo el código de 5 dígitos. */
export function CampoMunicipio({ id, valor, actual, invalido, onCambio }: { id: string; valor: string; actual: Municipio | null; invalido: boolean; onCambio: (codigo: string, municipio?: Municipio) => void }) {
  const [elegido, setElegido] = useState<Municipio | null>(actual);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<Municipio[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    const reloj = setTimeout(async () => {
      if (q.trim().length < 2) { setItems(null); setError(null); return; }
      const r = await conRespuesta(buscarMunicipios(q), 15_000, SIN_CARGA);
      if (!vigente) return;
      if (!r.ok) { setError(r.error); setItems(null); }
      else if ("items" in r) { setError(null); setItems(r.items); }
    }, 300);
    return () => { vigente = false; clearTimeout(reloj); };
  }, [q]);

  if (valor) {
    const m = elegido?.codigo === valor ? elegido : null;
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-base font-semibold text-tinta">
          {m ? `${m.nombre} (departamento ${m.departamento})` : "Código sin nombre en la tabla"} · <span className="datos">{valor}</span>
        </p>
        <Button variant="secundario" id={id} onClick={() => { setQ(""); setItems(null); onCambio(""); }}>Cambiar municipio</Button>
      </div>
    );
  }
  return (
    <div className="grid gap-1">
      <Input id={id} value={q} invalid={invalido} onChange={(e) => setQ(e.target.value)} autoComplete="off" placeholder="Escribe el nombre del municipio" />
      {error ? <p role="alert" className="text-sm text-peligro">{error}</p> : null}
      {items ? items.length ? (
        <ul className="max-h-64 divide-y divide-linea overflow-auto rounded-lg border border-linea bg-superficie">
          {items.map((m) => (
            <li key={m.codigo}>
              <button type="button" className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left text-base hover:bg-marino-50" onClick={() => { setElegido(m); onCambio(m.codigo, m); }}>
                <span className="font-semibold text-tinta">{m.nombre}</span>
                <span className="datos text-sm text-tinta-suave">departamento {m.departamento} · {m.codigo}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-tinta-suave">No encontramos ese municipio.</p> : null}
    </div>
  );
}
