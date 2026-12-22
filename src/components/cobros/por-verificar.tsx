"use client";

import { Check, ExternalLink, FileText } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { verificarPago } from "@/app/(app)/caja/actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { PagoPorVerificar } from "@/lib/cobros/tipos";
import { fechaHora } from "@/lib/historia/formato";
import { conRespuesta } from "@/lib/respuesta";
import { formatoCop } from "@/lib/presupuestos/dinero";

/**
 * Caja → Por verificar: pagos por transferencia, QR, Bre-B, Nequi o Daviplata cuyo dinero aún no se ha confirmado en la cuenta de la clínica.
 * «Sí llegó» es de una sola vía y deja quién y cuándo. Si no llegó, se anula el pago (dueño o administrador) y sale de la lista.
 */
export function PorVerificar({ pagos, onCambio }: { pagos: PagoPorVerificar[]; onCambio: (p: PagoPorVerificar[]) => void }) {
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  async function sillego(p: PagoPorVerificar) {
    setOcupado(p.line_id); setError(null); setAviso(null);
    const r = await conRespuesta(verificarPago(p.line_id));
    setOcupado(null);
    if (!r.ok) return setError(r.error);
    onCambio(r.pagos);
    setAviso(`Verificado: ${formatoCop(p.monto)} del recibo N.º ${p.recibo}.`);
  }

  return (
    <div className="grid gap-4">
      <div>
        <h2 className="text-xl font-bold text-marino-900">{pagos.length === 0 ? "No hay pagos por verificar" : `${pagos.length} ${pagos.length === 1 ? "pago por verificar" : "pagos por verificar"}`}</h2>
        <p className="mt-1 max-w-3xl text-base text-tinta-suave">Revisa en la app o el extracto del banco que el dinero esté en la cuenta de la clínica y pulsa «Sí llegó». Si no llegó, anula el pago desde la cuenta del paciente (solo el dueño o un administrador): sale de esta lista.</p>
      </div>
      {aviso ? <Alert tone="exito">{aviso}</Alert> : null}
      {error ? <Alert tone="peligro">{error}</Alert> : null}
      {pagos.length === 0 ? <p className="rounded-lg border border-dashed border-linea-fuerte bg-superficie p-5 text-base text-tinta-suave">Todo está al día: cada pago por transferencia o QR ya se confirmó.</p> : (
        <ul className="grid gap-3">
          {pagos.map((p) => (
            <li key={p.line_id} className="grid gap-3 rounded-lg border-2 border-linea-fuerte bg-superficie p-4 md:grid-cols-[1fr_auto] md:items-center">
              <div className="min-w-0">
                <p className="datos text-3xl font-extrabold text-marino-900">{formatoCop(p.monto)}</p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-lg font-semibold text-tinta">
                  {p.medio_nombre}{p.cuenta ? <span className="font-normal text-tinta-suave">· {p.cuenta}</span> : null}
                </p>
                <p className="datos mt-0.5 flex flex-wrap items-center gap-2 text-base text-tinta">
                  {p.referencia ? <>Ref. {p.referencia}</> : <span className="text-tinta-suave">Sin referencia</span>}
                  {p.referencia_repetida ? <Badge tone="aviso">Referencia repetida</Badge> : null}
                </p>
                <p className="mt-1 text-base">
                  <Link href={`/pacientes/${p.patient_id}?pestana=cuenta`} className="font-bold text-marino-800 hover:underline">{p.paciente}</Link>
                  <span className="datos text-tinta-suave"> · recibo N.º {p.recibo} · {fechaHora(p.fecha)}{p.cobrado_por ? ` · cobró ${p.cobrado_por}` : ""}</span>
                </p>
                {p.comprobante_url ? (
                  <a href={p.comprobante_url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-11 items-center gap-1.5 font-semibold text-marino-800 underline"><FileText aria-hidden="true" className="size-5" />Ver comprobante<ExternalLink aria-hidden="true" className="size-4" /></a>
                ) : <p className="mt-1 text-sm text-tinta-suave">Sin foto de comprobante.</p>}
              </div>
              <Button className="min-h-14 px-8 text-lg" onClick={() => void sillego(p)} loading={ocupado === p.line_id} loadingText="Guardando…" disabled={ocupado !== null}><Check aria-hidden="true" className="size-6" />Sí llegó</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
