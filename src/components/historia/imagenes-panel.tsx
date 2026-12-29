"use client";

import { FileText } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { verImagenes } from "@/app/(app)/pacientes/imagenes-actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/cn";
import { soloFecha } from "@/lib/historia/formato";
import { GRUPOS_IMAGEN, TIPOS_IMAGEN, tituloImagen, type GrupoImagen, type ImagenHistoria } from "@/lib/historia/imagenes";
import type { DatosHistoria } from "@/lib/historia/tipos";
import { conRespuesta, SIN_CARGA } from "@/lib/respuesta";
import { SubirImagenes } from "./subir-imagenes";
import { VisorImagen } from "./visor-imagen";

const CADA = 50 * 60_000; // Los enlaces privados vencen en una hora.

function Tarjeta({ i, onAbrir }: { i: ImagenHistoria; onAbrir: () => void }) {
  return (
    <li>
      <button type="button" onClick={onAbrir} className="grid h-full w-full grid-rows-[auto_1fr] overflow-hidden rounded-lg border border-linea-fuerte bg-superficie text-left hover:border-marino-900">
        <span className="flex aspect-[4/3] items-center justify-center overflow-hidden bg-marino-950">
          {/* eslint-disable-next-line @next/next/no-img-element -- enlace privado que vence */}
          {i.mini ? <img src={i.mini} alt="" loading="lazy" className={cn("size-full object-contain", i.anulacion && "opacity-40")} /> : <span className="grid justify-items-center gap-1 text-base font-semibold text-white"><FileText aria-hidden="true" className="size-10" />{i.extension === "pdf" ? "PDF" : "Sin vista previa"}</span>}
        </span>
        <span className="grid content-start gap-0.5 p-3">
          <span className="text-base font-bold text-marino-900">{tituloImagen(i)}</span>
          <span className="datos text-base text-tinta-suave">{soloFecha(`${i.fecha}T12:00:00Z`)}</span>
          {i.descripcion ? <span className="line-clamp-2 text-base text-tinta">{i.descripcion}</span> : null}
          {i.anulacion ? <span><Badge tone="peligro">Anulada</Badge></span> : null}
        </span>
      </button>
    </li>
  );
}

/** Radiografías, fotos y exámenes del paciente. Se cargan al abrir la pestaña, no con el resto de la historia. */
export function ImagenesPanel({ patientId, datos, onDatos }: { patientId: string; datos: DatosHistoria; onDatos: (d: DatosHistoria) => void }) {
  const [lista, setLista] = useState<{ imagenes: ImagenHistoria[]; carpeta: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [grupo, setGrupo] = useState<GrupoImagen | "todas">("todas");
  const [abierta, setAbierta] = useState<string | null>(null);
  const [conAnuladas, setConAnuladas] = useState(false);

  const cargar = useCallback(async () => {
    const r = await conRespuesta(verImagenes(patientId), 25_000, SIN_CARGA);
    if (r.ok) { setLista(r); setError(null); } else setError(r.error);
  }, [patientId]);
  useEffect(() => {
    let vivo = true;
    const pedir = () => void conRespuesta(verImagenes(patientId), 25_000, SIN_CARGA).then((r) => { if (!vivo) return; if (r.ok) setLista(r); else setError(r.error); });
    pedir();
    const reloj = setInterval(pedir, CADA);
    return () => { vivo = false; clearInterval(reloj); };
  }, [patientId]);

  if (!lista) {
    return error
      ? <div className="grid justify-items-start gap-3"><Alert tone="peligro">{error}</Alert><Button variant="secundario" onClick={() => { setError(null); void cargar(); }}>Intentar de nuevo</Button></div>
      : <p role="status" className="flex items-center gap-2 py-6 text-base text-tinta-suave"><Spinner />Abriendo las imágenes…</p>;
  }
  const vigentes = lista.imagenes.filter((i) => !i.anulacion), anuladas = lista.imagenes.filter((i) => i.anulacion);
  const grupos = GRUPOS_IMAGEN.map((g) => ({ ...g, n: vigentes.filter((i) => TIPOS_IMAGEN[i.tipo].grupo === g.id).length })).filter((g) => g.n > 0);
  const filtro = grupos.some((g) => g.id === grupo) ? grupo : "todas";
  const visibles = vigentes.filter((i) => filtro === "todas" || TIPOS_IMAGEN[i.tipo].grupo === filtro);
  const enVisor = [...visibles, ...(conAnuladas ? anuladas : [])];
  const rejilla = "grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4";

  return (
    <div className="grid gap-5">
      <h2 className="text-xl font-bold text-marino-900">Radiografías, fotos y exámenes</h2>
      {datos.puedeEscribir
        ? <SubirImagenes patientId={patientId} carpeta={lista.carpeta} onEmpezar={() => setAviso(null)} onListo={(imagenes, n) => { setLista({ ...lista, imagenes }); setGrupo("todas"); setAviso(n === 1 ? "La imagen quedó en la historia." : `Las ${n} imágenes quedaron en la historia.`); }} />
        : <Alert tone="info">Tu rol puede ver las imágenes, pero no agregarlas.</Alert>}
      {aviso ? <Alert tone="exito">{aviso}</Alert> : null}

      {grupos.length > 1 ? (
        <div role="group" aria-label="Qué imágenes ver" className="flex flex-wrap gap-2">
          {[{ id: "todas" as const, nombre: "Todas", n: vigentes.length }, ...grupos].map((g) => (
            <button key={g.id} type="button" aria-pressed={filtro === g.id} onClick={() => setGrupo(g.id)} className={cn("min-h-11 rounded-lg border px-4 text-base font-semibold", filtro === g.id ? "border-marino-900 bg-marino-900 text-white" : "border-linea-fuerte bg-superficie text-marino-900 hover:bg-marino-50")}>{g.nombre} ({g.n})</button>
          ))}
        </div>
      ) : null}

      {visibles.length ? (
        <ul className={rejilla}>{visibles.map((i) => <Tarjeta key={i.id} i={i} onAbrir={() => setAbierta(i.id)} />)}</ul>
      ) : (
        <p className="rounded-lg border border-dashed border-linea-fuerte p-4 text-base text-tinta-suave">Todavía no hay imágenes de este paciente.{datos.puedeEscribir ? " Agrega una radiografía, una foto o un examen en PDF." : ""}</p>
      )}

      {anuladas.length ? (
        <div className="grid justify-items-start gap-3">
          <Button variant="fantasma" aria-expanded={conAnuladas} onClick={() => setConAnuladas(!conAnuladas)}>{conAnuladas ? "Ocultar anuladas" : `Ver anuladas (${anuladas.length})`}</Button>
          {conAnuladas ? <ul className={cn(rejilla, "w-full")}>{anuladas.map((i) => <Tarjeta key={i.id} i={i} onAbrir={() => setAbierta(i.id)} />)}</ul> : null}
        </div>
      ) : null}

      {abierta && enVisor.some((i) => i.id === abierta) ? (
        <VisorImagen patientId={patientId} imagenes={enVisor} id={abierta} datos={datos} onDatos={onDatos} onIr={setAbierta} onCerrar={() => setAbierta(null)}
          onAnulada={(imagenes) => { setLista({ ...lista, imagenes }); setAbierta(null); setAviso("La imagen quedó anulada. La encuentras en «Ver anuladas»."); }} />
      ) : null}
    </div>
  );
}
