"use client";

import { ChevronDown, Pencil } from "lucide-react";
import { useState } from "react";
import { agregarNota, guardarAnamnesis } from "@/app/(app)/pacientes/historia-actions";
import { AvisoRecuperado, confirmarDescarte, useGuardarBorrador, useRecuperado } from "@/components/borrador/borradores";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { desdeVersion, anamnesisVacia, type EntradaAnamnesis } from "@/lib/historia/anamnesis";
import { fechaHora } from "@/lib/historia/formato";
import type { DatosHistoria } from "@/lib/historia/tipos";
import { AnamnesisForm } from "./anamnesis-form";
import { BotonNota, NotasDe } from "./nota-aclaratoria";
import { ResumenAnamnesis } from "./resumen-anamnesis";
import { conRespuesta } from "@/lib/respuesta";

export function AnamnesisPanel({ patientId, datos, onDatos }: { patientId: string; datos: DatosHistoria; onDatos: (d: DatosHistoria) => void }) {
  const vigente = datos.versiones[0] ?? null;
  const clave = `anamnesis:${patientId}`;
  const recuperado = useRecuperado<EntradaAnamnesis>(clave);
  const [actual, setActual] = useState<EntradaAnamnesis | null>(recuperado?.valor ?? null);
  const [vuelta, setVuelta] = useState(0);
  const base = vigente?.id ?? "nueva";
  const olvidar = useGuardarBorrador(clave, actual, actual !== null && datos.puedeEscribir, vuelta === 0 && recuperado ? recuperado.base : base);
  const [editando, setEditando] = useState((!vigente || !!recuperado) && datos.puedeEscribir);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>();

  async function guardar(e: EntradaAnamnesis) {
    setGuardando(true);
    setError(null);
    const r = await conRespuesta(guardarAnamnesis(patientId, e));
    setGuardando(false);
    if (!r.ok) {
      setErrores(r.errores);
      return setError(r.error);
    }
    olvidar();
    setActual(null);
    setVuelta((v) => v + 1);
    onDatos(r.datos);
    setEditando(false);
  }

  function descartar() {
    setActual(null);
    setVuelta((v) => v + 1);
    setErrores(undefined);
    setError(null);
  }

  const notasDe = (id: string) => datos.notas.filter((n) => n.target_table === "anamnesis_versions" && n.target_id === id);
  const nota = (id: string) => async (texto: string) => {
    const r = await conRespuesta(agregarNota(patientId, { tabla: "anamnesis_versions", id }, texto));
    if (!r.ok) return r.error;
    onDatos(r.datos);
    return null;
  };

  if (editando) {
    return (
      <div className="grid gap-4">
        <h2 className="text-2xl font-bold text-marino-900">{vigente ? `Nueva versión de la anamnesis (la ${vigente.version + 1})` : "Anamnesis"}</h2>
        {vigente ? <Alert tone="info">Partimos de la versión vigente. Al guardar se crea una versión nueva; la anterior queda intacta en el historial.</Alert> : null}
        {recuperado && vuelta === 0 ? <AvisoRecuperado cambio={recuperado.base !== base} onDescartar={descartar} /> : null}
        <AnamnesisForm key={vuelta} inicial={actual ?? (vigente ? desdeVersion(vigente) : anamnesisVacia())} onCambio={setActual} onGuardar={(e) => void guardar(e)} onCancelar={vigente ? () => { if (!confirmarDescarte(actual !== null)) return; descartar(); setEditando(false); } : undefined} guardando={guardando} errorGeneral={error} erroresServidor={errores} />
      </div>
    );
  }

  if (!vigente) {
    return (
      <div className="rounded-lg border border-dashed border-linea-fuerte p-6">
        <h2 className="text-xl font-bold text-marino-900">Este paciente aún no tiene anamnesis</h2>
        <p className="mt-1 text-base text-tinta-suave">{datos.puedeEscribir ? "Empieza el formulario: está en el orden en que se pregunta." : "Un profesional de la clínica debe llenarla."}</p>
        {datos.puedeEscribir ? <Button className="mt-4" onClick={() => setEditando(true)}>Llenar la anamnesis</Button> : null}
      </div>
    );
  }

  const anteriores = datos.versiones.slice(1);
  return (
    <div className="grid gap-5">
      <section aria-labelledby="anam-vigente" className="rounded-lg border border-linea bg-superficie p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="anam-vigente" className="text-2xl font-bold text-marino-900">Anamnesis vigente</h2>
          <Badge tone="marino">Versión {vigente.version}</Badge>
          <span className="datos text-sm text-tinta-suave">{vigente.autor ?? "Usuario"} · {fechaHora(vigente.created_at)}</span>
          {datos.puedeEscribir ? <Button variant="secundario" className="ml-auto" onClick={() => setEditando(true)}><Pencil aria-hidden="true" className="size-5" />Editar (crea una versión nueva)</Button> : null}
        </div>
        {vigente.alertas_medicas ? <Alert tone="peligro" title="Alertas médicas" className="mt-4">{vigente.alertas_medicas}</Alert> : null}
        <div className="mt-4"><ResumenAnamnesis v={vigente} /></div>
        <NotasDe notas={notasDe(vigente.id)} />
        {datos.puedeEscribir ? <div className="mt-2"><BotonNota onGuardar={nota(vigente.id)} /></div> : null}
      </section>

      {anteriores.length ? (
        <details className="rounded-lg border border-linea bg-superficie">
          <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-5 text-lg font-bold text-marino-900"><ChevronDown aria-hidden="true" className="size-5" />Historial de versiones ({anteriores.length})</summary>
          <ol className="divide-y divide-linea border-t border-linea">
            {anteriores.map((v) => (
              <li key={v.id}>
                <details className="group">
                  <summary className="flex min-h-12 cursor-pointer flex-wrap items-center gap-3 px-5 py-2 text-base">
                    <Badge>Versión {v.version}</Badge><span className="datos text-tinta-suave">{v.autor ?? "Usuario"} · {fechaHora(v.created_at)}</span>
                  </summary>
                  <div className="px-5 pb-4"><ResumenAnamnesis v={v} /><NotasDe notas={notasDe(v.id)} />{datos.puedeEscribir ? <div className="mt-2"><BotonNota onGuardar={nota(v.id)} /></div> : null}</div>
                </details>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </div>
  );
}
