"use client";

import { Landmark, Pencil, Plus, QrCode, ShieldCheck, Smartphone, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cambiarActivaCuenta, guardarCuenta } from "@/app/(app)/configuracion/cuentas/actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { conRespuesta } from "@/lib/respuesta";
import { AYUDA_TIPO, datoParaCopiar, ETIQUETA_TIPO, etiquetaDato, numeroLegible, TIPOS_CUENTA, type CuentaCobro, type TipoCuenta } from "@/lib/cobros/cuentas";

const ICONO: Record<TipoCuenta, typeof QrCode> = { qr: QrCode, cuenta_bancaria: Landmark, llave_breb: Wallet, nequi: Smartphone, daviplata: Smartphone };

interface Edicion { cuenta: CuentaCobro | null; tipo: TipoCuenta }

/** Vista previa del QR elegido: se muestra el archivo local antes de guardarlo (nada se sube hasta pulsar Guardar). */
function VistaPreviaQr({ archivo, local, actual }: { archivo: File | null; local: string | null; actual: string | null }) {
  const src = local ?? actual;
  if (!src) return <p className="rounded-lg border border-dashed border-linea-fuerte bg-superficie-2 p-4 text-base text-tinta-suave">Aún no hay imagen. Elige una foto o captura del QR.</p>;
  return (
    <figure className="w-fit">
      {/* Imagen privada con enlace temporal o archivo local: no pasa por el optimizador de imágenes. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="Vista previa del QR" className="size-56 rounded-lg border-2 border-linea-fuerte bg-white object-contain p-2" />
      <figcaption className="mt-1 text-sm text-tinta-suave">{archivo ? "Imagen nueva: se guarda al pulsar «Guardar cuenta»." : "Imagen guardada."}</figcaption>
    </figure>
  );
}

function Formulario({ edicion, onCancelar, onGuardado }: { edicion: Edicion; onCancelar: () => void; onGuardado: (c: CuentaCobro[]) => void }) {
  const c = edicion.cuenta;
  const [tipo, setTipo] = useState<TipoCuenta>(edicion.tipo);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [local, setLocal] = useState<string | null>(null);
  // La vista previa se crea al elegir el archivo (no en un efecto) y se libera al cambiarlo o cerrar el formulario.
  const urlLocal = useRef<string | null>(null);
  useEffect(() => () => { if (urlLocal.current) URL.revokeObjectURL(urlLocal.current); }, []);
  function elegir(f: File | null) {
    if (urlLocal.current) { URL.revokeObjectURL(urlLocal.current); urlLocal.current = null; }
    if (f) urlLocal.current = URL.createObjectURL(f);
    setArchivo(f);
    setLocal(urlLocal.current);
  }
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    fd.set("tipo", tipo);
    if (c) fd.set("id", c.id);
    if (archivo) fd.set("qr", archivo); else fd.delete("qr");
    setOcupado(true);
    const r = await conRespuesta(guardarCuenta(fd), 40_000);
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    onGuardado(r.cuentas);
  }

  return (
    <form onSubmit={(e) => void enviar(e)} aria-labelledby="cu-form-t" className="grid gap-5 rounded-lg border-2 border-marino-900 bg-superficie p-4 lg:p-6">
      <h2 id="cu-form-t" className="text-2xl font-bold text-marino-900">{c ? `Editar «${c.nombre}»` : "Nueva cuenta de cobro"}</h2>

      <fieldset>
        <legend className="mb-1.5 text-base font-semibold text-tinta">¿Qué vas a configurar?</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {TIPOS_CUENTA.map((t) => {
            const Icono = ICONO[t];
            return (
              <label key={t} className={cn("flex min-h-16 cursor-pointer items-center gap-3 rounded-lg border-2 px-4 py-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-marino-900", tipo === t ? "border-marino-900 bg-marino-900 text-white" : "border-linea-fuerte bg-superficie text-marino-900 hover:bg-marino-50")}>
                <input type="radio" name="cu-tipo" value={t} checked={tipo === t} onChange={() => setTipo(t)} className="sr-only" />
                <Icono aria-hidden="true" className="size-6 shrink-0" />
                <span className="text-lg font-bold">{ETIQUETA_TIPO[t]}</span>
              </label>
            );
          })}
        </div>
        <p className="mt-2 text-base text-tinta-suave">{AYUDA_TIPO[tipo]}</p>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="cu-nombre">Nombre para tu equipo</Label>
          <Input id="cu-nombre" name="nombre" required maxLength={60} defaultValue={c?.nombre ?? ""} placeholder={tipo === "qr" ? "QR Bancolombia" : tipo === "cuenta_bancaria" ? "Bancolombia ahorros" : ETIQUETA_TIPO[tipo]} aria-describedby="cu-nombre-a" />
          <p id="cu-nombre-a" className="mt-1 text-sm text-tinta-suave">Es el nombre que verán la recepción y el recibo. No escribas aquí el número de la cuenta.</p>
        </div>

        {tipo === "cuenta_bancaria" ? (
          <>
            <div><Label htmlFor="cu-banco">Banco</Label><Input id="cu-banco" name="banco" required maxLength={60} defaultValue={c?.banco ?? ""} placeholder="Bancolombia" /></div>
            <div><Label htmlFor="cu-tc">Tipo de cuenta</Label>
              <Select id="cu-tc" name="tipo_cuenta" required defaultValue={c?.tipo_cuenta ?? ""}><option value="" disabled>Elige una opción</option><option value="ahorros">Ahorros</option><option value="corriente">Corriente</option></Select></div>
            <div className="sm:col-span-2"><Label htmlFor="cu-num">Número de cuenta</Label><Input id="cu-num" name="numero_cuenta" required inputMode="numeric" autoComplete="off" maxLength={30} defaultValue={c?.numero_cuenta ?? ""} className="datos" /></div>
          </>
        ) : null}
        {tipo === "llave_breb" ? <div className="sm:col-span-2"><Label htmlFor="cu-llave">Llave Bre-B</Label><Input id="cu-llave" name="llave" required maxLength={100} autoComplete="off" defaultValue={c?.llave ?? ""} placeholder="@clinica, correo, celular o documento" /></div> : null}
        {tipo === "nequi" || tipo === "daviplata" ? <div className="sm:col-span-2"><Label htmlFor="cu-cel">Celular de {ETIQUETA_TIPO[tipo]}</Label><Input id="cu-cel" name="numero_cuenta" required inputMode="tel" autoComplete="off" maxLength={14} defaultValue={c?.numero_cuenta ?? ""} placeholder="3001234567" className="datos" /></div> : null}

        {tipo === "qr" ? <div className="sm:col-span-2"><Label htmlFor="cu-banco-qr">Banco o billetera (opcional)</Label><Input id="cu-banco-qr" name="banco" maxLength={60} defaultValue={c?.banco ?? ""} /></div> : null}

        <div><Label htmlFor="cu-titular">Titular de la cuenta</Label><Input id="cu-titular" name="titular" required maxLength={100} defaultValue={c?.titular ?? ""} placeholder="Nombre de la clínica o del dueño" /></div>
        <div><Label htmlFor="cu-doc">Documento o NIT del titular (opcional)</Label><Input id="cu-doc" name="documento_titular" maxLength={20} defaultValue={c?.documento_titular ?? ""} className="datos" /></div>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="cu-qr">{tipo === "qr" ? "Imagen del QR" : "Imagen del QR (opcional)"}</Label>
        <input
          id="cu-qr" type="file" accept="image/png,image/jpeg,image/webp"
          onChange={(e) => elegir(e.target.files?.[0] ?? null)}
          className="block min-h-11 w-full max-w-xl cursor-pointer rounded-lg border border-linea-fuerte bg-superficie text-base file:mr-3 file:min-h-11 file:cursor-pointer file:border-0 file:bg-marino-900 file:px-4 file:text-base file:font-semibold file:text-white"
        />
        <p className="text-sm text-tinta-suave">PNG, JPG o WebP de hasta 3 MB. Se muestra tal cual la subes: PascalDent no inventa códigos de pago.</p>
        <VistaPreviaQr archivo={archivo} local={local} actual={c?.qr_url ?? null} />
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
        <div><Label htmlFor="cu-ins">Indicaciones para el paciente (opcional)</Label><Input id="cu-ins" name="instrucciones" maxLength={300} defaultValue={c?.instrucciones ?? ""} placeholder="Ej.: envía el comprobante por este chat" /></div>
        <div><Label htmlFor="cu-orden">Orden</Label><Input id="cu-orden" name="orden" type="number" min={0} max={999} defaultValue={c?.orden ?? 100} className="datos" /></div>
      </div>

      {c ? <Alert tone="aviso" title="Cambiar el número o el QR es delicado">Cada cambio queda registrado con el valor anterior y el nuevo, y quién lo hizo.</Alert> : null}
      {error ? <Alert tone="peligro">{error}</Alert> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" className="min-h-14 px-8 text-lg" loading={ocupado} loadingText="Guardando…">Guardar cuenta</Button>
        <Button variant="fantasma" onClick={onCancelar} disabled={ocupado}>Cancelar</Button>
      </div>
    </form>
  );
}

function Tarjeta({ c, onEditar, onActivar, ocupado }: { c: CuentaCobro; onEditar: () => void; onActivar: (activa: boolean) => void; ocupado: boolean }) {
  const Icono = ICONO[c.tipo];
  const dato = datoParaCopiar(c);
  const [confirmando, setConfirmando] = useState(false);
  return (
    <li className={cn("grid gap-3 rounded-lg border bg-superficie p-4 sm:grid-cols-[auto_1fr_auto] sm:items-center", c.activa ? "border-linea-fuerte" : "border-linea bg-superficie-2")}>
      {c.qr_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.qr_url} alt={`QR de ${c.nombre}`} className="size-20 rounded-md border border-linea-fuerte bg-white object-contain p-1" />
      ) : (
        <span className="flex size-20 items-center justify-center rounded-md bg-marino-900 text-amarillo-400"><Icono aria-hidden="true" className="size-8" /></span>
      )}
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-xl font-bold text-marino-900">{c.nombre}{c.activa ? <Badge tone="exito">Activa</Badge> : <Badge tone="neutro">Inactiva</Badge>}</p>
        <p className="text-base text-tinta-suave">{ETIQUETA_TIPO[c.tipo]}{c.tipo === "cuenta_bancaria" ? ` · ${etiquetaDato(c)}` : ""}</p>
        {dato ? <p className="datos text-lg font-semibold text-tinta">{numeroLegible(dato)}</p> : <p className="text-base text-tinta">Solo imagen de QR</p>}
        <p className="text-base text-tinta">Titular: {c.titular}</p>
      </div>
      <div className="flex flex-wrap gap-2 sm:flex-col sm:items-stretch">
        <Button variant="secundario" onClick={onEditar} disabled={ocupado}><Pencil aria-hidden="true" className="size-5" />Editar</Button>
        {c.activa ? (
          confirmando ? (
            <div className="grid gap-2 rounded-lg border border-linea-fuerte bg-superficie p-2 text-sm">
              <p className="max-w-56">Dejará de ofrecerse al cobrar. Los recibos anteriores no cambian.</p>
              <div className="flex gap-2"><Button variant="peligro" onClick={() => { setConfirmando(false); onActivar(false); }} disabled={ocupado}>Inactivar</Button><Button variant="fantasma" onClick={() => setConfirmando(false)}>No</Button></div>
            </div>
          ) : <Button variant="fantasma" onClick={() => setConfirmando(true)} disabled={ocupado}>Inactivar</Button>
        ) : <Button variant="secundario" onClick={() => onActivar(true)} disabled={ocupado}>Reactivar</Button>}
      </div>
    </li>
  );
}

/** Configuración → Cuentas y QR: dónde recibe el dinero cada clínica. PascalDent solo muestra estos datos; no toca el dinero. */
export function CuentasView({ inicial }: { inicial: CuentaCobro[] }) {
  const [cuentas, setCuentas] = useState(inicial);
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function activar(c: CuentaCobro, activa: boolean) {
    setOcupado(true); setError(null); setAviso(null);
    const r = await conRespuesta(cambiarActivaCuenta(c.id, activa));
    setOcupado(false);
    if (!r.ok) return setError(r.error);
    setCuentas(r.cuentas);
    setAviso(activa ? `«${c.nombre}» vuelve a ofrecerse al cobrar.` : `«${c.nombre}» quedó inactiva. Ya no se ofrece al cobrar.`);
  }

  return (
    <div className="grid gap-5">
      <header>
        <h1 className="text-2xl font-bold text-marino-900">Cuentas y QR</h1>
        <p className="mt-1 max-w-3xl text-base text-tinta-suave">Aquí configuras dónde recibe el dinero tu clínica. El pago llega directo a tu cuenta: PascalDent no lo toca. En el consultorio, la recepción muestra el QR o los datos al paciente y confirma cuando el dinero llega.</p>
      </header>
      <p className="flex items-start gap-2 rounded-lg border border-linea bg-superficie p-3 text-base text-tinta"><ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-marino-800" />Solo el dueño y los administradores pueden cambiar estos datos, y cada cambio queda registrado con el valor anterior y el nuevo.</p>
      {aviso ? <Alert tone="exito">{aviso}</Alert> : null}
      {error ? <Alert tone="peligro">{error}</Alert> : null}

      {edicion ? (
        <Formulario key={edicion.cuenta?.id ?? "nueva"} edicion={edicion} onCancelar={() => setEdicion(null)} onGuardado={(c) => { setCuentas(c); setEdicion(null); setAviso("Cuenta guardada."); }} />
      ) : (
        <div><Button className="min-h-12 text-lg" onClick={() => { setEdicion({ cuenta: null, tipo: "qr" }); setAviso(null); setError(null); }}><Plus aria-hidden="true" className="size-5" />Agregar cuenta o QR</Button></div>
      )}

      {cuentas.length === 0 && !edicion ? (
        <section aria-labelledby="cu-vacio" className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-6">
          <h2 id="cu-vacio" className="text-xl font-bold text-marino-900">Todavía no hay cuentas configuradas</h2>
          <p className="mt-2 max-w-2xl text-base text-tinta-suave">Mientras no agregues ninguna, el cobro funciona como siempre: eliges el medio y registras el abono. Cuando agregues un QR o una cuenta, al recibir un abono aparecerá la opción «Mostrar QR o datos de la cuenta».</p>
        </section>
      ) : null}
      {cuentas.length > 0 ? (
        <ul aria-label="Cuentas de cobro" className="grid gap-3">
          {cuentas.map((c) => <Tarjeta key={c.id} c={c} ocupado={ocupado} onEditar={() => { setEdicion({ cuenta: c, tipo: c.tipo }); setAviso(null); setError(null); }} onActivar={(a) => void activar(c, a)} />)}
        </ul>
      ) : null}
    </div>
  );
}
