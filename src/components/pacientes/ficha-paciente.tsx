"use client";

import { CalendarDays, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { cambiarEstadoPaciente } from "@/app/(app)/pacientes/actions";
import { SinGuardar, useTieneBorrador } from "@/components/borrador/borradores";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { ESTADO_LABEL, ESTADO_TONO } from "@/lib/agenda/estados";
import { fechaCorta, fechaEnZona, fechaLarga, horaLegible, minutosDelDia } from "@/lib/agenda/tiempo";
import type { CitaProxima } from "@/lib/agenda/data.server";
import { REGIMEN_LABEL, SEXO_LABEL, TIPO_DOCUMENTO_LABEL, type ConfigCampos } from "@/lib/pacientes/constantes";
import { documentoLegible, nombreCompleto } from "@/lib/pacientes/formato";
import type { PacienteFila } from "@/lib/pacientes/tipos";
import { calcularEdad, formatearTelefono } from "@/lib/pacientes/validacion";
import { HistoriaView } from "@/components/historia/historia-view";
import { ConsentimientosRecepcion } from "@/components/historia/consentimientos-recepcion";
import { CuentaPacienteView } from "@/components/cobros/cuenta-paciente";
import { PresupuestosPaciente } from "@/components/presupuestos/presupuestos-paciente";
import { formatoCop } from "@/lib/presupuestos/dinero";
import type { BuscadorMunicipio } from "./campo-municipio";
import { FormularioPaciente } from "./formulario-paciente";
import type { ListaRef } from "@/lib/rips/datos";
import { conRespuesta } from "@/lib/respuesta";

const PESTANAS_BASE = [
  { id: "resumen", etiqueta: "Resumen" },
  { id: "datos", etiqueta: "Datos" },
] as const;
type PestanaId = "datos" | "resumen" | "historia" | "consentimientos" | "presupuestos" | "cuenta";

function Dato({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm font-semibold text-tinta-suave">{etiqueta}</dt>
      <dd className="datos mt-0.5 text-base text-tinta">{children || <span className="text-tinta-suave">Sin indicar</span>}</dd>
    </div>
  );
}

export function FichaPaciente({ paciente, config, modo, proximas, historia = false, firmaRecepcion = false, presupuestos = false, cuenta = false, saldo = null, pestanaInicial, planInicial, rips = null, municipios = null }: { paciente: PacienteFila; config: ConfigCampos; modo: string; proximas?: { citas: CitaProxima[]; timezone: string } | null; /** La pestaña Historia solo aparece si la feature y el rol lo permiten. */ historia?: boolean; /** Recepción: hace firmar consentimientos sin ver la historia. */ firmaRecepcion?: boolean; /** La pestaña Presupuestos solo aparece si la feature y el rol lo permiten. */ presupuestos?: boolean; /** La pestaña Cuenta (cobros) solo aparece si la feature y el rol lo permiten. */ cuenta?: boolean; /** Resumen de la cuenta para la pestaña Resumen (null si no hay acceso). */ saldo?: { debe: number; favor: number } | null; pestanaInicial?: string; planInicial?: string; /** Listas para «Datos para RIPS»; null si la feature está apagada. */ rips?: Record<string, ListaRef> | null; municipios?: BuscadorMunicipio | null }) {
  const PESTANAS: ReadonlyArray<{ id: PestanaId; etiqueta: string }> = [...PESTANAS_BASE, ...(historia ? [{ id: "historia" as const, etiqueta: "Historia" }] : []), ...(firmaRecepcion ? [{ id: "consentimientos" as const, etiqueta: "Consentimientos" }] : []), ...(presupuestos ? [{ id: "presupuestos" as const, etiqueta: "Presupuestos" }] : []), ...(cuenta ? [{ id: "cuenta" as const, etiqueta: "Cuenta" }] : [])];
  const router = useRouter();
  const pendiente: Partial<Record<PestanaId, boolean>> = { historia: useTieneBorrador(`anamnesis:${paciente.id}`, `evolucion:${paciente.id}`, `receta:${paciente.id}`), presupuestos: useTieneBorrador(`presupuesto:${paciente.id}`) };
  // La ficha abre en el resumen (próxima cita y saldo), no en el formulario. Un enlace puede pedir otra pestaña.
  const inicial: PestanaId = PESTANAS.find((t) => t.id === pestanaInicial)?.id ?? "resumen";
  const [pestana, setPestana] = useState<PestanaId>(inicial);
  const [confirmar, setConfirmar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cambiando, empezar] = useTransition();
  const [historiaAbierta, setHistoriaAbierta] = useState(inicial === "historia");
  const [presupuestosAbierta, setPresupuestosAbierta] = useState(inicial === "presupuestos");
  const [cuentaAbierta, setCuentaAbierta] = useState(inicial === "cuenta");
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const edad = calcularEdad(paciente.fecha_nacimiento);
  const activo = paciente.estado === "activo";

  function alternarEstado() {
    setError(null);
    empezar(async () => {
      const r = await conRespuesta(cambiarEstadoPaciente(paciente.id, activo ? "inactivo" : "activo"));
      if (!r.ok) return setError(r.error);
      setConfirmar(false);
      router.refresh();
    });
  }

  function teclas(e: React.KeyboardEvent, i: number) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const j = (i + (e.key === "ArrowRight" ? 1 : PESTANAS.length - 1)) % PESTANAS.length;
    setPestana(PESTANAS[j].id);
    if (PESTANAS[j].id === "historia") setHistoriaAbierta(true);
    if (PESTANAS[j].id === "presupuestos") setPresupuestosAbierta(true);
    if (PESTANAS[j].id === "cuenta") setCuentaAbierta(true);
    refs.current[PESTANAS[j].id]?.focus();
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-marino-900">{nombreCompleto(paciente)}</h1>
          <p className="datos mt-1 text-base text-tinta-suave">
            {TIPO_DOCUMENTO_LABEL[paciente.tipo_documento]} {documentoLegible(paciente.numero_documento)}
            {edad !== null ? ` · ${edad} años` : ""}
          </p>
        </div>
        {activo ? <Badge tone="exito">Activo</Badge> : <Badge tone="neutro">Inactivo</Badge>}
      </header>

      {error ? <Alert tone="peligro">{error}</Alert> : null}

      {paciente.alertas_medicas ? (
        <Alert tone="peligro" title="Alertas médicas">
          <p className="whitespace-pre-line">{paciente.alertas_medicas}</p>
        </Alert>
      ) : null}

      <div role="tablist" aria-label="Secciones de la ficha" className="flex flex-wrap gap-x-1 border-b border-linea-fuerte">
        {PESTANAS.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => void (refs.current[t.id] = el)}
            role="tab"
            type="button"
            id={`tab-${t.id}`}
            aria-selected={pestana === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={pestana === t.id ? 0 : -1}
            onClick={() => { setPestana(t.id); if (t.id === "historia") setHistoriaAbierta(true); if (t.id === "presupuestos") setPresupuestosAbierta(true); if (t.id === "cuenta") setCuentaAbierta(true); }}
            onKeyDown={(e) => teclas(e, i)}
            className={cn(
              "-mb-px min-h-12 rounded-t-lg border-b-4 px-3 max-sm:flex-auto sm:px-4 text-base font-semibold sm:px-6",
              pestana === t.id ? "border-amarillo-400 bg-superficie text-marino-900" : "border-transparent text-tinta-suave hover:bg-marino-50 hover:text-marino-900",
            )}
          >
            {t.etiqueta}
            {pendiente[t.id] && pestana !== t.id ? <SinGuardar /> : null}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="panel-datos" aria-labelledby="tab-datos" hidden={pestana !== "datos"}>
        <FormularioPaciente config={config} modo={modo} paciente={paciente} rips={rips} municipios={municipios} />
        <div className="mt-6 border-t border-linea pt-5">
          {confirmar ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-tinta">{activo ? "¿Inactivar a este paciente? No se borra nada." : "¿Reactivar a este paciente?"}</span>
              <Button variant={activo ? "peligro" : "primario"} onClick={alternarEstado} loading={cambiando} loadingText="Guardando…">{activo ? "Sí, inactivar" : "Sí, reactivar"}</Button>
              <Button variant="fantasma" onClick={() => setConfirmar(false)}>Cancelar</Button>
            </div>
          ) : (
            <Button variant="secundario" onClick={() => setConfirmar(true)}>{activo ? "Inactivar paciente" : "Reactivar paciente"}</Button>
          )}
        </div>
      </div>

      {historia ? (
        <div role="tabpanel" id="panel-historia" aria-labelledby="tab-historia" hidden={pestana !== "historia"}>
          {historiaAbierta ? <HistoriaView patientId={paciente.id} /> : null}
        </div>
      ) : null}

      {firmaRecepcion ? (
        <div role="tabpanel" id="panel-consentimientos" aria-labelledby="tab-consentimientos" hidden={pestana !== "consentimientos"}>
          {pestana === "consentimientos" ? <ConsentimientosRecepcion patientId={paciente.id} /> : null}
        </div>
      ) : null}

      {presupuestos ? (
        <div role="tabpanel" id="panel-presupuestos" aria-labelledby="tab-presupuestos" hidden={pestana !== "presupuestos"}>
          {presupuestosAbierta ? <PresupuestosPaciente patientId={paciente.id} planInicial={planInicial} /> : null}
        </div>
      ) : null}

      {cuenta ? (
        <div role="tabpanel" id="panel-cuenta" aria-labelledby="tab-cuenta" hidden={pestana !== "cuenta"}>
          {cuentaAbierta ? <CuentaPacienteView patientId={paciente.id} /> : null}
        </div>
      ) : null}

      <div role="tabpanel" id="panel-resumen" aria-labelledby="tab-resumen" hidden={pestana !== "resumen"} className="grid gap-5 lg:grid-cols-2">
        <section className="order-last rounded-lg border border-linea bg-superficie p-5 lg:col-span-2">
          <h2 className="text-lg font-bold text-marino-900">Datos de contacto</h2>
          <dl className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Dato etiqueta="Celular">{formatearTelefono(paciente.telefono_movil)}</Dato>
            <Dato etiqueta="Correo">{paciente.email}</Dato>
            <Dato etiqueta="Sexo">{paciente.sexo ? SEXO_LABEL[paciente.sexo] : ""}</Dato>
            <Dato etiqueta="EPS y régimen">{[paciente.eps, paciente.regimen ? REGIMEN_LABEL[paciente.regimen] : null].filter(Boolean).join(" · ")}</Dato>
          </dl>
        </section>
        <section className="rounded-lg border border-linea bg-superficie p-5">
          <h2 className="flex items-center gap-2 text-lg font-bold text-marino-900"><CalendarDays aria-hidden="true" className="size-5" />Próximas citas</h2>
          {proximas && proximas.citas.length ? (
            <ul className="mt-3 divide-y divide-linea">
              {proximas.citas.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="datos text-base font-semibold text-tinta first-letter:uppercase">{fechaLarga(fechaEnZona(c.inicio, proximas.timezone))}, {horaLegible(minutosDelDia(c.inicio, proximas.timezone))}</p>
                    <p className="truncate text-sm text-tinta-suave">{c.profesional}{c.motivo ? ` · ${c.motivo}` : ""}</p>
                  </div>
                  <Badge tone={ESTADO_TONO[c.estado]}>{ESTADO_LABEL[c.estado]}</Badge>
                  <Link href={`/agenda?fecha=${fechaEnZona(c.inicio, proximas.timezone)}`} className="min-h-11 content-center text-sm font-semibold" aria-label={`Ver en la agenda, ${fechaCorta(fechaEnZona(c.inicio, proximas.timezone))}`}>Ver en la agenda</Link>
                </li>
              ))}
            </ul>
          ) : proximas ? (
            <p className="mt-3 text-base text-tinta-suave">Este paciente no tiene citas próximas.</p>
          ) : (
            <p className="mt-3 text-base text-tinta-suave">La agenda no está disponible para tu usuario, por eso no podemos mostrar las citas.</p>
          )}
          {proximas && !activo ? <Alert tone="aviso" className="mt-3">Este paciente está inactivo. Si vuelve a la clínica, conviene reactivarlo antes de agendarle.</Alert> : null}
          {proximas ? (
            <Link href={`/agenda?paciente=${paciente.id}`} className="mt-3 inline-flex min-h-11 items-center justify-center rounded-lg border border-amarillo-500 bg-amarillo-400 px-5 text-base font-semibold text-marino-900 no-underline shadow-sm hover:bg-amarillo-300">Agendar una cita</Link>
          ) : null}
        </section>
        <section className="rounded-lg border border-linea bg-superficie p-5">
          <h2 className="flex items-center gap-2 text-lg font-bold text-marino-900"><Wallet aria-hidden="true" className="size-5" />Saldo</h2>
          {saldo ? (
            <>
              <p className="datos mt-3 text-3xl font-bold [overflow-wrap:anywhere] text-marino-900">{saldo.debe > 0 ? `Debe ${formatoCop(saldo.debe)}` : "Está al día"}</p>
              {saldo.favor > 0 ? <p className="datos mt-1 text-base font-semibold text-info">Saldo a favor: {formatoCop(saldo.favor)}</p> : null}
              <button type="button" onClick={() => { setPestana("cuenta"); setCuentaAbierta(true); }} className="mt-2 inline-flex min-h-11 items-center font-semibold text-marino-800 underline underline-offset-4">Ver la cuenta completa</button>
            </>
          ) : (
            <>
              <p className="datos mt-3 text-3xl font-bold text-tinta-suave" aria-label="Sin saldo disponible">—</p>
              <p className="mt-1 text-base text-tinta-suave">El saldo del paciente no está disponible para tu usuario.</p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
