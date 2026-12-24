"use client";

import { ImageUp, PenLine, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { guardarFirma, guardarModoFirma, type ResultadoFirmas } from "@/app/(app)/configuracion/firmas/actions";
import { FirmaPascalSign, recortar } from "@/components/pascalsign/firma-pascalsign";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { quitarPapel } from "@/lib/presupuestos/fondo-firma";
import type { ModoFirma } from "@/lib/presupuestos/firmas";
import { conRespuesta } from "@/lib/respuesta";

export interface TarjetaFirma { id: string | null; titulo: string; nombre: string; cargo: string; editable: boolean; propia: boolean; firma: { nombre: string; cargo: string; url: string } | null }

const OPCIONES: ReadonlyArray<[ModoFirma, string, string]> = [
  ["profesional", "La del profesional", "Si el profesional no tiene firma guardada, sale la de la clínica."],
  ["clinica", "La de la clínica", "Siempre la misma, sin importar quién atienda."],
  ["ninguna", "Sin firma", "El presupuesto sale solo con el espacio para el paciente."],
];

async function deFoto(archivo: File): Promise<string | null> {
  const origen = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.src = origen;
    await img.decode();
    const k = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const x = c.getContext("2d", { willReadFrequently: true });
    if (!x) return null;
    x.drawImage(img, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height);
    if (!quitarPapel(d.data)) return null;
    x.putImageData(d, 0, 0);
    return recortar(c);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(origen);
  }
}

function Tarjeta({ t }: { t: TarjetaFirma }) {
  const id = useId();
  const router = useRouter();
  const [abierta, setAbierta] = useState(false);
  const [nombre, setNombre] = useState(t.firma?.nombre ?? t.nombre);
  const [cargo, setCargo] = useState(t.firma?.cargo ?? t.cargo);
  const [png, setPng] = useState<string | null>(null);
  const [foto, setFoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(imagen: string | null) {
    setOcupado(true);
    setError(null);
    const r: ResultadoFirmas = await conRespuesta(guardarFirma({ professionalId: t.id, nombre, cargo, png: imagen }), 40_000);
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    setAbierta(false);
    setPng(null);
    setFoto(false);
    router.refresh();
  }
  async function elegir(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const r = await deFoto(f);
    setError(r ? null : "No pudimos separar la firma del papel. Toma la foto de cerca, con buena luz y sobre una hoja blanca.");
    if (r) { setPng(r); setFoto(true); }
  }

  return (
    <li className="grid grid-cols-1 gap-3 rounded-lg border border-linea-fuerte bg-superficie p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="text-lg font-bold text-marino-900">{t.titulo}{t.propia ? <span className="font-normal text-tinta-suave"> (tú)</span> : null}</h3>
        {t.editable && !abierta ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="secundario" onClick={() => setAbierta(true)} disabled={ocupado}><PenLine aria-hidden="true" className="size-5" />{t.firma ? "Cambiar firma" : "Agregar firma"}</Button>
            {t.firma ? <Button variant="fantasma" loading={ocupado} onClick={() => void enviar(null)}><Trash2 aria-hidden="true" className="size-5" />Quitar</Button> : null}
          </div>
        ) : null}
      </div>
      {t.firma && !abierta ? (
        <div className="w-full max-w-72">
          {/* eslint-disable-next-line @next/next/no-img-element -- imagen privada incrustada como data URL */}
          <img src={t.firma.url} alt={`Firma guardada de ${t.firma.nombre}`} className="h-24 w-full object-contain object-bottom" />
          <p className="border-t-2 border-tinta pt-1 text-base font-bold">{t.firma.nombre}</p>
          {t.firma.cargo ? <p className="text-base text-tinta-suave">{t.firma.cargo}</p> : null}
        </div>
      ) : null}
      {!t.firma && !abierta ? <p className="text-base text-tinta-suave">{t.editable ? "Aún no tiene firma guardada." : "Aún no tiene firma guardada. La agrega esa persona desde su usuario, en Configuración."}</p> : null}
      {abierta ? (
        <div className="grid grid-cols-1 gap-4">
          {foto && png ? (
            <div className="grid gap-2 rounded-xl border-2 border-amarillo-400 bg-white p-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local */}
              <img src={png} alt="Así se verá la firma" className="mx-auto h-32 max-w-full object-contain" />
              <Button variant="secundario" className="w-fit" onClick={() => { setFoto(false); setPng(null); }}>Dibujarla mejor</Button>
            </div>
          ) : <FirmaPascalSign etiqueta={`Firma de ${nombre}`} nombreSugerido={nombre} disabled={ocupado} onChange={(f) => setPng(f?.png ?? null)} />}
          <label className="inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-lg border border-marino-900 bg-superficie px-4 text-base font-semibold text-marino-900 hover:bg-marino-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-marino-900">
            <ImageUp aria-hidden="true" className="size-5" />Usar una foto de la firma
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void elegir(e)} disabled={ocupado} />
          </label>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div><Label htmlFor={`${id}-n`}>Nombre debajo de la firma</Label><Input id={`${id}-n`} value={nombre} maxLength={120} onChange={(e) => setNombre(e.target.value)} /></div>
            <div><Label htmlFor={`${id}-c`}>Cargo o registro (opcional)</Label><Input id={`${id}-c`} value={cargo} maxLength={120} onChange={(e) => setCargo(e.target.value)} /></div>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => void enviar(png)} loading={ocupado} loadingText="Guardando…" disabled={!png}>Guardar firma</Button>
            <Button variant="fantasma" disabled={ocupado} onClick={() => { setAbierta(false); setPng(null); setFoto(false); setError(null); }}>Cancelar</Button>
          </div>
        </div>
      ) : null}
      {error ? <Alert tone="peligro">{error}</Alert> : null}
    </li>
  );
}

export function FirmasView({ modo, admin, tarjetas }: { modo: ModoFirma; admin: boolean; tarjetas: TarjetaFirma[] }) {
  const [elegido, setElegido] = useState(modo);
  const [aviso, setAviso] = useState<{ tono: "exito" | "peligro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function cambiar(m: ModoFirma) {
    const antes = elegido;
    setElegido(m);
    setOcupado(true);
    setAviso(null);
    const r: ResultadoFirmas = await conRespuesta(guardarModoFirma(m), 20_000);
    setOcupado(false);
    if (!r.ok) setElegido(antes);
    setAviso(r.ok ? { tono: "exito", texto: "Guardado." } : { tono: "peligro", texto: r.error });
  }
  return (
    <>
      <header>
        <h1 className="text-2xl font-bold text-marino-900 sm:text-3xl">Firma para presupuestos</h1>
        <p className="mt-1 text-base text-tinta-suave">Se guarda una vez y sale sola en los presupuestos. Los consentimientos se siguen firmando en el momento.</p>
      </header>
      {admin ? (
        <fieldset disabled={ocupado} className="grid grid-cols-1 gap-2">
          <legend className="mb-2 text-xl font-bold text-marino-900">Qué firma sale en los presupuestos</legend>
          {OPCIONES.map(([v, t, d]) => (
            <label key={v} className="flex min-h-14 cursor-pointer items-start gap-3 rounded-lg border border-linea-fuerte bg-superficie p-3 has-[:checked]:border-marino-900 has-[:checked]:bg-marino-50">
              <input type="radio" name="modo" value={v} checked={elegido === v} onChange={() => void cambiar(v)} className="mt-1 size-5 shrink-0 accent-marino-900" />
              <span className="min-w-0"><span className="block text-base font-bold">{t}</span><span className="block text-base text-tinta-suave">{d}</span></span>
            </label>
          ))}
          {aviso ? <Alert tone={aviso.tono}>{aviso.texto}</Alert> : null}
        </fieldset>
      ) : null}
      <section aria-labelledby="fg-t" className="grid grid-cols-1 gap-3">
        <h2 id="fg-t" className="text-xl font-bold text-marino-900">{admin ? "Firmas guardadas" : "Tu firma"}</h2>
        <ul className="grid grid-cols-1 gap-3">{tarjetas.map((t) => <Tarjeta key={`${t.id}-${t.firma?.url.length ?? 0}`} t={t} />)}</ul>
      </section>
    </>
  );
}
