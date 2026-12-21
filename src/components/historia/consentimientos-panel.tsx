"use client";

import { FileSignature, Printer } from "lucide-react";
import { useMemo, useState } from "react";
import { agregarNota } from "@/app/(app)/pacientes/historia-actions";
import { anularConsentimiento, firmarConsentimiento, guardarPlantilla } from "@/app/(app)/pacientes/clinica-actions";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LinkButton } from "@/components/ui/link-button";
import { Select } from "@/components/ui/select";
import { validarMotivo } from "@/lib/historia/entrada";
import { fechaHora } from "@/lib/historia/formato";
import { rellenarPlantilla } from "@/lib/historia/plantilla";
import type { DatosHistoria, PlantillaConsentimiento } from "@/lib/historia/tipos";
import { AreaTexto } from "./campos";
import { FirmaPad } from "./firma-pad";
import { BotonNota, NotasDe } from "./nota-aclaratoria";

function EditorPlantilla({ patientId, p, onDatos }: { patientId: string; p: PlantillaConsentimiento; onDatos: (d: DatosHistoria) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [titulo, setTitulo] = useState(p.titulo);
  const [cuerpo, setCuerpo] = useState(p.cuerpo);
  const [activo, setActivo] = useState(p.activo);
  const [revisado, setRevisado] = useState(!p.revision_legal_pendiente);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar() {
    setGuardando(true);
    setError(null);
    const r = await guardarPlantilla(patientId, p.id, { titulo, cuerpo, activo, revisado });
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    onDatos(r.datos);
    setAbierto(false);
  }

  return (
    <li className="rounded-lg border border-linea bg-superficie p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-base font-semibold">{p.titulo}</span>
        <span className="datos text-sm text-tinta-suave">versión {p.version}</span>
        {!p.activo ? <Badge tone="neutro">Desactivada</Badge> : null}
        {p.revision_legal_pendiente ? <Badge tone="aviso">Revisión legal pendiente</Badge> : <Badge tone="exito">Revisada</Badge>}
        <Button variant="secundario" className="ml-auto" onClick={() => setAbierto((a) => !a)} aria-expanded={abierto}>{abierto ? "Cerrar" : "Editar"}</Button>
      </div>
      {abierto ? (
        <div className="mt-3 grid gap-3">
          <div><Label htmlFor={`pl-t-${p.id}`}>Título</Label><Input id={`pl-t-${p.id}`} value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={200} /></div>
          <AreaTexto etiqueta="Texto del consentimiento" ayuda="Puedes usar {{paciente}}, {{documento}}, {{clinica}}, {{profesional}} y {{fecha}}: se reemplazan al firmar." valor={cuerpo} onChange={setCuerpo} max={20000} filas={12} />
          <label className="flex min-h-11 items-center gap-2 text-base"><input type="checkbox" className="size-5" checked={activo} onChange={(e) => setActivo(e.target.checked)} />Disponible para firmar</label>
          <label className="flex min-h-11 items-start gap-2 text-base"><input type="checkbox" className="mt-1 size-5" checked={revisado} onChange={(e) => setRevisado(e.target.checked)} />Este texto ya fue revisado por el asesor jurídico de la clínica</label>
          <p className="text-sm text-tinta-suave">Al guardar un cambio en el texto se crea una versión nueva. Los consentimientos ya firmados conservan el texto exacto que firmó el paciente.</p>
          {error ? <Alert tone="peligro">{error}</Alert> : null}
          <div><Button onClick={() => void guardar()} loading={guardando} loadingText="Guardando…">Guardar plantilla</Button></div>
        </div>
      ) : null}
    </li>
  );
}

export function ConsentimientosPanel({ patientId, datos, onDatos }: { patientId: string; datos: DatosHistoria; onDatos: (d: DatosHistoria) => void }) {
  const activas = datos.plantillas.filter((p) => p.activo);
  const [abierto, setAbierto] = useState(false);
  const [plantillaId, setPlantillaId] = useState("");
  const [quien, setQuien] = useState<"paciente" | "representante">("paciente");
  const [nombre, setNombre] = useState("");
  const [documento, setDocumento] = useState("");
  const [parentesco, setParentesco] = useState("");
  const [firma, setFirma] = useState<string | null>(null);
  const [conProfesional, setConProfesional] = useState(false);
  const [firmaProf, setFirmaProf] = useState<string | null>(null);
  const [claveFirma, setClaveFirma] = useState(0);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState<string | null>(null);
  const [anulando, setAnulando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");

  const plantilla = datos.plantillas.find((p) => p.id === plantillaId) ?? null;
  const texto = useMemo(() => (plantilla && datos.datosConsentimiento ? rellenarPlantilla(plantilla.cuerpo, datos.datosConsentimiento) : plantilla?.cuerpo ?? ""), [plantilla, datos.datosConsentimiento]);

  function abrir() {
    setAbierto(true);
    setNuevo(null);
    setError(null);
    setPlantillaId(activas[0]?.id ?? "");
    setQuien("paciente");
    setNombre(datos.datosConsentimiento?.paciente ?? "");
    setDocumento((datos.datosConsentimiento?.documento ?? "").replace(/^\S+\s/, ""));
    setParentesco("");
    setFirma(null); setFirmaProf(null); setConProfesional(false);
    setClaveFirma((k) => k + 1);
  }
  function cambiaQuien(q: "paciente" | "representante") {
    setQuien(q);
    if (q === "paciente") { setNombre(datos.datosConsentimiento?.paciente ?? ""); setDocumento((datos.datosConsentimiento?.documento ?? "").replace(/^\S+\s/, "")); }
    else { setNombre(""); setDocumento(""); }
  }

  async function firmar() {
    if (!firma) return setError("Falta la firma de quien firma el consentimiento.");
    if (conProfesional && !firmaProf) return setError("Falta la firma del profesional (o desmarca esa opción).");
    setGuardando(true);
    setError(null);
    const r = await firmarConsentimiento(patientId, { plantillaId, firmante: { tipo: quien, nombre, documento, parentesco }, firmaPaciente: firma, firmaProfesional: conProfesional ? firmaProf : null });
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    onDatos(r.datos);
    setNuevo(r.consentimientoId ?? null);
    setAbierto(false);
  }

  async function anular(id: string) {
    const falla = validarMotivo(motivo);
    if (falla) return setError(falla);
    setGuardando(true);
    const r = await anularConsentimiento(patientId, id, motivo);
    setGuardando(false);
    if (!r.ok) return setError(r.error);
    onDatos(r.datos);
    setAnulando(null); setMotivo(""); setError(null);
  }

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-bold text-marino-900">Consentimientos informados</h2>
        {datos.puedeEscribir && !abierto ? <Button className="ml-auto" onClick={abrir} disabled={!activas.length}><FileSignature aria-hidden="true" className="size-5" />Firmar un consentimiento</Button> : null}
      </div>
      {!datos.puedeEscribir ? <Alert tone="info">Tu rol puede consultar los consentimientos, pero no hacerlos firmar.</Alert> : null}
      {nuevo ? (
        <Alert tone="exito" title="Consentimiento firmado y guardado">
          <LinkButton href={`/pacientes/${patientId}/consentimientos/${nuevo}/imprimir`} target="_blank" variant="secundario" className="mt-2"><Printer aria-hidden="true" className="size-5" />Ver e imprimir (PDF) con la firma</LinkButton>
        </Alert>
      ) : null}

      {abierto ? (
        <section aria-labelledby="firmar-cons" className="grid gap-4 rounded-lg border-2 border-marino-900 bg-superficie p-4">
          <h3 id="firmar-cons" className="text-lg font-bold text-marino-900">Firmar un consentimiento</h3>
          <div>
            <Label htmlFor="cons-plantilla">1. Elija el consentimiento</Label>
            <Select id="cons-plantilla" value={plantillaId} onChange={(e) => setPlantillaId(e.target.value)}>{activas.map((p) => <option key={p.id} value={p.id}>{p.titulo}</option>)}</Select>
            {plantilla?.revision_legal_pendiente ? <p className="mt-1 text-sm text-aviso">Texto genérico: la clínica debe validarlo con su asesor jurídico (el dueño o administrador lo marca como revisado al editarlo).</p> : null}
          </div>

          <div>
            <p className="mb-1.5 text-base font-semibold">2. Pídale al paciente que lea el texto</p>
            <div tabIndex={0} role="region" aria-label="Texto del consentimiento" className="max-h-80 overflow-y-auto whitespace-pre-line rounded-lg border border-linea bg-superficie-2 p-4 text-lg leading-relaxed">{texto}</div>
          </div>

          <fieldset className="grid gap-3">
            <legend className="mb-1 text-base font-semibold">3. Quién firma (si es menor de edad o no puede firmar, su representante)</legend>
            <div role="group" aria-label="Quién firma" className="grid w-full grid-cols-2 gap-1 sm:w-fit">
              {([["paciente", "El paciente"], ["representante", "Un representante"]] as const).map(([id, t]) => (
                <button key={id} type="button" aria-pressed={quien === id} onClick={() => cambiaQuien(id)} className={`min-h-11 rounded-lg border-2 border-marino-900 px-4 py-1 text-base font-semibold ${quien === id ? "bg-marino-900 text-white" : "bg-superficie text-marino-900 hover:bg-marino-50"}`}>{t}</button>
              ))}
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div><Label htmlFor="cons-nombre">Nombre completo *</Label><Input id="cons-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={200} autoComplete="off" /></div>
              <div><Label htmlFor="cons-doc">Documento *</Label><Input id="cons-doc" value={documento} onChange={(e) => setDocumento(e.target.value)} maxLength={40} autoComplete="off" inputMode="numeric" /></div>
              {quien === "representante" ? <div className="md:col-span-2"><Label htmlFor="cons-par">Parentesco o calidad *</Label><Input id="cons-par" value={parentesco} onChange={(e) => setParentesco(e.target.value)} maxLength={100} placeholder="Madre, padre, tutor…" /></div> : null}
            </div>
          </fieldset>

          <div>
            <p className="mb-1.5 text-base font-semibold">4. Firma {quien === "paciente" ? "del paciente" : "del representante"}</p>
            <FirmaPad key={`p-${claveFirma}-${quien}`} etiqueta={quien === "paciente" ? "Firma del paciente" : "Firma del representante"} onChange={setFirma} />
          </div>
          <label className="flex min-h-11 items-center gap-2 text-base"><input type="checkbox" className="size-5" checked={conProfesional} onChange={(e) => setConProfesional(e.target.checked)} />También firma el profesional en esta pantalla (opcional)</label>
          {conProfesional ? <div><p className="mb-1.5 text-base font-semibold">Firma del profesional</p><FirmaPad key={`f-${claveFirma}`} etiqueta="Firma del profesional" onChange={setFirmaProf} alto={150} /></div> : null}

          {error ? <Alert tone="peligro">{error}</Alert> : null}
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => void firmar()} loading={guardando} loadingText="Guardando firma…" disabled={!firma || !plantillaId}>Firmar y guardar</Button>
            <Button variant="fantasma" onClick={() => setAbierto(false)} disabled={guardando}>Cancelar</Button>
          </div>
          <p className="text-sm text-tinta-suave">Al guardar se conserva una copia exacta del texto y la firma, con la fecha, la hora y un código de verificación (hash). No se pueden editar después.</p>
        </section>
      ) : null}

      <section aria-labelledby="cons-lista">
        <h3 id="cons-lista" className="mb-2 text-lg font-bold text-marino-900">Firmados</h3>
        {datos.consentimientos.length ? (
          <ul className="grid gap-3">
            {datos.consentimientos.map((c) => {
              const notas = datos.notas.filter((n) => n.target_table === "patient_consents" && n.target_id === c.id);
              return (
                <li key={c.id} className="rounded-lg border border-linea bg-superficie p-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h4 className="text-base font-bold text-marino-900">{c.template_titulo}</h4>
                    <span className="datos text-base">{fechaHora(c.firmado_en)}</span>
                    {c.anulacion ? <Badge tone="peligro">Anulado</Badge> : <Badge tone="exito">Firmado</Badge>}
                    <LinkButton href={`/pacientes/${patientId}/consentimientos/${c.id}/imprimir`} target="_blank" variant="secundario" className="ml-auto"><Printer aria-hidden="true" className="size-5" />Ver / imprimir</LinkButton>
                  </div>
                  <p className="mt-1 text-base">Firmó {c.firmante_nombre} <span className="datos text-tinta-suave">({c.firmante_documento})</span>{c.firmante_tipo === "representante" ? <> como representante ({c.firmante_parentesco})</> : null}{c.firma_profesional_path ? <>; firma también {c.profesional_nombre}</> : null}.</p>
                  <p className="datos mt-0.5 break-all text-sm text-tinta-suave">Hash: {c.documento_hash}</p>
                  {c.anulacion ? <p className="mt-1 text-base"><span className="font-semibold text-peligro">Anulado</span> por {c.anulacion.autor ?? "Usuario"} el {fechaHora(c.anulacion.created_at)}. Motivo: {c.anulacion.motivo}</p> : null}
                  <NotasDe notas={notas} />
                  {datos.puedeEscribir ? (
                    <div className="mt-2 flex flex-wrap items-start gap-2">
                      {!c.anulacion && anulando !== c.id ? <Button variant="fantasma" onClick={() => { setAnulando(c.id); setMotivo(""); setError(null); }}>Anular</Button> : null}
                      <BotonNota onGuardar={async (t) => { const x = await agregarNota(patientId, { tabla: "patient_consents", id: c.id }, t); if (!x.ok) return x.error; onDatos(x.datos); return null; }} />
                    </div>
                  ) : null}
                  {anulando === c.id ? (
                    <div className="mt-2 grid gap-2 rounded-lg border border-peligro-borde bg-peligro-fondo p-3">
                      <Label htmlFor={`cons-mot-${c.id}`}>Motivo de la anulación *</Label>
                      <Input id={`cons-mot-${c.id}`} value={motivo} onChange={(e) => setMotivo(e.target.value)} autoFocus />
                      <p className="text-sm text-tinta-suave">El consentimiento no se borra: queda marcado como anulado, con tu nombre y este motivo.</p>
                      {error ? <Alert tone="peligro">{error}</Alert> : null}
                      <div className="flex gap-2"><Button variant="peligro" onClick={() => void anular(c.id)} loading={guardando} loadingText="Anulando…">Anular consentimiento</Button><Button variant="fantasma" onClick={() => setAnulando(null)}>Cancelar</Button></div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : <p className="rounded-lg border border-dashed border-linea-fuerte p-4 text-base text-tinta-suave">Este paciente aún no tiene consentimientos firmados.</p>}
      </section>

      {datos.puedeEditarPlantillas ? (
        <section aria-labelledby="cons-plantillas" className="grid gap-2">
          <h3 id="cons-plantillas" className="text-lg font-bold text-marino-900">Plantillas de la clínica</h3>
          <p className="text-base text-tinta-suave">Los textos que vienen son generales. Revísalos con el asesor jurídico de la clínica y ajústalos a tu consultorio.</p>
          <ul className="grid gap-2">{datos.plantillas.map((p) => <EditorPlantilla key={`${p.id}-${p.version}`} patientId={patientId} p={p} onDatos={onDatos} />)}</ul>
        </section>
      ) : null}
    </div>
  );
}
