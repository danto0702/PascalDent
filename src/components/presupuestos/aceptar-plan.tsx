"use client";

import { useState } from "react";
import { aceptarPresupuesto } from "@/app/(app)/presupuestos/actions";
import { FirmaPascalSign, type FirmaCapturada } from "@/components/pascalsign/firma-pascalsign";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DatosPresupuestos } from "@/lib/presupuestos/datos";
import { formatoCop } from "@/lib/presupuestos/dinero";
import { tituloPlan } from "@/lib/presupuestos/resumen";
import type { PlanCompleto } from "@/lib/presupuestos/tipos";
import { conRespuesta, MS_FIRMA } from "@/lib/respuesta";

/**
 * Aceptación en la pantalla de la clínica. Firmar es simple y opcional: el paciente solo pone su firma en el recuadro
 * (sin cuentas, códigos ni enlaces). También se puede aceptar sin firma; queda registrado quién y cuándo.
 */
export function AceptarPlan({ patientId, plan, paciente, onDatos, onCerrar }: { patientId: string; plan: PlanCompleto; paciente: DatosPresupuestos["paciente"]; onDatos: (d: DatosPresupuestos) => void; onCerrar: () => void }) {
  const [firma, setFirma] = useState<FirmaCapturada | null>(null);
  const [otro, setOtro] = useState(false);
  const [nombre, setNombre] = useState(paciente.nombre);
  const [documento, setDocumento] = useState(paciente.documento.replace(/^\S+\s/, ""));
  const [parentesco, setParentesco] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function aceptar(conFirma: boolean) {
    if (conFirma && !firma) return setError("Falta la firma. Puedes firmar en el recuadro o aceptar sin firma.");
    setGuardando(true); setError(null);
    const r = await conRespuesta(aceptarPresupuesto(patientId, plan.id, {
      firma: conFirma ? firma?.png : null, metodo: firma?.metodo,
      firmante: conFirma || otro ? { tipo: otro ? "representante" : "paciente", nombre, documento, parentesco } : null,
    }), MS_FIRMA);
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    onDatos(r.datos);
    onCerrar();
  }

  return (
    <section aria-labelledby="ac-t" className="grid gap-4 rounded-lg border-2 border-amarillo-400 bg-superficie p-4 lg:p-5">
      <div>
        <h3 id="ac-t" className="text-xl font-bold text-marino-900">Aceptar el {tituloPlan(plan).toLowerCase()}</h3>
        <p className="mt-1 text-base text-tinta">Total a pagar: <strong className="datos text-lg text-marino-900">{formatoCop(plan.total)}</strong>. Revisa con el paciente los servicios y los valores antes de firmar.</p>
      </div>
      <div>
        <p className="mb-2 text-base font-semibold text-tinta">Firma del paciente (opcional)</p>
        <FirmaPascalSign etiqueta={`Firma de ${nombre || "quien acepta"}`} onChange={setFirma} nombreSugerido={nombre} disabled={guardando} />
      </div>
      <label className="flex min-h-11 items-center gap-2 text-base"><input type="checkbox" className="size-5" checked={otro} onChange={(e) => { setOtro(e.target.checked); setNombre(e.target.checked ? "" : paciente.nombre); setDocumento(e.target.checked ? "" : paciente.documento.replace(/^\S+\s/, "")); }} />Firma otra persona en nombre del paciente (por ejemplo, el padre o la madre de un menor)</label>
      {otro ? (
        <div className="grid gap-3 md:grid-cols-3">
          <div><Label htmlFor="ac-nombre">Nombre completo de quien firma</Label><Input id="ac-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={200} /></div>
          <div><Label htmlFor="ac-doc">Documento</Label><Input id="ac-doc" value={documento} onChange={(e) => setDocumento(e.target.value)} maxLength={40} className="datos" /></div>
          <div><Label htmlFor="ac-par">Parentesco o calidad</Label><Input id="ac-par" value={parentesco} onChange={(e) => setParentesco(e.target.value)} maxLength={100} placeholder="Madre, padre, tutor…" /></div>
        </div>
      ) : (
        <p className="text-base text-tinta-suave">Firma: <strong className="text-tinta">{paciente.nombre}</strong>, documento <span className="datos">{paciente.documento}</span>.</p>
      )}
      {error ? <Alert tone="peligro">{error}</Alert> : null}
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => void aceptar(true)} loading={guardando} loadingText="Guardando…" disabled={!firma}>Aceptar y guardar la firma</Button>
        <Button variant="secundario" onClick={() => void aceptar(false)} disabled={guardando}>Aceptar sin firma</Button>
        <Button variant="fantasma" onClick={onCerrar} disabled={guardando}>Cancelar</Button>
      </div>
      <p className="text-sm text-tinta-suave">Al aceptar, los servicios y precios quedan fijos. Si algo cambia después, se agregan ítems adicionales o se crea una versión nueva.</p>
    </section>
  );
}
