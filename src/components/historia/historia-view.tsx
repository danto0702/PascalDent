"use client";

import { Printer } from "lucide-react";
import { useEffect, useState } from "react";
import { abrirHistoria } from "@/app/(app)/pacientes/historia-actions";
import { SinGuardar, useRecuperado, useTieneBorrador } from "@/components/borrador/borradores";
import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/link-button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";
import type { DatosHistoria } from "@/lib/historia/tipos";
import { AnamnesisPanel } from "./anamnesis-panel";
import { ConsentimientosPanel } from "./consentimientos-panel";
import { EvolucionesPanel } from "./evoluciones-panel";
import { ImagenesPanel } from "./imagenes-panel";
import { OdontogramaPanel } from "./odontograma-panel";
import { RecetasPanel } from "./recetas-panel";
import { conRespuesta, SIN_CARGA } from "@/lib/respuesta";

type Sub = "anamnesis" | "odontograma" | "evoluciones" | "recetas" | "consentimientos" | "imagenes";

/** Pestaña «Historia»: al abrirla se registra el acceso (auditoría) y se cargan anamnesis, odontograma y notas. */
export function HistoriaView({ patientId, datosIniciales, subpestanaInicial }: { patientId: string; datosIniciales?: DatosHistoria; subpestanaInicial?: Sub }) {
  const [datos, setDatos] = useState<DatosHistoria | null>(datosIniciales ?? null);
  const [error, setError] = useState<string | null>(null);
  // Si quedó algo a medias, la historia abre justo ahí.
  const evo = useRecuperado(`evolucion:${patientId}`);
  const rx = useRecuperado(`receta:${patientId}`);
  const conBorrador: Sub = evo ? "evoluciones" : rx ? "recetas" : "anamnesis";
  const [sub, setSub] = useState<Sub>(() => subpestanaInicial ?? conBorrador);
  // Una vez abierta queda puesta: cambiar de pestaña no interrumpe una subida ni pierde lo elegido.
  const [conImagenes, setConImagenes] = useState(subpestanaInicial === "imagenes");
  const pendiente: Partial<Record<Sub, boolean>> = { anamnesis: useTieneBorrador(`anamnesis:${patientId}`), evoluciones: useTieneBorrador(`evolucion:${patientId}`), recetas: useTieneBorrador(`receta:${patientId}`) };

  useEffect(() => {
    if (datosIniciales) return;
    let vivo = true;
    conRespuesta(abrirHistoria(patientId), 25_000, SIN_CARGA).then((r) => {
      if (!vivo) return;
      if (r.ok) setDatos(r.datos);
      else setError(r.error);
    });
    return () => {
      vivo = false;
    };
  }, [patientId, datosIniciales]);

  if (error) return <Alert tone="peligro">{error}</Alert>;
  if (!datos) return <p role="status" className="flex items-center gap-2 py-6 text-base text-tinta-suave"><Spinner />Abriendo la historia…</p>;

  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      <div className="flex flex-wrap items-center gap-3 max-sm:contents">
        <div role="tablist" aria-label="Historia clínica" className="flex max-w-full flex-wrap gap-1 rounded-lg bg-superficie-2 p-1">
          {([["anamnesis", "Anamnesis"], ...(datos.odontograma ? [["odontograma", "Odontograma"]] : []), ...(datos.modulos.evoluciones ? [["evoluciones", "Evoluciones"]] : []), ...(datos.modulos.imagenes ? [["imagenes", "Imágenes"]] : []), ...(datos.modulos.recetas ? [["recetas", "Recetas"]] : []), ...(datos.modulos.consentimientos ? [["consentimientos", "Consentimientos"]] : [])] as Array<[Sub, string]>).map(([id, t]) => (
            <button key={id} role="tab" type="button" aria-selected={sub === id} onClick={() => { setSub(id); if (id === "imagenes") setConImagenes(true); }} className={cn("min-h-11 rounded-md px-3 max-sm:flex-auto sm:px-4 text-base font-semibold", sub === id ? "bg-superficie text-marino-900 shadow-sm" : "text-tinta-suave hover:text-marino-900")}>{t}{pendiente[id] && sub !== id ? <SinGuardar /> : null}</button>
          ))}
        </div>
        <LinkButton href={`/pacientes/${patientId}/historia/imprimir`} variant="secundario" className="w-full max-sm:order-last sm:ml-auto sm:w-auto" target="_blank"><Printer aria-hidden="true" className="size-5" />Imprimir historia (PDF)</LinkButton>
      </div>
      <p className="text-sm text-tinta-suave max-sm:order-last">La historia clínica es inalterable (Resolución 1995 de 1999): nada se edita ni se borra. Para corregir, agrega una nota aclaratoria.</p>
      {sub === "anamnesis" ? <AnamnesisPanel patientId={patientId} datos={datos} onDatos={setDatos} /> : null}
      {sub === "odontograma" ? <OdontogramaPanel patientId={patientId} datos={datos} onDatos={setDatos} /> : null}
      {sub === "evoluciones" ? <EvolucionesPanel patientId={patientId} datos={datos} onDatos={setDatos} /> : null}
      {conImagenes && datos.modulos.imagenes ? <div hidden={sub !== "imagenes"}><ImagenesPanel patientId={patientId} datos={datos} onDatos={setDatos} /></div> : null}
      {sub === "recetas" ? <RecetasPanel patientId={patientId} datos={datos} onDatos={setDatos} /> : null}
      {sub === "consentimientos" ? <ConsentimientosPanel patientId={patientId} datos={datos} onDatos={setDatos} /> : null}
    </div>
  );
}
