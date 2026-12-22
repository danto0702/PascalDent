"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { anularDocumento, descargarRips, generarDocumento, marcarRadicado, registrarResultado, volverABorrador } from "@/app/(app)/rips/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { descargarArchivo } from "@/lib/descargar";
import { conRespuesta, SIN_CARGA } from "@/lib/respuesta";
import { detectarCuv, MAX_RESPUESTA } from "@/lib/rips/cuv";
import type { DocumentoFila } from "@/lib/rips/documentos";
import { fechaCorta } from "@/lib/rips/formato";
import { useAccion } from "./usar-accion";

const AREA = "min-h-24 w-full rounded-lg border border-linea-fuerte bg-superficie px-3.5 py-2 text-base text-tinta";

export function AccionesRips({ fila, rechazos }: { fila: DocumentoFila; rechazos: number }) {
  const { ocupado, error, ejecutar } = useAccion();
  const [cuv, setCuv] = useState("");
  const [respuesta, setRespuesta] = useState("");
  const [lectura, setLectura] = useState<string | null>(null);
  const [anular, setAnular] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [errorDescarga, setErrorDescarga] = useState<string | null>(null);
  const e = fila.estado;

  async function descargar() {
    setErrorDescarga(null);
    const r = await conRespuesta(descargarRips(fila.id), 25_000, SIN_CARGA);
    if (!r.ok) setErrorDescarga(r.error);
    else if ("contenido" in r) descargarArchivo(r.contenido, r.nombre, "application/json");
  }
  async function leer(archivo: File | undefined) {
    if (!archivo) return;
    if (archivo.size > MAX_RESPUESTA) { setLectura("El archivo es demasiado grande. Pega el CUV a mano."); return; }
    const texto = await archivo.text();
    const r = detectarCuv(texto, fila.num_factura);
    setRespuesta(texto);
    setCuv(r.cuv ?? "");
    setLectura(r.cuv ? "Encontramos el CUV en el archivo. Revísalo y guárdalo." : r.motivo);
  }

  return (
    <section aria-labelledby="t-pasos" className="grid gap-4 rounded-lg border border-linea bg-superficie p-4">
      <h2 id="t-pasos" className="text-xl font-bold text-marino-900">Qué sigue</h2>
      {e === "borrador" ? (
        <>
          <Button block className="min-h-12 text-lg" disabled={rechazos > 0} loading={ocupado} loadingText="Revisando…" onClick={() => void ejecutar(() => generarDocumento(fila.id))}>Generar RIPS</Button>
          {rechazos ? <p className="text-base text-tinta-suave">Primero corrige lo que aparece en «Lo que falta».</p> : null}
        </>
      ) : null}
      {e === "generado" || e === "aprobado" || e === "rechazado" ? (
        <Button block variant={e === "generado" ? "primario" : "secundario"} className="min-h-12 text-lg" onClick={() => void descargar()}><Download aria-hidden="true" className="size-5" />Descargar JSON</Button>
      ) : null}
      {e === "generado" ? (
        <form className="grid gap-3 border-t border-linea pt-3" onSubmit={(ev) => { ev.preventDefault(); void ejecutar(() => registrarResultado(fila.id, cuv, respuesta)); }}>
          <h3 className="text-lg font-bold text-tinta">Respuesta del Ministerio</h3>
          <div>
            <Label htmlFor="archivo-resp">Cargar el archivo de respuesta (JSON)</Label>
            <input id="archivo-resp" type="file" accept=".json,.txt,application/json" className="block min-h-11 w-full text-base" onChange={(ev) => void leer(ev.target.files?.[0])} />
          </div>
          {lectura ? <p role="status" className="text-base font-semibold text-tinta">{lectura}</p> : null}
          <div>
            <Label htmlFor="cuv">CUV (código de aprobación)</Label>
            <Input id="cuv" className="datos" value={cuv} maxLength={200} autoComplete="off" onChange={(ev) => setCuv(ev.target.value)} />
          </div>
          <Button type="submit" block disabled={!cuv.trim()} loading={ocupado} loadingText="Guardando…">Guardar CUV (aprobado)</Button>
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-base font-semibold text-marino-900">El Ministerio lo rechazó</summary>
            <div className="grid gap-3 pt-2">
              <Label htmlFor="resp">Qué respondió</Label>
              <textarea id="resp" className={AREA} value={respuesta} onChange={(ev) => setRespuesta(ev.target.value)} />
              <Button variant="secundario" block disabled={!respuesta.trim()} loading={ocupado} onClick={() => void ejecutar(() => registrarResultado(fila.id, null, respuesta))}>Guardar como rechazado</Button>
            </div>
          </details>
        </form>
      ) : null}
      {e === "aprobado" ? (
        <div className="grid gap-3">
          <p className="text-base text-tinta">CUV: <span className="datos break-all font-semibold">{fila.cuv}</span></p>
          {fila.radicado_en ? <Alert tone="exito">Radicado el {fechaCorta(fila.radicado_en)}.</Alert> : (
            <>
              <p className="text-base text-tinta-suave">Radica la factura ante quien paga y luego márcalo aquí.</p>
              <Button block loading={ocupado} loadingText="Guardando…" onClick={() => void ejecutar(() => marcarRadicado(fila.id))}>Marcar como radicado</Button>
            </>
          )}
        </div>
      ) : null}
      {e === "rechazado" && fila.respuesta ? (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-base font-semibold text-marino-900">Ver lo que respondió el Ministerio</summary>
          <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-superficie-2 p-3 text-sm">{fila.respuesta}</pre>
        </details>
      ) : null}
      {e === "generado" || e === "rechazado" ? (
        <Button block variant="secundario" loading={ocupado} onClick={() => void ejecutar(() => volverABorrador(fila.id))}>Volver a borrador para corregir</Button>
      ) : null}
      {e === "anulado" ? <Alert tone="aviso" title="Anulado">{fila.anulado_motivo}</Alert> : anular ? (
        <form className="grid gap-3 border-t border-linea pt-3" onSubmit={(ev) => { ev.preventDefault(); void ejecutar(() => anularDocumento(fila.id, motivo)); }}>
          <Label htmlFor="motivo">¿Por qué se anula?</Label>
          <textarea id="motivo" className={AREA} value={motivo} maxLength={1000} onChange={(ev) => setMotivo(ev.target.value)} />
          <p className="text-base text-tinta-suave">Las atenciones quedan libres para otro RIPS. No se puede deshacer.</p>
          <Button type="submit" variant="peligro" block loading={ocupado} loadingText="Anulando…">Anular este RIPS</Button>
          <Button variant="fantasma" block onClick={() => setAnular(false)}>Cancelar</Button>
        </form>
      ) : <Button variant="fantasma" block onClick={() => setAnular(true)}>Anular</Button>}
      {error || errorDescarga ? <Alert tone="peligro">{error ?? errorDescarga}</Alert> : null}
    </section>
  );
}
