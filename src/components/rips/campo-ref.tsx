"use client";

import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { faltaTabla, type ListaRef } from "@/lib/rips/datos";

/** Lista de códigos de una tabla del Ministerio. Si la tabla está vacía lo dice y no deja elegir; el valor guardado se conserva. */
export function CampoRef({ id, etiqueta, lista, valor, onCambio }: { id: string; etiqueta: string; lista: ListaRef | undefined; valor: string; onCambio: (v: string) => void }) {
  const cargada = lista?.cargada === true;
  const retirado = valor && !lista?.opciones.some((o) => o.codigo === valor);
  return (
    <div>
      <Label htmlFor={id}>{etiqueta}</Label>
      <Select id={id} value={valor} disabled={!cargada} aria-describedby={cargada ? undefined : `${id}-falta`} onChange={(e) => onCambio(e.target.value)}>
        <option value="">Sin indicar</option>
        {retirado ? <option value={valor}>{valor}{cargada ? " · ya no está en la tabla" : ""}</option> : null}
        {lista?.opciones.map((o) => <option key={o.codigo} value={o.codigo}>{o.codigo} · {o.nombre}</option>)}
      </Select>
      {cargada ? null : <p id={`${id}-falta`} className="mt-1 text-sm text-aviso">{faltaTabla(lista?.titulo ?? etiqueta)}</p>}
    </div>
  );
}
