"use client";

import { MessageSquarePlus } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { fechaHora } from "@/lib/historia/formato";
import { validarNota } from "@/lib/historia/entrada";
import type { NotaAclaratoria } from "@/lib/historia/tipos";

/** Notas aclaratorias de un registro (solo lectura): así se corrige la historia, sin editar lo anterior. */
export function NotasDe({ notas }: { notas: readonly NotaAclaratoria[] }) {
  if (!notas.length) return null;
  return (
    <ul aria-label="Notas aclaratorias" className="mt-2 grid gap-2">
      {notas.map((n) => (
        <li key={n.id} className="rounded-lg border-l-4 border-marino-400 bg-marino-50 px-3 py-2 text-base">
          <p className="whitespace-pre-line text-tinta">{n.texto}</p>
          <p className="datos mt-0.5 text-sm text-tinta-suave">Nota aclaratoria · {n.autor ?? "Usuario"} · {fechaHora(n.created_at)}</p>
        </li>
      ))}
    </ul>
  );
}

/** Botón «Agregar nota aclaratoria» con su formulario en línea. */
export function BotonNota({ onGuardar, etiqueta = "Agregar nota aclaratoria" }: { onGuardar: (texto: string) => Promise<string | null>; etiqueta?: string }) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    const falla = validarNota(texto);
    if (falla) return setError(falla);
    setGuardando(true);
    const r = await onGuardar(texto);
    setGuardando(false);
    if (r) return setError(r);
    setTexto("");
    setError(null);
    setAbierto(false);
  }

  if (!abierto) {
    return (
      <Button variant="fantasma" onClick={() => setAbierto(true)} className="print:hidden"><MessageSquarePlus aria-hidden="true" className="size-5" />{etiqueta}</Button>
    );
  }
  return (
    <div className="grid gap-2 rounded-lg border border-marino-300 bg-superficie p-3 print:hidden">
      <label className="text-base font-semibold" htmlFor="texto-nota">Nota aclaratoria</label>
      <textarea id="texto-nota" autoFocus className="min-h-24 w-full rounded-lg border border-linea-fuerte px-3.5 py-2 text-base" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Qué se aclara o corrige. Lo anterior no se modifica." />
      {error ? <Alert tone="peligro">{error}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void guardar()} loading={guardando} loadingText="Guardando…">Guardar nota</Button>
        <Button variant="fantasma" onClick={() => { setAbierto(false); setError(null); }} disabled={guardando}>Cancelar</Button>
      </div>
    </div>
  );
}
