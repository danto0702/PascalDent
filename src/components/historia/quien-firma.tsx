"use client";

import { Alert } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { firmanteDe, type DatosFirmante, type PacienteQueFirma } from "@/lib/historia/firmante";

/** «Quién firma»: el paciente o su representante. Si es menor, propone al representante con los datos del acudiente; si firma el menor, pide el motivo. */
export function QuienFirma({ prefijo, titulo, paciente, valor, onCambio, onQuien }: {
  prefijo: string; titulo: string; paciente: PacienteQueFirma; valor: DatosFirmante;
  onCambio: (v: DatosFirmante) => void;
  /** Cambió la persona: la firma que ya se hizo no vale para otra. */
  onQuien: (v: DatosFirmante) => void;
}) {
  const id = (c: string) => `${prefijo}-${c}`;
  const esRep = valor.tipo === "representante";
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1 text-base font-semibold">{titulo}</legend>
      <div role="group" aria-label="Quién firma" className="grid w-full grid-cols-2 gap-1 sm:w-fit">
        {([["paciente", "El paciente"], ["representante", "Un representante"]] as const).map(([t, rotulo]) => (
          <button key={t} type="button" aria-pressed={valor.tipo === t} onClick={() => { if (valor.tipo !== t) onQuien(firmanteDe(t, paciente)); }} className={`min-h-11 rounded-lg border-2 border-marino-900 px-4 py-1 text-base font-semibold ${valor.tipo === t ? "bg-marino-900 text-white" : "bg-superficie text-marino-900 hover:bg-marino-50"}`}>{rotulo}</button>
        ))}
      </div>
      {paciente.menor && esRep ? <Alert tone="info">El paciente es menor de edad: firma su madre, su padre o quien lo represente.{paciente.acudiente ? " Trajimos el acudiente de la ficha; revisa los datos y escribe su documento." : " La ficha no tiene acudiente: escribe sus datos."}</Alert> : null}
      <div className="grid gap-3 md:grid-cols-2">
        <div><Label htmlFor={id("nombre")}>Nombre completo *</Label><Input id={id("nombre")} value={valor.nombre} onChange={(e) => onCambio({ ...valor, nombre: e.target.value })} maxLength={200} autoComplete="off" /></div>
        <div><Label htmlFor={id("doc")}>Documento *</Label><Input id={id("doc")} value={valor.documento} onChange={(e) => onCambio({ ...valor, documento: e.target.value })} maxLength={40} autoComplete="off" /></div>
        {esRep ? <div className="md:col-span-2"><Label htmlFor={id("par")}>Parentesco o calidad *</Label><Input id={id("par")} value={valor.parentesco ?? ""} onChange={(e) => onCambio({ ...valor, parentesco: e.target.value })} maxLength={100} placeholder="Madre, padre, tutor…" /></div> : null}
      </div>
      {paciente.menor && !esRep ? (
        <Alert tone="aviso" title="El paciente es menor de edad">
          <p>Lo normal es que firme su representante. Si aun así firma el menor, escribe por qué: queda guardado con el consentimiento.</p>
          <div className="mt-2"><Label htmlFor={id("motivo")}>Motivo por el que firma el menor *</Label><Input id={id("motivo")} value={valor.motivoMenor ?? ""} onChange={(e) => onCambio({ ...valor, motivoMenor: e.target.value })} maxLength={300} autoComplete="off" /></div>
        </Alert>
      ) : null}
    </fieldset>
  );
}
