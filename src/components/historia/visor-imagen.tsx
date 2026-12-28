"use client";

import { ChevronLeft, ChevronRight, Download, FileText, X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { agregarNota } from "@/app/(app)/pacientes/historia-actions";
import { anularImagen } from "@/app/(app)/pacientes/imagenes-actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { validarMotivo } from "@/lib/historia/entrada";
import { fechaHora, soloFecha } from "@/lib/historia/formato";
import { tituloImagen, type ImagenHistoria } from "@/lib/historia/imagenes";
import type { DatosHistoria } from "@/lib/historia/tipos";
import { conRespuesta } from "@/lib/respuesta";
import { BotonNota, NotasDe } from "./nota-aclaratoria";

const ZOOM = [1, 1.5, 2, 3, 4, 6];
const icono = "inline-flex size-12 items-center justify-center rounded-lg border border-white/50 text-white hover:bg-white/15 disabled:opacity-40";

/** La imagen grande sobre fondo oscuro, con acercamiento, y al lado sus datos, notas y la anulación. */
export function VisorImagen({ patientId, imagenes, id, datos, onDatos, onIr, onCerrar, onAnulada }: { patientId: string; imagenes: readonly ImagenHistoria[]; id: string; datos: DatosHistoria; onDatos: (d: DatosHistoria) => void; onIr: (id: string) => void; onCerrar: () => void; onAnulada: (l: ImagenHistoria[]) => void }) {
  const uid = useId();
  const caja = useRef<HTMLDialogElement>(null);
  useEffect(() => { const c = caja.current; if (c && !c.open) c.showModal(); }, []);
  const n = imagenes.findIndex((x) => x.id === id), i = imagenes[n];
  const ir = (a: number) => { const x = imagenes[n + a]; if (x) onIr(x.id); };
  return (
    <dialog ref={caja} aria-labelledby={`${uid}-t`} onCancel={(e) => { e.preventDefault(); onCerrar(); }}
      onKeyDown={(e) => { if ((e.target as HTMLElement).closest("input,textarea,[data-zoom]")) return; if (e.key === "ArrowLeft") ir(-1); if (e.key === "ArrowRight") ir(1); }}
      className="m-0 h-dvh max-h-none w-screen max-w-none flex-col bg-superficie p-0 text-tinta open:flex">
      <div className="flex shrink-0 items-center gap-2 bg-marino-900 px-4 py-2 text-white">
        <h2 id={`${uid}-t`} className="min-w-0 flex-1 text-lg font-bold">{tituloImagen(i)}</h2>
        <button type="button" onClick={onCerrar} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-base font-semibold hover:bg-white/15"><X aria-hidden="true" className="size-6" />Cerrar</button>
      </div>
      {/* La clave reinicia el acercamiento y los formularios al pasar a otra imagen. */}
      <Contenido key={i.id} patientId={patientId} i={i} datos={datos} onDatos={onDatos} onAnulada={onAnulada} puesto={`${n + 1} de ${imagenes.length}`} anterior={n > 0 ? () => ir(-1) : null} siguiente={n < imagenes.length - 1 ? () => ir(1) : null} />
    </dialog>
  );
}

function Contenido({ patientId, i, datos, onDatos, onAnulada, puesto, anterior, siguiente }: { patientId: string; i: ImagenHistoria; datos: DatosHistoria; onDatos: (d: DatosHistoria) => void; onAnulada: (l: ImagenHistoria[]) => void; puesto: string; anterior: (() => void) | null; siguiente: (() => void) | null }) {
  const uid = useId();
  const marco = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0);
  const [cargada, setCargada] = useState<"no" | "si" | "falla">("no");
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const enlace = `/pacientes/${patientId}/imagenes/${i.id}`;
  const notas = datos.notas.filter((x) => x.target_table === "clinical_images" && x.target_id === i.id);

  /** Acerca sin perder lo que se estaba mirando en el centro. */
  function acercar(z: number) {
    const m = marco.current;
    const cx = m ? (m.scrollLeft + m.clientWidth / 2) / m.scrollWidth : 0.5, cy = m ? (m.scrollTop + m.clientHeight / 2) / m.scrollHeight : 0.5;
    setZoom(z);
    requestAnimationFrame(() => { if (m) { m.scrollLeft = cx * m.scrollWidth - m.clientWidth / 2; m.scrollTop = cy * m.scrollHeight - m.clientHeight / 2; } });
  }

  async function anular() {
    const falla = validarMotivo(motivo);
    if (falla) return setError(falla);
    setGuardando(true);
    const r = await conRespuesta(anularImagen(patientId, i.id, motivo));
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    onAnulada(r.imagenes);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
      <div className="flex h-[62dvh] shrink-0 flex-col bg-marino-950 lg:h-auto lg:min-w-0 lg:flex-1">
        {i.extension === "pdf" ? (
          <div className="grid flex-1 content-center justify-items-center gap-4 p-6 text-white">
            <FileText aria-hidden="true" className="size-16" />
            <a href={enlace} target="_blank" className="inline-flex min-h-12 items-center rounded-lg bg-amarillo-400 px-6 text-base font-semibold text-marino-900 no-underline hover:bg-amarillo-300">Abrir el PDF</a>
          </div>
        ) : (
          <div ref={marco} data-zoom tabIndex={0} role="group" aria-label="Imagen. Con acercamiento, desliza para moverte." className="relative min-h-0 flex-1 overflow-auto">
            {cargada !== "si" ? <p role="status" className="absolute inset-0 grid place-content-center p-6 text-center text-base text-white">{cargada === "no" && i.url ? "Cargando la imagen…" : "No pudimos mostrar la imagen. Cierra y vuelve a abrirla."}</p> : null}
            <div style={{ width: `${ZOOM[zoom] * 100}%`, height: `${ZOOM[zoom] * 100}%` }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- enlace privado que vence */}
              {i.url ? <img src={i.url} alt={`${tituloImagen(i)}${i.descripcion ? `. ${i.descripcion}` : ""}`} onLoad={() => setCargada("si")} onError={() => setCargada("falla")} onDoubleClick={() => acercar(zoom ? 0 : 2)} draggable={false} className="size-full object-contain" /> : null}
            </div>
          </div>
        )}
        <div className="flex shrink-0 items-center justify-center gap-2 p-2 text-white">
          <button type="button" className={icono} disabled={!anterior} onClick={anterior ?? undefined} aria-label="Imagen anterior"><ChevronLeft aria-hidden="true" className="size-7" /></button>
          {i.extension !== "pdf" ? <button type="button" className={icono} disabled={zoom === 0} onClick={() => acercar(zoom - 1)} aria-label="Alejar"><ZoomOut aria-hidden="true" className="size-6" /></button> : null}
          <span aria-live="polite" className="datos min-w-16 text-center text-base">{puesto}</span>
          {i.extension !== "pdf" ? <button type="button" className={icono} disabled={zoom === ZOOM.length - 1} onClick={() => acercar(zoom + 1)} aria-label="Acercar"><ZoomIn aria-hidden="true" className="size-6" /></button> : null}
          <button type="button" className={icono} disabled={!siguiente} onClick={siguiente ?? undefined} aria-label="Imagen siguiente"><ChevronRight aria-hidden="true" className="size-7" /></button>
        </div>
      </div>
      <div className="grid content-start gap-4 p-4 lg:w-96 lg:shrink-0 lg:overflow-y-auto lg:p-5">
        {i.anulacion ? <Alert tone="peligro" title="Imagen anulada">Por {i.anulacion.autor ?? "Usuario"} el {fechaHora(i.anulacion.created_at)}. Motivo: {i.anulacion.motivo}</Alert> : null}
        <div className="grid gap-1 text-base">
          <p><b>Se tomó el</b> <span className="datos">{soloFecha(`${i.fecha}T12:00:00Z`)}</span></p>
          <p className="text-tinta-suave">La subió {i.autor ?? "Usuario"} el <span className="datos">{fechaHora(i.created_at)}</span></p>
          {i.descripcion ? <p className="mt-1 whitespace-pre-line [overflow-wrap:anywhere]">{i.descripcion}</p> : null}
        </div>
        <NotasDe notas={notas} />
        <div className="grid justify-items-start gap-2">
          <a href={`${enlace}?descargar`} download className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-marino-900 px-5 text-base font-semibold text-marino-900 no-underline hover:bg-marino-50"><Download aria-hidden="true" className="size-5" />Descargar</a>
          {datos.puedeEscribir ? <BotonNota onGuardar={async (texto) => { const x = await conRespuesta(agregarNota(patientId, { tabla: "clinical_images", id: i.id }, texto)); if (!x.ok) return x.error; onDatos(x.datos); return null; }} /> : null}
          {datos.puedeEscribir && !i.anulacion && !anulando ? <Button variant="fantasma" onClick={() => setAnulando(true)}>Anular: se subió por error</Button> : null}
        </div>
        {anulando ? (
          <div className="grid gap-2 rounded-lg border border-peligro-borde bg-peligro-fondo p-3">
            <Label htmlFor={`${uid}-m`}>Motivo de la anulación *</Label>
            <Input id={`${uid}-m`} value={motivo} maxLength={1000} onChange={(e) => setMotivo(e.target.value)} autoFocus placeholder="Es de otro paciente" />
            <p className="text-base text-tinta">No se borra: queda marcada como anulada, con tu nombre y este motivo.</p>
            {error ? <Alert tone="peligro">{error}</Alert> : null}
            <div className="flex flex-wrap gap-2"><Button variant="peligro" onClick={() => void anular()} loading={guardando} loadingText="Anulando…">Anular imagen</Button><Button variant="fantasma" onClick={() => { setAnulando(false); setError(null); }} disabled={guardando}>Cancelar</Button></div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
