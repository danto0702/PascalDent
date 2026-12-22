"use client";

import { MessageCircle, Printer } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { urlWhatsapp } from "@/lib/agenda/whatsapp";
import { textoReferenciaRepetida } from "@/lib/cobros/cuentas";
import { mensajeWhatsappRecibo } from "@/lib/cobros/recibo";
import type { AvisosAbono, Recibo } from "@/lib/cobros/tipos";
import { ReciboImpresion } from "./recibo-impresion";

const enlace = "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 py-2 text-base font-semibold no-underline";

/** Recibo recién generado: se ve en pantalla y se puede imprimir (media carta o tira) o enviar por WhatsApp (sin datos clínicos). */
export function ReciboConfirmado({ recibo, telefono, onCerrar, repetido = false, avisos }: { recibo: Recibo; telefono: string | null; onCerrar: () => void; repetido?: boolean; avisos?: AvisosAbono }) {
  const texto = mensajeWhatsappRecibo(recibo.datos, recibo.numero);
  const wa = urlWhatsapp(telefono, texto) ?? `https://wa.me/?text=${encodeURIComponent(texto)}`;
  const ruta = `/caja/recibos/${recibo.id}`;
  return (
    <section aria-labelledby="rc-t" className="grid gap-4 rounded-lg border-2 border-exito-borde bg-superficie p-4 lg:p-5">
      <Alert tone="exito" title={repetido ? "Este abono ya estaba registrado" : "Abono registrado"}>
        <span id="rc-t">Recibo de caja N.º {recibo.numero}. {repetido ? "No se cobró otra vez." : "Ya quedó en la cuenta del paciente y en la caja."}</span>
      </Alert>
      {avisos?.porVerificar ? <Alert tone="info" title="Pago por verificar">Caja o administración debe confirmar que el dinero llegó a la cuenta (Caja → Por verificar). El recibo ya salió.</Alert> : null}
      {avisos?.referenciasRepetidas.map((a, i) => <Alert key={i} tone="aviso" title="Referencia repetida">{textoReferenciaRepetida({ recibo: a.recibo })} Referencia: {a.referencia}.</Alert>)}
      <div className="flex flex-wrap gap-3">
        <a href={ruta} target="_blank" rel="noopener" className={cn(enlace, buttonVariants.primario)}><Printer aria-hidden="true" className="size-5" />Imprimir recibo</a>
        <a href={wa} target="_blank" rel="noopener noreferrer" className={cn(enlace, buttonVariants.secundario)}><MessageCircle aria-hidden="true" className="size-5" />Enviar por WhatsApp</a>
        <button type="button" onClick={onCerrar} className={cn(enlace, buttonVariants.fantasma)}>Listo</button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-linea bg-hueso p-3"><ReciboImpresion recibo={recibo} /></div>
    </section>
  );
}
