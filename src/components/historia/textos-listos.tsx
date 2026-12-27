"use client";

import { ArrowRight, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { borrarTextoEvolucion, guardarTextoEvolucion } from "@/app/(app)/pacientes/clinica-actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { aplicarTexto, espaciosPorLlenar, notaVacia, primerEspacio, TEXTOS_GENERALES, type NotaEvolucion, type TextoEvolucion } from "@/lib/historia/textos";
import { conRespuesta } from "@/lib/respuesta";

/** Elegir un texto listo, ir de espacio en espacio y guardar la redacción propia para la próxima vez. */
export function TextosListos({ nota, onNota, zona, propios, onPropios }: { nota: NotaEvolucion; onNota: (n: NotaEvolucion) => void; zona: React.RefObject<HTMLDivElement | null>; propios: TextoEvolucion[]; onPropios: (t: TextoEvolucion[]) => void }) {
  const id = useId();
  const [titulo, setTitulo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<{ tono: "peligro" | "exito"; texto: string } | null>(null);
  const faltan = espaciosPorLlenar(nota);

  /** Deja seleccionado el espacio: lo que se escriba lo reemplaza. */
  function completar() {
    const areas = [...(zona.current?.querySelectorAll("textarea") ?? [])];
    const e = primerEspacio(areas.map((a) => a.value));
    if (!e) return;
    areas[e.campo].focus();
    areas[e.campo].setSelectionRange(e.ini, e.fin);
  }

  async function hacer(accion: ReturnType<typeof guardarTextoEvolucion>, exito: string) {
    setOcupado(true);
    setMensaje(null);
    const r = await conRespuesta(accion);
    setOcupado(false);
    if (!r.ok) return setMensaje({ tono: "peligro", texto: r.error });
    onPropios(r.textos);
    setTitulo("");
    setMensaje({ tono: "exito", texto: exito });
  }

  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <Label htmlFor={id}>Usar un texto listo (opcional)</Label>
          <Select id={id} value="" onChange={(e) => { const t = [...propios, ...TEXTOS_GENERALES].find((x) => x.id === e.target.value); if (t) onNota(aplicarTexto(nota, t)); }}>
            <option value="">Elige un texto…</option>
            {propios.length ? <optgroup label="Mis textos">{propios.map((t) => <option key={t.id} value={t.id}>{t.titulo}</option>)}</optgroup> : null}
            <optgroup label="Generales">{TEXTOS_GENERALES.map((t) => <option key={t.id} value={t.id}>{t.titulo}</option>)}</optgroup>
          </Select>
        </div>
        {faltan ? <Button variant="secundario" onClick={completar}>Completar espacio ({faltan})<ArrowRight aria-hidden="true" className="size-5" /></Button> : null}
      </div>
      {faltan ? <p className="text-base text-tinta-suave">Completa cada «___» y borra lo que no corresponda: solo debe quedar lo que ocurrió en la consulta.</p> : null}
      <details className="rounded-lg border border-linea">
        <summary className="flex min-h-11 cursor-pointer items-center px-3 text-base font-semibold text-marino-900">Mis textos ({propios.length})</summary>
        <div className="grid gap-3 border-t border-linea p-3">
          <div>
            <Label htmlFor={`${id}-t`}>Guardar la nota de abajo como texto mío</Label>
            <p className="mb-1 text-sm text-tinta-suave">Quita nombres y datos del paciente. Deja «___» donde cada vez cambie algo. Solo lo ves tú.</p>
            <div className="flex flex-wrap gap-2">
              <div className="min-w-0 flex-1 basis-56"><Input id={`${id}-t`} value={titulo} maxLength={60} placeholder="Por ejemplo, «Mi resina»" onChange={(e) => setTitulo(e.target.value)} /></div>
              <Button variant="secundario" loading={ocupado} disabled={titulo.trim().length < 2 || notaVacia(nota)} onClick={() => void hacer(guardarTextoEvolucion(titulo, nota), "Texto guardado. Ya aparece en la lista.")}>Guardar texto</Button>
            </div>
          </div>
          {mensaje ? <Alert tone={mensaje.tono}>{mensaje.texto}</Alert> : null}
          {propios.length ? (
            <ul className="divide-y divide-linea">
              {propios.map((t) => (
                <li key={t.id} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 text-base font-semibold break-words">{t.titulo}</span>
                  <Button variant="fantasma" disabled={ocupado} aria-label={`Borrar el texto ${t.titulo}`} onClick={() => { if (window.confirm(`¿Borrar el texto «${t.titulo}»? Las evoluciones ya guardadas no cambian.`)) void hacer(borrarTextoEvolucion(t.id), "Texto borrado."); }}><Trash2 aria-hidden="true" className="size-5" /></Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </details>
    </div>
  );
}
