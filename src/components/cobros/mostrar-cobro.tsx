"use client";

import { ArrowLeft, Camera, Check, Copy, FileUp, MessageCircle, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { consultarReferencia, obtenerQrCuenta, subirComprobante, type AvisoReferencia } from "@/app/(app)/caja/actions";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/cn";
import { urlWhatsapp } from "@/lib/agenda/whatsapp";
import { datoParaCopiar, etiquetaDato, mensajeWhatsappPago, numeroLegible, textoReferenciaRepetida, type CuentaCobro } from "@/lib/cobros/cuentas";
import { reducirFoto } from "@/lib/cobros/imagen-cliente";
import { conRespuesta, MS_LOTE, SIN_CARGA } from "@/lib/respuesta";
import { formatoCop } from "@/lib/presupuestos/dinero";

export interface ConfirmacionCobro { cuentaId: string; referencia: string; comprobantePath: string | null; verificado: boolean }

/** Copia al portapapeles (con respaldo para navegadores que no lo permiten fuera de https). */
async function copiar(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const t = document.createElement("textarea");
    t.value = texto; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(t);
    return ok;
  }
}

const enlaceBoton = "inline-flex min-h-14 items-center justify-center gap-2 rounded-lg px-6 py-2 text-lg font-semibold no-underline";

/**
 * Pantalla completa para que el paciente pague desde su app: valor grande, QR grande sobre fondo blanco, titular y botón Copiar.
 * Luego «Ya llegó el dinero» (referencia y foto del comprobante opcionales). El dinero va directo a la cuenta de la clínica.
 */
export function MostrarCobro({ valor, medioNombre, cuentas, cuentaInicial, clinica, paciente, telefono, puedeVerificar, medio, onCerrar, onConfirmar }: {
  valor: number;
  medioNombre: string;
  cuentas: CuentaCobro[];
  cuentaInicial: string;
  clinica: string;
  paciente: string;
  telefono: string | null;
  puedeVerificar: boolean;
  medio: string;
  onCerrar: () => void;
  onConfirmar: (c: ConfirmacionCobro) => Promise<string | null>;
}) {
  const [cuentaId, setCuentaId] = useState(cuentaInicial);
  const cuenta = cuentas.find((c) => c.id === cuentaId) ?? cuentas[0];
  const [paso, setPaso] = useState<"mostrar" | "confirmar">("mostrar");
  const [qr, setQr] = useState<{ id: string; url: string | null; error: string | null } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [referencia, setReferencia] = useState("");
  const [aviso, setAviso] = useState<AvisoReferencia | null>(null);
  const [foto, setFoto] = useState<File | null>(null);
  const [vista, setVista] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);

  // Pantalla completa: sin desplazamiento de la página de fondo, con el foco dentro y Escape para volver.
  useEffect(() => {
    const previo = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    titulo.current?.focus();
    return () => { document.body.style.overflow = previo; };
  }, []);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape" && !ocupado) { if (paso === "confirmar") setPaso("mostrar"); else onCerrar(); } };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [paso, ocupado, onCerrar]);

  // La imagen del QR es privada: se pide un enlace temporal al abrir la cuenta.
  const idQr = cuenta?.qr_path ? cuenta.id : null;
  useEffect(() => {
    if (!idQr) return;
    let vivo = true;
    void conRespuesta(obtenerQrCuenta(idQr), 25_000, SIN_CARGA).then((r) => { if (vivo) setQr({ id: idQr, url: r.ok ? r.url : null, error: r.ok ? null : r.error }); });
    return () => { vivo = false; };
  }, [idQr]);
  // La vista previa de la foto se crea al elegirla (no en un efecto) y se libera al cambiarla, quitarla o cerrar.
  const urlVista = useRef<string | null>(null);
  useEffect(() => () => { if (urlVista.current) URL.revokeObjectURL(urlVista.current); }, []);
  function elegirFoto(f: File | null) {
    if (urlVista.current) { URL.revokeObjectURL(urlVista.current); urlVista.current = null; }
    if (f && f.type.startsWith("image/")) urlVista.current = URL.createObjectURL(f);
    setFoto(f);
    setVista(urlVista.current);
  }

  const verReferencia = useCallback(async () => {
    setAviso(null);
    const r = await conRespuesta(consultarReferencia(medio, referencia), 25_000, SIN_CARGA);
    if (r.ok && r.aviso.repetida) setAviso(r.aviso);
  }, [medio, referencia]);

  if (!cuenta) return null;
  const dato = datoParaCopiar(cuenta);
  const mensaje = mensajeWhatsappPago({ clinica, paciente, valor, cuenta });
  const wa = mensaje ? urlWhatsapp(telefono, mensaje) ?? `https://wa.me/?text=${encodeURIComponent(mensaje)}` : null;
  const qrListo = qr?.id === cuenta.id ? qr : null;

  async function pulsarCopiar() {
    if (!dato) return;
    const ok = await copiar(dato);
    setCopiado(ok);
    if (ok) setTimeout(() => setCopiado(false), 2500);
  }

  async function confirmar() {
    setError(null); setOcupado(true);
    let ruta: string | null = null;
    if (foto) {
      const fd = new FormData();
      fd.set("archivo", await reducirFoto(foto));
      const r = await conRespuesta(subirComprobante(fd), MS_LOTE);
      if (!r.ok) { setOcupado(false); return setError(r.error); }
      ruta = r.ruta;
    }
    const e = await onConfirmar({ cuentaId: cuenta.id, referencia: referencia.trim(), comprobantePath: ruta, verificado: puedeVerificar });
    setOcupado(false);
    if (e) setError(e);
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="mc-t" className="fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-white text-tinta">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b-2 border-marino-900 bg-marino-900 px-4 py-2 text-white">
        <button type="button" onClick={paso === "confirmar" ? () => setPaso("mostrar") : onCerrar} disabled={ocupado} className="inline-flex min-h-12 items-center gap-2 rounded-lg px-3 text-lg font-semibold hover:bg-white/10 disabled:opacity-60">
          {paso === "confirmar" ? <ArrowLeft aria-hidden="true" className="size-6" /> : <X aria-hidden="true" className="size-6" />}
          {paso === "confirmar" ? "Volver al QR" : "Cerrar"}
        </button>
        <p className="ml-auto text-base font-semibold">{medioNombre}</p>
      </header>

      <main className="mx-auto grid w-full max-w-2xl flex-1 content-start gap-5 px-4 py-5">
        <div className="text-center">
          <h2 id="mc-t" ref={titulo} tabIndex={-1} className="text-xl font-semibold text-tinta-suave outline-none">{paso === "mostrar" ? "Valor a pagar" : "Confirma el pago"}</h2>
          <p className="datos text-6xl font-extrabold leading-tight text-marino-900 sm:text-7xl">{formatoCop(valor)}</p>
        </div>

        {paso === "mostrar" ? (
          <>
            {cuentas.length > 1 ? (
              <fieldset>
                <legend className="mb-1.5 text-base font-semibold">Cuenta para pagar</legend>
                <div className="flex flex-wrap gap-2">
                  {cuentas.map((c) => (
                    <label key={c.id} className={cn("flex min-h-12 cursor-pointer items-center rounded-lg border-2 px-4 text-lg font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-marino-900", c.id === cuenta.id ? "border-marino-900 bg-marino-900 text-white" : "border-linea-fuerte text-marino-900 hover:bg-marino-50")}>
                      <input type="radio" name="mc-cuenta" checked={c.id === cuenta.id} onChange={() => { setCuentaId(c.id); setCopiado(false); }} className="sr-only" />{c.nombre}
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}

            {cuenta.qr_path ? (
              <div className="mx-auto w-full max-w-[min(86vw,30rem)] rounded-xl border-2 border-linea-fuerte bg-white p-3">
                {qrListo?.url ? (
                  // Imagen privada con enlace temporal: no pasa por el optimizador. Fondo blanco para que la app del paciente la lea bien.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qrListo.url} alt={`Código QR de ${cuenta.nombre}. Escanéalo con la app de tu banco.`} className="aspect-square w-full bg-white object-contain" />
                ) : (
                  <div className="flex aspect-square w-full items-center justify-center text-center text-lg text-tinta-suave">{qrListo?.error ?? "Cargando el QR…"}</div>
                )}
              </div>
            ) : null}

            <section aria-label="Datos de la cuenta" className="grid gap-3 rounded-xl border-2 border-linea-fuerte bg-superficie-2 p-4">
              <div>
                <p className="text-base font-semibold text-tinta-suave">A nombre de</p>
                <p className="text-2xl font-bold text-marino-900">{cuenta.titular}</p>
                {cuenta.documento_titular ? <p className="datos text-base text-tinta-suave">Documento {cuenta.documento_titular}</p> : null}
              </div>
              {dato ? (
                <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
                  <div className="min-w-0">
                    <p className="text-base font-semibold text-tinta-suave">{etiquetaDato(cuenta)}</p>
                    <p className="datos break-all text-3xl font-extrabold text-marino-900">{numeroLegible(dato)}</p>
                  </div>
                  <Button variant="secundario" className="min-h-14 px-6 text-lg" onClick={() => void pulsarCopiar()} aria-live="polite">
                    {copiado ? <Check aria-hidden="true" className="size-6" /> : <Copy aria-hidden="true" className="size-6" />}
                    {copiado ? "Copiado" : "Copiar"}
                  </Button>
                </div>
              ) : null}
              {cuenta.instrucciones ? <p className="text-lg text-tinta">{cuenta.instrucciones}</p> : null}
            </section>

            <div className="flex flex-col gap-3 pb-4 sm:flex-row">
              <Button className="min-h-16 flex-1 text-xl" onClick={() => setPaso("confirmar")}><Check aria-hidden="true" className="size-6" />Ya llegó el dinero</Button>
              {wa ? <a href={wa} target="_blank" rel="noopener noreferrer" className={cn(enlaceBoton, buttonVariants.secundario)}><MessageCircle aria-hidden="true" className="size-6" />Enviar datos de pago</a> : null}
            </div>
          </>
        ) : (
          <section aria-label="Confirmar el pago" className="grid gap-5">
            <p className="text-center text-lg text-tinta">Pago de <strong>{formatoCop(valor)}</strong> a <strong>{cuenta.nombre}</strong>.</p>
            <div>
              <Label htmlFor="mc-ref" className="text-lg">Referencia o número de aprobación (opcional)</Label>
              <Input id="mc-ref" value={referencia} maxLength={60} onChange={(e) => { setReferencia(e.target.value); setAviso(null); }} onBlur={() => void verReferencia()} placeholder="Número del comprobante" className="min-h-14 text-xl" />
            </div>
            {aviso ? <Alert tone="aviso" title="Referencia repetida">{textoReferenciaRepetida(aviso)}</Alert> : null}

            <div>
              <p className="mb-1.5 text-lg font-semibold">Comprobante (opcional)</p>
              {foto ? (
                <div className="flex items-center gap-3 rounded-lg border border-linea-fuerte p-2">
                  {vista ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={vista} alt="Foto del comprobante" className="size-20 rounded-md object-cover" />
                  ) : <span className="flex size-20 items-center justify-center rounded-md bg-superficie-2"><FileUp aria-hidden="true" className="size-8" /></span>}
                  <p className="min-w-0 flex-1 truncate text-base">{foto.name}</p>
                  <Button variant="fantasma" onClick={() => elegirFoto(null)} disabled={ocupado}>Quitar</Button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-3">
                  <label className={cn(enlaceBoton, buttonVariants.secundario, "cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-marino-900")}>
                    <Camera aria-hidden="true" className="size-6" />Tomar foto
                    <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => elegirFoto(e.target.files?.[0] ?? null)} />
                  </label>
                  <label className={cn(enlaceBoton, buttonVariants.fantasma, "cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-marino-900")}>
                    <FileUp aria-hidden="true" className="size-6" />Elegir archivo
                    <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="sr-only" onChange={(e) => elegirFoto(e.target.files?.[0] ?? null)} />
                  </label>
                </div>
              )}
            </div>

            {puedeVerificar
              ? <Alert tone="info">Al confirmar, el pago queda <strong>verificado</strong> y sale el recibo.</Alert>
              : <Alert tone="info">Sale el recibo, y el pago queda <strong>por verificar</strong> hasta que caja o administración confirme que el dinero llegó a la cuenta.</Alert>}
            {error ? <Alert tone="peligro">{error}</Alert> : null}
            <div className="flex flex-col gap-3 pb-4 sm:flex-row">
              <Button className="min-h-16 flex-1 text-xl" onClick={() => void confirmar()} loading={ocupado} loadingText="Guardando…">Confirmar y generar recibo</Button>
              <Button variant="fantasma" className="min-h-14" onClick={() => setPaso("mostrar")} disabled={ocupado}>Volver al QR</Button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
