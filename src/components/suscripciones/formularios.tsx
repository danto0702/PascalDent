"use client";

import { useId, useState } from "react";
import { ajustarVencimiento, anularPago, guardarInstrucciones, registrarPago } from "@/app/admin/suscripciones/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { fechaLarga } from "@/lib/agenda/tiempo";
import { formatCop, type ActionResult } from "@/lib/admin-schemas";
import { conRespuesta } from "@/lib/respuesta";
import { desdeSugerido, hastaPeriodo, MEDIOS_SUSCRIPCION, type Suscripcion } from "@/lib/suscripciones";

const AREA = "w-full rounded-lg border border-linea-fuerte bg-superficie px-3 py-2 text-base text-tinta";
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Envío con estado: conserva lo escrito si falla. */
function useEnvio(accion: (f: FormData) => Promise<ActionResult>, alGuardar?: () => void) {
  const [estado, setEstado] = useState<ActionResult | null>(null);
  const [ocupado, setOcupado] = useState(false);
  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    setEstado(null);
    const r = await conRespuesta(accion(new FormData(e.currentTarget)));
    setEstado(r);
    setOcupado(false);
    if (r.ok) alGuardar?.();
  }
  const errores = (estado && !estado.ok ? estado.fieldErrors : undefined) ?? {};
  return { estado, ocupado, enviar, errores };
}

function Resultado({ estado }: { estado: ActionResult | null }) {
  if (!estado) return null;
  return estado.ok ? <Alert tone="exito">{estado.message}</Alert> : <Alert tone="peligro">{estado.error}</Alert>;
}

function Campo({ id, etiqueta, error, children }: { id: string; etiqueta: string; error?: string; children: React.ReactNode }) {
  return <div><Label htmlFor={id}>{etiqueta}</Label>{children}<FieldError id={`${id}-e`}>{error}</FieldError></div>;
}

/** Tras registrar, el formulario se cierra: así un segundo toque no cobra otro periodo. */
export function PagoForm({ s, hoy }: { s: Suscripcion; hoy: string }) {
  const [hecho, setHecho] = useState(false);
  if (hecho) return <div className="grid gap-3"><Alert tone="exito">Pago registrado.</Alert><div><Button variant="secundario" onClick={() => setHecho(false)}>Registrar otro pago</Button></div></div>;
  return <PagoCampos key={`${s.vence}-${s.valor_mes}`} s={s} hoy={hoy} alGuardar={() => setHecho(true)} />;
}

function PagoCampos({ s, hoy, alGuardar }: { s: Suscripcion; hoy: string; alGuardar: () => void }) {
  const id = useId();
  const [meses, setMeses] = useState(1);
  const [desde, setDesde] = useState(() => desdeSugerido(s.vence, hoy));
  const [valor, setValor] = useState(() => String(s.valor_mes ?? ""));
  // La misma llave en los reintentos: un doble toque o una red lenta no registran el pago dos veces.
  const [llave] = useState(() => crypto.randomUUID());
  const { estado, ocupado, enviar, errores } = useEnvio(registrarPago, alGuardar);
  if (s.valor_mes == null) return <Alert tone="aviso" title="Falta el precio del plan">Define el precio del plan {s.plan} en «Planes» para poder registrar pagos.</Alert>;
  const mes = s.valor_mes;
  return (
    <form onSubmit={enviar} noValidate className="grid gap-4">
      <input type="hidden" name="clinicId" value={s.clinic_id} />
      <input type="hidden" name="llave" value={llave} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo id={`${id}-m`} etiqueta="Meses que paga" error={errores.meses}>
          <Select id={`${id}-m`} name="meses" value={meses} onChange={(e) => { const n = Number(e.target.value); setMeses(n); setValor(String(mes * n)); }}>
            {[1, 2, 3, 6, 12, 24].map((n) => <option key={n} value={n}>{n === 1 ? "1 mes" : `${n} meses`}</option>)}
          </Select>
        </Campo>
        <Campo id={`${id}-d`} etiqueta="Empieza el" error={errores.desde}>
          <Input id={`${id}-d`} name="desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} invalid={Boolean(errores.desde)} />
        </Campo>
        <Campo id={`${id}-v`} etiqueta="Valor recibido (COP)" error={errores.valor}>
          <Input id={`${id}-v`} name="valor" inputMode="numeric" value={valor} onChange={(e) => setValor(e.target.value)} invalid={Boolean(errores.valor)} />
        </Campo>
        <Campo id={`${id}-f`} etiqueta="Fecha del pago" error={errores.pagadoEl}>
          <Input id={`${id}-f`} name="pagadoEl" type="date" max={hoy} defaultValue={hoy} invalid={Boolean(errores.pagadoEl)} />
        </Campo>
        <Campo id={`${id}-t`} etiqueta="Medio de pago" error={errores.medio}>
          <Select id={`${id}-t`} name="medio" defaultValue="transferencia">
            {Object.entries(MEDIOS_SUSCRIPCION).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </Select>
        </Campo>
        <Campo id={`${id}-r`} etiqueta="Número de comprobante (opcional)" error={errores.referencia}>
          <Input id={`${id}-r`} name="referencia" maxLength={80} autoComplete="off" />
        </Campo>
      </div>
      {s.estado_clinica === "suspendida" ? (
        <label className="flex min-h-11 items-center gap-3 text-base font-semibold"><input type="checkbox" name="reactivar" defaultChecked className="size-6" />Reactivar la clínica al registrar el pago</label>
      ) : null}
      <p className="rounded-lg bg-superficie-2 p-3 text-base" data-datos="">
        Valor calculado: <strong>{formatCop(mes * meses)}</strong>.{FECHA.test(desde) ? <> Queda cubierta hasta el <strong>{fechaLarga(hastaPeriodo(desde, meses), true)}</strong>.</> : null}
      </p>
      <Resultado estado={estado} />
      <div><Button type="submit" loading={ocupado} loadingText="Registrando…">Registrar pago</Button></div>
    </form>
  );
}

export function AjusteForm({ s, hoy }: { s: Suscripcion; hoy: string }) {
  const id = useId();
  const { estado, ocupado, enviar, errores } = useEnvio(ajustarVencimiento);
  return (
    <form onSubmit={enviar} noValidate className="grid gap-4">
      <input type="hidden" name="clinicId" value={s.clinic_id} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo id={`${id}-v`} etiqueta="Vence el" error={errores.vence}><Input id={`${id}-v`} name="vence" type="date" defaultValue={s.vence ?? hoy} invalid={Boolean(errores.vence)} /></Campo>
        <Campo id={`${id}-g`} etiqueta="Días de gracia" error={errores.gracia}><Input id={`${id}-g`} name="gracia" inputMode="numeric" defaultValue={s.gracia_dias} invalid={Boolean(errores.gracia)} /></Campo>
      </div>
      <Campo id={`${id}-m`} etiqueta="Motivo" error={errores.motivo}><Input id={`${id}-m`} name="motivo" maxLength={300} placeholder="Ej.: 15 días de prueba" autoComplete="off" invalid={Boolean(errores.motivo)} /></Campo>
      <Resultado estado={estado} />
      <div><Button type="submit" variant="secundario" loading={ocupado} loadingText="Guardando…">Guardar fecha</Button></div>
    </form>
  );
}

export function AnularPago({ clinicId, pagoId }: { clinicId: string; pagoId: string }) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const { estado, ocupado, enviar, errores } = useEnvio(anularPago);
  if (!abierto) return <Button variant="fantasma" className="text-peligro" onClick={() => setAbierto(true)}>Anular este pago</Button>;
  return (
    <form onSubmit={enviar} noValidate className="mt-2 grid gap-3">
      <input type="hidden" name="clinicId" value={clinicId} />
      <input type="hidden" name="pagoId" value={pagoId} />
      <Campo id={id} etiqueta="¿Por qué lo anulas?" error={errores.motivo}><Input id={id} name="motivo" maxLength={300} autoFocus autoComplete="off" invalid={Boolean(errores.motivo)} /></Campo>
      <Resultado estado={estado} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="peligro" loading={ocupado} loadingText="Anulando…">Anular pago</Button>
        <Button variant="fantasma" onClick={() => setAbierto(false)} disabled={ocupado}>Volver</Button>
      </div>
    </form>
  );
}

export function InstruccionesForm({ texto }: { texto: string }) {
  const id = useId();
  const { estado, ocupado, enviar } = useEnvio(guardarInstrucciones);
  return (
    <form onSubmit={enviar} noValidate className="grid gap-3">
      <div><Label htmlFor={id}>Cómo te pagan las clínicas</Label><textarea id={id} name="texto" rows={4} maxLength={600} defaultValue={texto} placeholder="Cuenta, llave Bre-B o Nequi, y a qué WhatsApp enviar el comprobante" className={AREA} /></div>
      <Resultado estado={estado} />
      <div><Button type="submit" variant="secundario" loading={ocupado} loadingText="Guardando…">Guardar instrucciones</Button></div>
    </form>
  );
}
