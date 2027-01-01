"use client";

import { Camera, FileText, ImagePlus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { registrarImagenes } from "@/app/(app)/pacientes/imagenes-actions";
import { confirmarDescarte } from "@/components/borrador/borradores";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { fechaEnZona } from "@/lib/agenda/tiempo";
import { cn } from "@/lib/cn";
import { elegir, subir, type Elegido } from "@/lib/historia/imagen-cliente";
import { GRUPOS_IMAGEN, MAX_POR_TANDA, TIPOS_IMAGEN, validarDatosImagen, type ArchivoSubido, type DatosImagen, type ImagenHistoria, type TipoImagen } from "@/lib/historia/imagenes";
import { conRespuesta, SOLO_CONSULTA } from "@/lib/respuesta";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { SelectDiente } from "./campos";

const hoy = () => fechaEnZona(new Date().toISOString(), "America/Bogota");
const VACIO = (): DatosImagen => ({ tipo: "", fecha: hoy(), diente: null, descripcion: "" });

function Elegir({ children, principal, disabled, ...input }: { children: React.ReactNode; principal?: boolean } & React.ComponentProps<"input">) {
  return (
    <label className={cn("inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-5 py-2 text-base font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-marino-900", buttonVariants[principal ? "primario" : "secundario"], disabled && "pointer-events-none opacity-60")}>
      {children}
      <input type="file" className="sr-only" disabled={disabled} {...input} />
    </label>
  );
}

/** Elegir o tomar, decir qué es y guardar. Los mismos datos valen para toda la tanda. */
export function SubirImagenes({ patientId, carpeta, anula, onEmpezar, onListo }: { patientId: string; carpeta: string; anula: boolean; onEmpezar: () => void; onListo: (imagenes: ImagenHistoria[], cuantas: number) => void }) {
  const id = useId();
  const [elegidos, setElegidos] = useState<Elegido[]>([]);
  const [d, ponerD] = useState<DatosImagen>(VACIO);
  const [abriendo, setAbriendo] = useState(false);
  const [subiendo, setSubiendo] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const hechos = useRef(new Map<string, ArchivoSubido>());
  const ocupado = subiendo !== null;
  // Al corregir un dato, el aviso anterior ya no aplica.
  const setD = (x: DatosImagen) => { ponerD(x); setError(null); };
  const hay = elegidos.length > 0;

  useEffect(() => { if (hay) titulo.current?.focus(); }, [hay]);
  useEffect(() => {
    if (!hay) return;
    const f = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [hay]);

  async function agregar(e: React.ChangeEvent<HTMLInputElement>, camara: boolean) {
    const archivos = [...(e.target.files ?? [])];
    e.target.value = "";
    if (!archivos.length) return;
    onEmpezar();
    setError(null);
    setAbriendo(true);
    const caben = archivos.slice(0, MAX_POR_TANDA - elegidos.length), buenos: Elegido[] = [], fallas: string[] = [];
    // De a uno: varias fotos grandes abiertas a la vez agotan la memoria de un teléfono.
    for (const a of caben) { const r = await elegir(a); if ("error" in r) fallas.push(r.error); else buenos.push(r); }
    if (archivos.length > caben.length) fallas.push(`Sube hasta ${MAX_POR_TANDA} a la vez. Las demás, en otra tanda.`);
    setAbriendo(false);
    if (buenos.length) {
      setElegidos((l) => [...l, ...buenos]);
      ponerD((x) => (x.tipo ? x : { ...x, tipo: camara ? "foto_intraoral" : buenos.every((b) => b.extension === "pdf") ? "documento" : "" }));
    }
    if (fallas.length) setError(fallas.join(" "));
  }

  function quitar(e: Elegido) {
    if (e.vista) URL.revokeObjectURL(e.vista);
    hechos.current.delete(e.id);
    setElegidos((l) => l.filter((x) => x.id !== e.id));
  }

  function limpiar() {
    elegidos.forEach((e) => e.vista && URL.revokeObjectURL(e.vista));
    hechos.current.clear();
    setElegidos([]);
    setD(VACIO());
  }

  async function guardar(ev: React.FormEvent) {
    ev.preventDefault();
    const falla = validarDatosImagen(d, hoy());
    if (falla) return setError(falla);
    if (document.querySelector("[data-solo-consulta]")) return setError(SOLO_CONSULTA);
    const supabase = createBrowserSupabase();
    if (!supabase) return;
    setError(null);
    setSubiendo(0);
    let n = 0;
    try {
      for (const e of elegidos) {
        // Si se corta y se reintenta, lo que ya subió no se vuelve a subir.
        if (!hechos.current.has(e.id)) hechos.current.set(e.id, { id: e.id, extension: await subir(supabase, carpeta, e, d.tipo as TipoImagen) });
        setSubiendo(++n);
      }
    } catch {
      setSubiendo(null);
      return setError(n ? `Subieron ${n} de ${elegidos.length} y se cortó la conexión. Toca «Guardar» para seguir: no se repiten.` : "No pudimos subir el archivo. Revisa la conexión y toca «Guardar» otra vez.");
    }
    const r = await conRespuesta(registrarImagenes(patientId, elegidos.map((e) => hechos.current.get(e.id)!), d));
    setSubiendo(null);
    if (!r.ok) return setError(r.error);
    onListo(r.imagenes, elegidos.length);
    limpiar();
  }

  const botones = (
    <div className="flex flex-wrap gap-3">
      {/* Tipos exactos y no «image/*»: así el iPhone convierte solo sus fotos HEIC a JPG. */}
      <Elegir principal={!hay} accept="image/jpeg,image/png,image/webp,application/pdf" multiple disabled={abriendo || ocupado || elegidos.length >= MAX_POR_TANDA} onChange={(e) => void agregar(e, false)}><ImagePlus aria-hidden="true" className="size-5" />{hay ? "Agregar otra" : "Elegir archivos"}</Elegir>
      {/* En el computador este botón abriría lo mismo que el otro: solo sale en pantallas táctiles. */}
      <span className="contents pointer-fine:hidden"><Elegir accept="image/jpeg" capture="environment" disabled={abriendo || ocupado || elegidos.length >= MAX_POR_TANDA} onChange={(e) => void agregar(e, true)}><Camera aria-hidden="true" className="size-5" />Tomar foto</Elegir></span>
    </div>
  );

  if (!hay) {
    return (
      <div className="grid gap-2">
        {botones}
        <p role="status" className="text-base text-tinta-suave">{abriendo ? "Abriendo…" : "JPG, PNG o PDF de hasta 10 MB."}</p>
        {error ? <Alert tone="peligro">{error}</Alert> : null}
      </div>
    );
  }
  return (
    <form onSubmit={(e) => void guardar(e)} noValidate aria-labelledby={`${id}-t`} className="grid gap-4 rounded-lg border-2 border-marino-900 bg-superficie p-4">
      <h3 id={`${id}-t`} ref={titulo} tabIndex={-1} className="text-lg font-bold text-marino-900 outline-none">{elegidos.length === 1 ? "Imagen por guardar" : `${elegidos.length} imágenes por guardar`}</h3>
      <ul className="flex flex-wrap gap-3">
        {elegidos.map((e) => (
          <li key={e.id} className="relative size-28 overflow-hidden rounded-lg border border-linea-fuerte bg-marino-950">
            {/* eslint-disable-next-line @next/next/no-img-element -- archivo recién elegido, aún en el teléfono */}
            {e.vista ? <img src={e.vista} alt={e.nombre} className="size-full object-contain" /> : <span className="grid size-full content-center justify-items-center gap-1 p-2 text-sm text-white"><FileText aria-hidden="true" className="size-8" /><span className="line-clamp-2 break-all text-center">{e.nombre}</span></span>}
            {!ocupado ? <button type="button" onClick={() => quitar(e)} aria-label={`Quitar ${e.nombre}`} className="absolute right-0 top-0 flex size-11 items-center justify-center rounded-bl-lg bg-superficie text-marino-900"><X aria-hidden="true" className="size-6" /></button> : null}
          </li>
        ))}
      </ul>
      {botones}
      <fieldset disabled={ocupado} className="grid min-w-0 gap-4 sm:grid-cols-2">
        {elegidos.length > 1 ? <p className="text-base text-tinta-suave sm:col-span-2">Estos datos se ponen en las {elegidos.length}. Si son distintas, guárdalas por separado.</p> : null}
        <div>
          <Label htmlFor={`${id}-q`}>¿Qué es? *</Label>
          <Select id={`${id}-q`} value={d.tipo} onChange={(e) => setD({ ...d, tipo: e.target.value })}>
            <option value="">Elige una opción</option>
            {GRUPOS_IMAGEN.map((g) => <optgroup key={g.id} label={g.nombre}>{Object.entries(TIPOS_IMAGEN).filter(([, t]) => t.grupo === g.id).map(([k, t]) => <option key={k} value={k}>{t.nombre}</option>)}</optgroup>)}
          </Select>
        </div>
        <div>
          <Label htmlFor={`${id}-f`}>¿Cuándo se tomó? *</Label>
          <Input id={`${id}-f`} type="date" value={d.fecha} max={hoy()} onChange={(e) => setD({ ...d, fecha: e.target.value })} />
        </div>
        <SelectDiente valor={d.diente} onChange={(diente) => setD({ ...d, diente })} />
        <div>
          <Label htmlFor={`${id}-d`}>Descripción (opcional)</Label>
          <Input id={`${id}-d`} value={d.descripcion} maxLength={500} placeholder="Antes de la endodoncia" onChange={(e) => setD({ ...d, descripcion: e.target.value })} autoComplete="off" />
        </div>
      </fieldset>
      {error ? <Alert tone="peligro">{error}</Alert> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={ocupado || abriendo} loadingText={abriendo ? "Abriendo…" : subiendo! < elegidos.length ? `Subiendo ${subiendo! + 1} de ${elegidos.length}…` : "Guardando…"}>Guardar en la historia</Button>
        <Button variant="fantasma" disabled={ocupado || abriendo} onClick={() => { if (confirmarDescarte(true)) limpiar(); }}>Cancelar</Button>
      </div>
      <p className="text-base text-tinta-suave">Revisa que sean de este paciente. Lo guardado no se borra: {anula ? "si te equivocas, se anula con su motivo." : "si te equivocas, pídele al odontólogo que la anule."}</p>
    </form>
  );
}
