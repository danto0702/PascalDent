"use client";

import { FileSignature, FileText } from "lucide-react";
import { useEffect, useState } from "react";
import { abrirConsentimientosRecepcion, firmarConsentimientoRecepcion } from "@/app/(app)/pacientes/clinica-actions";
import { FirmaPascalSign, type FirmaCapturada } from "@/components/pascalsign/firma-pascalsign";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LinkButton } from "@/components/ui/link-button";
import { Select } from "@/components/ui/select";
import { fechaHora } from "@/lib/historia/formato";
import { rellenarPlantilla } from "@/lib/historia/plantilla";
import type { DatosRecepcion } from "@/lib/historia/recepcion.server";
import { conRespuesta, MS_FIRMA } from "@/lib/respuesta";

/** Recepción: el paciente lee y firma en este equipo. No muestra nada de la historia clínica. */
export function ConsentimientosRecepcion({ patientId }: { patientId: string }) {
  const [datos, setDatos] = useState<DatosRecepcion | null>(null);
  const [falla, setFalla] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [nuevo, setNuevo] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    void conRespuesta(abrirConsentimientosRecepcion(patientId)).then((r) => {
      if (!vivo) return;
      if (r.ok) setDatos(r.datos);
      else setFalla(r.error);
    });
    return () => { vivo = false; };
  }, [patientId]);

  if (falla) return <Alert tone="peligro">{falla}</Alert>;
  if (!datos) return <p role="status" className="text-base text-tinta-suave">Abriendo los consentimientos…</p>;
  const listo = datos.plantillas.length > 0 && datos.profesionales.length > 0;

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-bold text-marino-900">Consentimientos</h2>
        {!abierto && listo ? <Button className="sm:ml-auto" onClick={() => { setAbierto(true); setNuevo(null); }}><FileSignature aria-hidden="true" className="size-5" />Firmar un consentimiento</Button> : null}
      </div>
      {!datos.profesionales.length ? <Alert tone="aviso">Falta registrar a los profesionales. Pídele al dueño o administrador que los agregue en Configuración, Agenda.</Alert> : null}
      {!datos.plantillas.length ? <Alert tone="aviso">La clínica no tiene consentimientos disponibles para firmar.</Alert> : null}
      {nuevo ? (
        <Alert tone="exito" title="Consentimiento firmado y guardado">
          <LinkButton href={`/pacientes/${patientId}/consentimientos/${nuevo}/pdf`} target="_blank" variant="secundario" className="mt-2"><FileText aria-hidden="true" className="size-5" />Abrir el PDF firmado</LinkButton>
        </Alert>
      ) : null}
      {abierto ? <Formulario patientId={patientId} datos={datos} onCancelar={() => setAbierto(false)} onFirmado={(d, id) => { setDatos(d); setNuevo(id); setAbierto(false); }} /> : null}

      <section aria-labelledby="rec-firmados" className="grid gap-2">
        <h3 id="rec-firmados" className="text-lg font-bold text-marino-900">Los que hiciste firmar</h3>
        {datos.firmados.length ? (
          <ul className="grid gap-2">
            {datos.firmados.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-linea bg-superficie p-3">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-base font-semibold text-tinta">{c.template_titulo}</p>
                  <p className="datos text-base text-tinta-suave">{fechaHora(c.firmado_en)} · Firmó {c.firmante_nombre}{c.profesional_nombre ? ` · Atiende ${c.profesional_nombre}` : ""}</p>
                </div>
                {c.anulado ? <Badge tone="peligro">Anulado</Badge> : <Badge tone="exito">Firmado</Badge>}
                <LinkButton href={`/pacientes/${patientId}/consentimientos/${c.id}/pdf`} target="_blank" variant="secundario" aria-label={`Abrir el PDF de ${c.template_titulo}`}><FileText aria-hidden="true" className="size-5" />PDF</LinkButton>
              </li>
            ))}
          </ul>
        ) : <p className="rounded-lg border border-dashed border-linea-fuerte p-4 text-base text-tinta-suave">Todavía no has hecho firmar consentimientos a este paciente. Los que hizo firmar el profesional no aparecen aquí.</p>}
      </section>
    </div>
  );
}

function Formulario({ patientId, datos, onCancelar, onFirmado }: { patientId: string; datos: DatosRecepcion; onCancelar: () => void; onFirmado: (d: DatosRecepcion, id: string | null) => void }) {
  const [plantillaId, setPlantillaId] = useState("");
  const [profesionalId, setProfesionalId] = useState(datos.profesionales.length === 1 ? datos.profesionales[0].id : "");
  const [explicado, setExplicado] = useState(false);
  const [quien, setQuien] = useState<"paciente" | "representante">("paciente");
  const [nombre, setNombre] = useState(datos.textos.paciente);
  const [documento, setDocumento] = useState(datos.numeroDocumento);
  const [parentesco, setParentesco] = useState("");
  const [firma, setFirma] = useState<FirmaCapturada | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const plantilla = datos.plantillas.find((p) => p.id === plantillaId);
  const profesional = datos.profesionales.find((p) => p.id === profesionalId);
  // La firma solo aparece cuando el texto que se lee ya está completo.
  const completo = !!plantilla && !!profesional && explicado;

  // La firma vale para el texto que se leyó: si cambia, se firma de nuevo.
  function cambiar(accion: () => void) { accion(); setFirma(null); setError(null); }
  function cambiaQuien(q: "paciente" | "representante") {
    cambiar(() => setQuien(q));
    setNombre(q === "paciente" ? datos.textos.paciente : "");
    setDocumento(q === "paciente" ? datos.numeroDocumento : "");
  }

  async function firmar() {
    if (!firma) return setError("Falta la firma.");
    setGuardando(true);
    setError(null);
    const r = await conRespuesta(firmarConsentimientoRecepcion(patientId, { plantillaId, profesionalId, firmante: { tipo: quien, nombre, documento, parentesco }, firmaPaciente: firma.png, metodoPaciente: firma.metodo }), MS_FIRMA);
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    onFirmado(r.datos, r.consentimientoId ?? null);
  }

  return (
    <section aria-labelledby="rec-firmar" className="grid gap-5 rounded-lg border-2 border-marino-900 bg-superficie p-4">
      <h3 id="rec-firmar" className="text-lg font-bold text-marino-900">Firmar un consentimiento</h3>
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <Label htmlFor="rec-plantilla">Consentimiento</Label>
          <Select id="rec-plantilla" value={plantillaId} onChange={(e) => cambiar(() => setPlantillaId(e.target.value))}>
            <option value="">Elige una opción</option>
            {datos.plantillas.map((p) => <option key={p.id} value={p.id}>{p.titulo}</option>)}
          </Select>
        </div>
        <div>
          <Label htmlFor="rec-profesional">Profesional que atiende</Label>
          <Select id="rec-profesional" value={profesionalId} onChange={(e) => cambiar(() => setProfesionalId(e.target.value))}>
            <option value="">Elige una opción</option>
            {datos.profesionales.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </Select>
        </div>
      </div>
      <label className="flex min-h-11 items-start gap-3 text-base">
        <input type="checkbox" className="mt-0.5 size-6 shrink-0 accent-marino-900" checked={explicado} onChange={(e) => cambiar(() => setExplicado(e.target.checked))} />
        <span>El profesional ya le explicó al paciente el tratamiento, los riesgos y las alternativas, y respondió sus dudas.</span>
      </label>

      {completo ? (
        <>
          <div>
            <p className="mb-1.5 text-base font-semibold">Pídele al paciente que lea el texto</p>
            <div tabIndex={0} role="region" aria-label="Texto del consentimiento" className="max-h-80 overflow-y-auto whitespace-pre-line rounded-lg border border-linea bg-superficie-2 p-4 text-lg leading-relaxed">{rellenarPlantilla(plantilla.cuerpo, { ...datos.textos, profesional: profesional.nombre })}</div>
          </div>
          <fieldset className="grid gap-3">
            <legend className="mb-1 text-base font-semibold">Quién firma (si es menor de edad o no puede firmar, su representante)</legend>
            <div role="group" aria-label="Quién firma" className="grid w-full grid-cols-2 gap-1 sm:w-fit">
              {([["paciente", "El paciente"], ["representante", "Un representante"]] as const).map(([id, t]) => (
                <button key={id} type="button" aria-pressed={quien === id} onClick={() => cambiaQuien(id)} className={`min-h-11 rounded-lg border-2 border-marino-900 px-4 py-1 text-base font-semibold ${quien === id ? "bg-marino-900 text-white" : "bg-superficie text-marino-900 hover:bg-marino-50"}`}>{t}</button>
              ))}
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div><Label htmlFor="rec-nombre">Nombre completo *</Label><Input id="rec-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={200} autoComplete="off" /></div>
              <div><Label htmlFor="rec-doc">Documento *</Label><Input id="rec-doc" value={documento} onChange={(e) => setDocumento(e.target.value)} maxLength={40} autoComplete="off" /></div>
              {quien === "representante" ? <div className="md:col-span-2"><Label htmlFor="rec-par">Parentesco o calidad *</Label><Input id="rec-par" value={parentesco} onChange={(e) => setParentesco(e.target.value)} maxLength={100} placeholder="Madre, padre, tutor…" /></div> : null}
            </div>
          </fieldset>
          <div>
            <p className="mb-1.5 text-base font-semibold">Firma {quien === "paciente" ? "del paciente" : "del representante"}</p>
            <FirmaPascalSign key={`${plantillaId}-${profesionalId}-${quien}`} etiqueta={quien === "paciente" ? "Firma del paciente" : "Firma del representante"} onChange={setFirma} nombreSugerido={nombre} />
          </div>
        </>
      ) : <p className="text-base text-tinta-suave">Completa lo anterior para mostrar el texto y la firma.</p>}

      {error ? <Alert tone="peligro">{error}</Alert> : null}
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => void firmar()} loading={guardando} loadingText="Guardando la firma…" disabled={!completo || !firma}>Guardar consentimiento firmado</Button>
        <Button variant="fantasma" onClick={onCancelar} disabled={guardando}>Cancelar</Button>
      </div>
    </section>
  );
}
