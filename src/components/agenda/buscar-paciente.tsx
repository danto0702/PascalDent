"use client";

import { Search, UserPlus, X } from "lucide-react";
import { useEffect, useId, useImperativeHandle, useRef, useState, useTransition, type Ref } from "react";
import { buscarPacientesAgenda, crearPacienteRapido } from "@/app/(app)/agenda/actions";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { CAMPO_LABEL, CAMPOS_CONFIG, resolverConfig, SEXO_LABEL, SEXOS, TIPO_DOCUMENTO_LABEL, TIPOS_DOCUMENTO, type CampoConfig } from "@/lib/pacientes/constantes";
import type { PacienteBusqueda } from "@/lib/agenda/tipos";
import { repartirNombre } from "@/lib/pacientes/buscar";
import { conRespuesta, SIN_CARGA } from "@/lib/respuesta";

/** Campos obligatorios que el alta rápida sabe dibujar. El resto se completa en la ficha del paciente. */
const CAMPOS_RAPIDOS: Partial<Record<CampoConfig, { tipo: "text" | "tel" | "email" | "date" | "sexo"; clave: string }>> = {
  telefono_movil: { tipo: "tel", clave: "telefono_movil" },
  telefono_fijo: { tipo: "tel", clave: "telefono_fijo" },
  email: { tipo: "email", clave: "email" },
  fecha_nacimiento: { tipo: "date", clave: "fecha_nacimiento" },
  sexo: { tipo: "sexo", clave: "sexo" },
  direccion: { tipo: "text", clave: "direccion" },
  eps: { tipo: "text", clave: "eps" },
  ocupacion: { tipo: "text", clave: "ocupacion" },
};

/** Para que «Agendar cita» guarde también al paciente que se está escribiendo. Sin alta abierta, `crear` no existe. */
export interface AltaPaciente { crear: () => Promise<PacienteBusqueda | null> }

interface Props {
  alta: Ref<AltaPaciente>;
  paciente: PacienteBusqueda | null;
  onCambio: (p: PacienteBusqueda | null) => void;
  reglas: Array<{ campo: string; visible: boolean; requerido: boolean }>;
  error?: string;
}

export function BuscarPaciente({ alta, paciente, onCambio, reglas, error }: Props) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [items, setItems] = useState<PacienteBusqueda[] | null>(null);
  const [buscando, empezar] = useTransition();
  const [aviso, setAviso] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  const secuencia = useRef(0);

  useEffect(() => () => void (temporizador.current && clearTimeout(temporizador.current)), []);

  function cambiar(valor: string) {
    setTexto(valor);
    setAviso(null);
    if (temporizador.current) clearTimeout(temporizador.current);
    const mia = ++secuencia.current;
    if (valor.trim().length < 2) return void setItems(null);
    temporizador.current = setTimeout(() => {
      empezar(async () => {
        const r = await conRespuesta(buscarPacientesAgenda(valor), 25_000, SIN_CARGA);
        if (mia !== secuencia.current) return;
        if (!r.ok) return setAviso(r.error);
        setItems(r.items);
      });
    }, 300);
  }

  if (paciente) {
    return (
      <div>
        <Label>Paciente</Label>
        <div className="flex min-h-12 items-center gap-2 rounded-lg border border-marino-900 bg-marino-50 px-3.5 py-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-bold text-marino-900">{paciente.nombre}</p>
            <p className="datos truncate text-sm text-tinta-suave">{paciente.documento}{paciente.telefono ? ` · ${paciente.telefono}` : ""}</p>
          </div>
          <button type="button" onClick={() => { onCambio(null); setTexto(""); setItems(null); }} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-marino-800 hover:bg-marino-100" aria-label="Cambiar paciente">
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
      </div>
    );
  }

  if (nuevo) {
    return <PacienteRapido alta={alta} reglas={reglas} textoInicial={texto} onCancelar={() => setNuevo(false)} onCreado={(p) => { onCambio(p); setNuevo(false); }} />;
  }

  return (
    <div>
      <Label htmlFor={id}>Paciente</Label>
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-marino-700" />
        <Input id={id} type="search" value={texto} onChange={(e) => cambiar(e.target.value)} placeholder="Nombre, cédula o celular" autoComplete="off" invalid={!!error} aria-describedby={`${id}-ayuda`} className="pl-10" />
        {buscando ? <span className="absolute right-3 top-1/2 -translate-y-1/2"><Spinner label="Buscando" className="text-marino-700" /></span> : null}
      </div>
      <FieldError id={`${id}-error`}>{error}</FieldError>
      {aviso ? <Alert tone="aviso" className="mt-2">{aviso}</Alert> : null}
      {items ? (
        <ul id={`${id}-ayuda`} className="mt-2 divide-y divide-linea overflow-hidden rounded-lg border border-linea-fuerte bg-superficie" aria-label="Resultados de la búsqueda">
          {items.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onCambio(p)} className="flex min-h-14 w-full flex-col justify-center px-3.5 py-2 text-left hover:bg-amarillo-50">
                <span className="text-base font-semibold text-tinta">{p.nombre}</span>
                <span className="datos text-sm text-tinta-suave">{p.documento}{p.telefono ? ` · ${p.telefono}` : ""}</span>
              </button>
            </li>
          ))}
          {items.length >= 8 ? <li className="px-3.5 py-3 text-base text-tinta-suave">Hay más pacientes parecidos. Escribe el apellido o la cédula para encontrarlo.</li> : null}
          {items.length === 0 ? <li className="px-3.5 py-3 text-base text-tinta-suave">No encontramos a nadie con ese dato. Si es nuevo, créalo aquí abajo.</li> : null}
        </ul>
      ) : <p id={`${id}-ayuda`} className="mt-1.5 text-sm text-tinta-suave">Escribe al menos 2 letras o números.</p>}
      <Button variant="secundario" className="mt-3" onClick={() => setNuevo(true)}><UserPlus aria-hidden="true" className="size-5" />Crear paciente nuevo</Button>
    </div>
  );
}

function PacienteRapido({ alta, reglas, textoInicial, onCancelar, onCreado }: { alta: Ref<AltaPaciente>; reglas: Props["reglas"]; textoInicial: string; onCancelar: () => void; onCreado: (p: PacienteBusqueda) => void }) {
  const id = useId();
  const config = resolverConfig(reglas);
  const requeridos = CAMPOS_CONFIG.filter((c) => config[c].visible && config[c].requerido);
  const dibujables = requeridos.filter((c) => c in CAMPOS_RAPIDOS);
  const pendientes = requeridos.filter((c) => !["documento", "nombres", "apellidos"].includes(c) && !(c in CAMPOS_RAPIDOS));
  const soloNumeros = /^[0-9. ]+$/.test(textoInicial.trim());
  const [v, setV] = useState<Record<string, string>>({ tipo_documento: "CC", ...(soloNumeros ? { numero_documento: textoInicial.replace(/\D/g, "") } : repartirNombre(textoInicial)) });
  const [autoriza, setAutoriza] = useState(false);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const poner = (k: string) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));

  async function crear(): Promise<PacienteBusqueda | null> {
    if (guardando) return null;
    setError(null);
    setErrores({});
    setGuardando(true);
    try {
      const r = await conRespuesta(crearPacienteRapido({ ...v, consentimiento_datos: autoriza }));
      if (r.ok) {
        onCreado(r.paciente);
        return r.paciente;
      }
      setErrores(r.errores ?? {});
      setError(r.error);
      caja.current?.scrollIntoView({ block: "start" });
      return null;
    } finally {
      setGuardando(false);
    }
  }
  useImperativeHandle(alta, () => ({ crear }));

  const campo = (k: string, etiqueta: string, el: React.ReactNode) => (
    <div>
      <Label htmlFor={`${id}-${k}`}>{etiqueta}<span aria-hidden="true" className="ml-1 text-peligro">*</span></Label>
      {el}
      <FieldError id={`${id}-${k}-error`}>{errores[k]}</FieldError>
    </div>
  );

  return (
    // No es un <form>: ya está dentro del formulario de la cita. Intro crea al paciente, sin agendar todavía.
    <div
      ref={caja}
      role="group"
      aria-label="Crear paciente nuevo"
      data-alta-paciente=""
      className="grid scroll-mt-4 gap-3 rounded-lg border border-marino-900 bg-marino-50/50 p-3.5"
      onKeyDown={(e) => {
        if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
        e.preventDefault();
        void crear();
      }}
    >
      <p className="text-base font-bold text-marino-900">Paciente nuevo</p>
      <div className="grid grid-cols-[7.5rem_1fr] gap-2">
        <div>
          <Label htmlFor={`${id}-tipo_documento`}>Tipo</Label>
          <Select id={`${id}-tipo_documento`} value={v.tipo_documento ?? "CC"} onChange={poner("tipo_documento")}>
            {TIPOS_DOCUMENTO.map((t) => <option key={t} value={t} title={TIPO_DOCUMENTO_LABEL[t]}>{t}</option>)}
          </Select>
        </div>
        {campo("numero_documento", "Número de documento", <Input id={`${id}-numero_documento`} inputMode="text" autoComplete="off" value={v.numero_documento ?? ""} onChange={poner("numero_documento")} invalid={!!errores.numero_documento} />)}
      </div>
      {campo("nombres", "Nombres", <Input id={`${id}-nombres`} autoComplete="off" value={v.nombres ?? ""} onChange={poner("nombres")} invalid={!!errores.nombres} />)}
      {campo("apellidos", "Apellidos", <Input id={`${id}-apellidos`} autoComplete="off" value={v.apellidos ?? ""} onChange={poner("apellidos")} invalid={!!errores.apellidos} />)}
      {dibujables.map((c) => {
        const def = CAMPOS_RAPIDOS[c]!;
        if (def.tipo === "sexo") {
          return campo(def.clave, CAMPO_LABEL[c], (
            <Select id={`${id}-${def.clave}`} value={v[def.clave] ?? ""} onChange={poner(def.clave)} invalid={!!errores[def.clave]}>
              <option value="">Elige una opción</option>
              {SEXOS.map((s) => <option key={s} value={s}>{SEXO_LABEL[s]}</option>)}
            </Select>
          ));
        }
        return campo(def.clave, CAMPO_LABEL[c], <Input id={`${id}-${def.clave}`} type={def.tipo} inputMode={def.tipo === "tel" ? "tel" : undefined} autoComplete="off" value={v[def.clave] ?? ""} onChange={poner(def.clave)} invalid={!!errores[def.clave]} />);
      })}
      {pendientes.length ? <Alert tone="info">Tu clínica también pide {pendientes.map((c) => CAMPO_LABEL[c].toLowerCase()).join(", ")}. Se completa en la ficha del paciente; para crearlo desde aquí, pídele al administrador que no sea obligatorio.</Alert> : null}
      <label className="flex min-h-11 items-start gap-3 text-sm text-tinta">
        <input type="checkbox" checked={autoriza} onChange={(e) => setAutoriza(e.target.checked)} className="mt-1 size-5 shrink-0 accent-marino-900" />
        El paciente autoriza el tratamiento de sus datos personales (Ley 1581 de 2012).
      </label>
      {error ? <Alert tone="peligro" title="El paciente no se ha guardado">{error}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="secundario" onClick={() => void crear()} loading={guardando} loadingText="Guardando…">Guardar paciente</Button>
        <Button variant="fantasma" onClick={onCancelar} disabled={guardando}>Volver a buscar</Button>
      </div>
    </div>
  );
}
