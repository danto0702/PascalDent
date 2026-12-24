"use client";

import { FileText, ImageUp, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { guardarMembrete } from "@/app/(app)/configuracion/clinica/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LinkButton } from "@/components/ui/link-button";
import { leerNit, MAX_BYTES_LOGO, recorteUtil, type EntradaMembrete } from "@/lib/membrete/membrete";
import { conRespuesta } from "@/lib/respuesta";
import { EncabezadoMembrete, PieMembrete } from "./membrete";

const lienzo = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

/** Deja la imagen lista para imprimir: sin márgenes vacíos, de tamaño razonable y siempre en PNG (lo único que aceptan los PDF firmados). */
async function prepararLogo(archivo: File): Promise<{ archivo: File; url: string } | { error: string }> {
  const origen = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.src = origen;
    await img.decode();
    const w = img.naturalWidth || 800, h = img.naturalHeight || 400;
    const k = Math.min(1, 1600 / Math.max(w, h));
    const base = lienzo(w * k, h * k);
    const cx = base.getContext("2d", { willReadFrequently: true });
    if (!cx) return { error: "Tu navegador no pudo leer la imagen. Prueba con otro." };
    cx.drawImage(img, 0, 0, base.width, base.height);
    const r = recorteUtil(cx.getImageData(0, 0, base.width, base.height).data, base.width, base.height);
    if (!r) return { error: "Ese logotipo es blanco y no se vería sobre el papel. Sube la versión de color o en negro." };
    for (const lado of [1000, 700, 450]) {
      const e = Math.min(1, lado / Math.max(r.w, r.h));
      const c = lienzo(r.w * e, r.h * e);
      const x = c.getContext("2d");
      if (!x) break;
      x.imageSmoothingQuality = "high";
      x.drawImage(base, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((si) => c.toBlob(si, "image/png"));
      if (blob && blob.size <= MAX_BYTES_LOGO) return { archivo: new File([blob], "logo.png", { type: "image/png" }), url: c.toDataURL("image/png") };
    }
    return { error: "El logotipo pesa demasiado. Prueba con una imagen más sencilla." };
  } catch {
    return { error: "No pudimos abrir esa imagen. Usa un archivo PNG, JPG, WebP o SVG." };
  } finally {
    URL.revokeObjectURL(origen);
  }
}

const o = (t: string) => t.trim() || null;

export function MembreteForm({ inicial, logoInicial }: { inicial: EntradaMembrete; logoInicial: string | null }) {
  const id = useId();
  const [d, setD] = useState(inicial);
  const [logo, setLogo] = useState<string | null>(logoInicial);
  const [nuevo, setNuevo] = useState<File | null>(null);
  const [errores, setErrores] = useState<Partial<Record<keyof EntradaMembrete, string>>>({});
  const [aviso, setAviso] = useState<{ tono: "exito" | "peligro"; texto: string } | null>(null);
  const [errorLogo, setErrorLogo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function elegir(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setErrorLogo(null);
    setAviso(null);
    const r = await prepararLogo(f);
    if ("error" in r) return setErrorLogo(r.error);
    setNuevo(r.archivo);
    setLogo(r.url);
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    const f = new FormData();
    for (const [k, v] of Object.entries(d)) f.set(k, v);
    if (nuevo) f.set("logo", nuevo);
    else if (!logo) f.set("quitarLogo", "si");
    setOcupado(true);
    setAviso(null);
    const r = await conRespuesta(guardarMembrete(f), 40_000);
    setOcupado(false);
    setErrores(r.ok ? {} : (r.errores ?? {}));
    if (r.ok) setNuevo(null);
    setAviso(r.ok ? { tono: "exito", texto: "Guardado. Los documentos que imprimas desde ahora ya llevan estos datos." } : { tono: "peligro", texto: r.error });
  }

  const campo = (k: keyof EntradaMembrete, rotulo: string, extra: Partial<React.ComponentProps<typeof Input>> & { ayuda?: string; ancho?: boolean } = {}) => {
    const { ayuda, ancho, ...resto } = extra;
    const des = [ayuda && `${id}-${k}-a`, errores[k] && `${id}-${k}-e`].filter(Boolean).join(" ") || undefined;
    return (
      <div className={ancho ? "sm:col-span-2" : undefined}>
        <Label htmlFor={`${id}-${k}`}>{rotulo}</Label>
        <Input id={`${id}-${k}`} value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} invalid={!!errores[k]} aria-describedby={des} {...resto} />
        {ayuda ? <p id={`${id}-${k}-a`} className="mt-1 text-sm text-tinta-suave">{ayuda}</p> : null}
        <FieldError id={`${id}-${k}-e`}>{errores[k]}</FieldError>
      </div>
    );
  };

  const nit = leerNit(d.nit);
  const previo = { clinica: d.nombre.trim() || "Tu clínica", razonSocial: o(d.razon_social), nit: nit.ok ? nit.nit : null, direccion: o(d.direccion), ciudad: o(d.ciudad), telefono: o(d.telefono), correo: o(d.correo), web: o(d.web), pie: o(d.pie), logo };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start">
      <form onSubmit={(e) => void guardar(e)} noValidate className="grid gap-6">
        <header>
          <h1 className="text-2xl font-bold text-marino-900 sm:text-3xl">Datos y logotipo</h1>
          <p className="mt-1 text-base text-tinta-suave">Salen en los recibos, presupuestos, fórmulas, historias y consentimientos. Los escribes una sola vez.</p>
        </header>

        <section aria-labelledby={`${id}-l`} className="grid gap-3">
          <h2 id={`${id}-l`} className="text-xl font-bold text-marino-900">Logotipo</h2>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex h-28 w-52 items-center justify-center rounded-lg border border-linea-fuerte bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- imagen privada incrustada o recién elegida */}
              {logo ? <img src={logo} alt="Tu logotipo" className="max-h-full max-w-full object-contain" /> : <span className="text-center text-base text-tinta-suave">Aún no hay logotipo</span>}
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-marino-900 bg-superficie px-4 text-base font-semibold text-marino-900 hover:bg-marino-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-marino-900">
                <ImageUp aria-hidden="true" className="size-5" />{logo ? "Cambiar logotipo" : "Subir logotipo"}
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => void elegir(e)} disabled={ocupado} />
              </label>
              {logo ? <Button variant="fantasma" onClick={() => { setLogo(null); setNuevo(null); setErrorLogo(null); }} disabled={ocupado}><Trash2 aria-hidden="true" className="size-5" />Quitar</Button> : null}
            </div>
          </div>
          <p className="text-sm text-tinta-suave">PNG, JPG, WebP o SVG. Le quitamos el margen vacío para que se vea grande.</p>
          {errorLogo ? <Alert tone="peligro">{errorLogo}</Alert> : null}
        </section>

        <section aria-labelledby={`${id}-i`} className="grid gap-4 sm:grid-cols-2">
          <h2 id={`${id}-i`} className="text-xl font-bold text-marino-900 sm:col-span-2">Identificación</h2>
          {campo("nombre", "Nombre de la clínica", { ancho: true, maxLength: 80, ayuda: "También es el que ven tus usuarios arriba en la aplicación y tus pacientes en los mensajes." })}
          {campo("razon_social", "Razón social (opcional)", { maxLength: 200, placeholder: "Como aparece en el RUT" })}
          {campo("nit", "NIT (opcional)", { maxLength: 20, inputMode: "text", placeholder: "900123456-8", ayuda: "Si trabajas como persona natural, tu cédula con el dígito del RUT." })}
        </section>

        <section aria-labelledby={`${id}-c`} className="grid gap-4 sm:grid-cols-2">
          <h2 id={`${id}-c`} className="text-xl font-bold text-marino-900 sm:col-span-2">Contacto</h2>
          {campo("direccion", "Dirección", { maxLength: 160, autoComplete: "street-address" })}
          {campo("ciudad", "Ciudad", { maxLength: 80 })}
          {campo("telefono", "Teléfono o WhatsApp", { maxLength: 60, inputMode: "tel" })}
          {campo("correo", "Correo (opcional)", { maxLength: 120, type: "email" })}
          {campo("web", "Página o red social (opcional)", { ancho: true, maxLength: 120, placeholder: "tuclinica.com" })}
        </section>

        <section aria-labelledby={`${id}-p`} className="grid gap-4">
          <h2 id={`${id}-p`} className="text-xl font-bold text-marino-900">Al final de cada documento</h2>
          {campo("pie", "Frase o aviso (opcional)", { maxLength: 240, placeholder: "Gracias por confiar en nosotros" })}
        </section>

        {aviso ? <Alert tone={aviso.tono}>{aviso.texto}</Alert> : null}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={ocupado} loadingText="Guardando…" className="min-h-12 px-6 text-lg">Guardar</Button>
          <LinkButton href="/configuracion/clinica/hoja" variant="secundario" className="min-h-12"><FileText aria-hidden="true" className="size-5" />Hoja en blanco con membrete</LinkButton>
        </div>
      </form>

      <section aria-label="Así se verá" className="lg:sticky lg:top-24">
        <h2 className="mb-2 text-lg font-bold text-marino-900">Así se verá</h2>
        <div className="border border-linea-fuerte bg-white p-5 shadow-sm">
          <EncabezadoMembrete m={previo} tamano="media" />
          <div aria-hidden="true" className="grid gap-2.5 py-6">{["w-2/5", "w-full", "w-11/12", "w-full", "w-3/4"].map((w, i) => <span key={i} className={`h-2.5 rounded-full bg-linea ${w}`} />)}</div>
          <PieMembrete m={previo} />
        </div>
      </section>
    </div>
  );
}
