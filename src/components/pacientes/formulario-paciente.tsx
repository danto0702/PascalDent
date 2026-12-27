"use client";

import { ChevronDown, ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { actualizarPaciente, crearPaciente } from "@/app/(app)/pacientes/actions";
import { AvisoRecuperado, confirmarDescarte, useEnNavegador, useGuardarBorrador, useRecuperado } from "@/components/borrador/borradores";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import {
  POLITICA_DATOS_URL, REGIMEN_LABEL, REGIMENES, SEXO_LABEL, SEXOS, TIPO_DOCUMENTO_LABEL, TIPOS_DOCUMENTO, ZONA_LABEL, ZONAS,
  type CampoConfig, type CampoPaciente, type ConfigCampos,
} from "@/lib/pacientes/constantes";
import { validarPaciente } from "@/lib/pacientes/esquema";
import type { PacienteFila } from "@/lib/pacientes/tipos";
import { conRespuesta } from "@/lib/respuesta";
import { CampoRef } from "@/components/rips/campo-ref";
import { CampoMunicipio, type BuscadorMunicipio } from "./campo-municipio";
import type { Municipio } from "@/lib/pacientes/municipios";
import type { DatosRipsPaciente, ListaRef } from "@/lib/rips/datos";

type Valores = Partial<Record<Exclude<CampoPaciente, "consentimiento_datos">, string>>;
type Errores = Partial<Record<string, string>>;

const CAMPOS_TEXTO: ReadonlyArray<Exclude<CampoPaciente, "consentimiento_datos">> = [
  "tipo_documento", "numero_documento", "nombres", "apellidos", "fecha_nacimiento", "sexo", "genero", "telefono_movil", "telefono_fijo", "email",
  "direccion", "municipio_codigo", "zona", "eps", "regimen", "ocupacion", "acudiente_nombre", "acudiente_telefono", "acudiente_parentesco",
  "alertas_medicas", "observaciones",
];

function valoresIniciales(p?: PacienteFila): Valores {
  const v: Valores = { tipo_documento: "CC" };
  if (!p) return v;
  for (const c of CAMPOS_TEXTO) v[c] = (p[c] as string | null) ?? "";
  return v;
}

function Campo({ id, etiqueta, requerido, error, ayuda, children, className }: { id: string; etiqueta: string; requerido?: boolean; error?: string; ayuda?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Label htmlFor={id}>
        {etiqueta}
        {requerido ? <span aria-hidden="true" className="ml-1 text-peligro">*</span> : null}
      </Label>
      {children}
      {ayuda && !error ? <p id={`${id}-ayuda`} className="mt-1.5 text-sm text-tinta-suave">{ayuda}</p> : null}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

function Seccion({ titulo, descripcion, abierta, onAlternar, children }: { titulo: string; descripcion: string; abierta: boolean; onAlternar: () => void; children: React.ReactNode }) {
  const id = useId();
  return (
    <section className="rounded-lg border border-linea bg-superficie">
      <h3>
        <button type="button" aria-expanded={abierta} aria-controls={id} onClick={onAlternar} className="flex min-h-14 w-full items-center gap-3 rounded-lg px-4 py-2 text-left hover:bg-marino-50">
          <span className="min-w-0 flex-1">
            <span className="block text-base font-bold text-marino-900">{titulo}</span>
            <span className="block text-sm font-normal text-tinta-suave">{descripcion}</span>
          </span>
          <ChevronDown aria-hidden="true" className={cn("size-5 shrink-0 text-marino-800 transition-transform", abierta && "rotate-180")} />
        </button>
      </h3>
      <div id={id} hidden={!abierta} className="grid gap-5 border-t border-linea p-4 sm:grid-cols-2">
        {children}
      </div>
    </section>
  );
}

interface Props {
  config: ConfigCampos;
  /** Modo de interfaz de la clínica: en «simple» las secciones opcionales empiezan plegadas. */
  modo: string;
  /** Si viene, el formulario edita a ese paciente; si no, crea uno nuevo. */
  paciente?: PacienteFila;
  /** Listas para «Datos para RIPS». Sin ellas (feature apagada) la sección no existe. */
  rips?: Record<string, ListaRef> | null;
  /** Si la tabla de municipios está cargada, se busca por nombre; si no, se escribe el código como siempre. */
  municipios?: BuscadorMunicipio | null;
}

interface BorradorPaciente { v: Valores; consentimiento: boolean; datosRips: Partial<Record<string, string>>; municipio: Municipio | null }

/** Paciente nuevo con borrador. El borrador vive en el navegador: el servidor pinta el formulario vacío y al abrir se recupera. */
export function PacienteNuevo(props: Omit<Props, "paciente">) {
  const listo = useEnNavegador();
  return listo ? <ConBorrador {...props} /> : <FormularioPaciente {...props} />;
}
function ConBorrador(props: Omit<Props, "paciente">) {
  const recuperado = useRecuperado<BorradorPaciente>("paciente-nuevo");
  const [vuelta, setVuelta] = useState(0);
  return (
    <div className="grid gap-5">
      {recuperado && vuelta === 0 ? <AvisoRecuperado onDescartar={() => setVuelta(1)} /> : null}
      <FormularioPaciente key={vuelta} {...props} borrador={vuelta === 0 ? recuperado?.valor : undefined} />
    </div>
  );
}

const CAMPOS_RIPS = [
  { campo: "tipo_usuario_rips", tabla: "RIPSTipoUsuarioVersion2", etiqueta: "Tipo de usuario" },
  { campo: "pais_residencia", tabla: "Pais", etiqueta: "País de residencia" },
  { campo: "pais_origen", tabla: "Pais", etiqueta: "País de origen (nacimiento)" },
] as const;

export function FormularioPaciente({ config, modo, paciente, rips, municipios, borrador }: Props & { borrador?: BorradorPaciente }) {
  const router = useRouter();
  const base = useId();
  const [v, setV] = useState<Valores>(() => borrador?.v ?? valoresIniciales(paciente));
  const [consentimiento, setConsentimiento] = useState(borrador?.consentimiento ?? paciente?.consentimiento_datos ?? false);
  const [errores, setErrores] = useState<Errores>({});
  const [datosRips, setDatosRips] = useState(() => Object.fromEntries(CAMPOS_RIPS.map((c) => [c.campo, borrador?.datosRips[c.campo] ?? paciente?.[c.campo] ?? ""])) as Record<(typeof CAMPOS_RIPS)[number]["campo"], string>);
  const [aviso, setAviso] = useState<{ tono: "exito" | "peligro"; texto: string } | null>(null);
  const [manual, setManual] = useState<Record<string, boolean>>({});
  const [guardando, empezar] = useTransition();
  const [municipio, setMunicipio] = useState<Municipio | null>(borrador?.municipio ?? municipios?.actual ?? null);
  // Solo el paciente nuevo deja borrador; al editar una ficha lo guardado sigue ahí.
  const hay = !paciente && (consentimiento || Object.values(datosRips).some(Boolean) || Object.entries(v).some(([c, x]) => c !== "tipo_documento" && !!x?.trim()));
  const olvidar = useGuardarBorrador("paciente-nuevo", { v, consentimiento, datosRips, municipio } satisfies BorradorPaciente, hay);

  const id = (c: string) => `${base}-${c}`;
  const mostrar = (c: CampoConfig) => config[c].visible;
  const pide = (c: CampoConfig) => config[c].visible && config[c].requerido;
  const poner = (c: keyof Valores, valor: string) => {
    setV((prev) => ({ ...prev, [c]: valor }));
    if (errores[c]) setErrores((prev) => ({ ...prev, [c]: undefined }));
  };
  /** Propiedades de un <textarea>: igual que las de los demás campos, pero con aria-invalid en vez de `invalid`. */
  const propsArea = (c: keyof Valores, cfg?: CampoConfig) => {
    const { invalid, ...resto } = props(c, cfg);
    return { ...resto, "aria-invalid": invalid || undefined };
  };
  const props = (c: keyof Valores, cfg?: CampoConfig) => ({
    id: id(c),
    value: v[c] ?? "",
    invalid: Boolean(errores[c]),
    "aria-describedby": errores[c] ? `${id(c)}-error` : undefined,
    "aria-required": cfg && pide(cfg) ? true : undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => poner(c, e.target.value),
  });

  // Secciones opcionales: abiertas si el modo no es simple, si ya traen datos o si tienen un error.
  const secciones: Array<{ clave: string; titulo: string; descripcion: string; campos: CampoPaciente[]; visibles: CampoConfig[] }> = [
    { clave: "contacto", titulo: "Más datos de contacto", descripcion: "Teléfono fijo, dirección y municipio", campos: ["telefono_fijo", "direccion", "municipio_codigo", "zona"], visibles: ["telefono_fijo", "direccion", "municipio_codigo", "zona"] },
    { clave: "afiliacion", titulo: "Afiliación y otros datos", descripcion: "EPS, régimen, ocupación y género", campos: ["eps", "regimen", "ocupacion", "genero"], visibles: ["eps", "regimen", "ocupacion", "genero"] },
    { clave: "acudiente", titulo: "Acudiente", descripcion: "Quién acompaña al paciente", campos: ["acudiente_nombre", "acudiente_telefono", "acudiente_parentesco"], visibles: ["acudiente"] },
    { clave: "clinica", titulo: "Información clínica", descripcion: "Alertas médicas y observaciones", campos: ["alertas_medicas", "observaciones"], visibles: ["alertas_medicas", "observaciones"] },
  ];
  const abierta = (s: (typeof secciones)[number]) =>
    manual[s.clave] ?? (modo !== "simple" || s.campos.some((c) => Boolean((v as Record<string, string>)[c]) || errores[c]) || s.visibles.some(pide));

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setAviso(null);
    const entrada = { ...v, consentimiento_datos: consentimiento };
    const r = validarPaciente(entrada, config);
    if (!r.ok) {
      setErrores(r.errores);
      setAviso({ tono: "peligro", texto: "Revisa los datos marcados en rojo." });
      const primero = Object.keys(r.errores)[0];
      requestAnimationFrame(() => document.getElementById(id(primero))?.focus());
      return;
    }
    setErrores({});
    // Solo viaja lo que se pudo elegir: con la tabla sin cargar, el valor guardado no se toca.
    const elegibles = CAMPOS_RIPS.filter((c) => rips?.[c.tabla]?.cargada);
    const extra: DatosRipsPaciente | undefined = elegibles.length ? Object.fromEntries(elegibles.map((c) => [c.campo, datosRips[c.campo]])) : undefined;
    empezar(async () => {
      const res = paciente ? await conRespuesta(actualizarPaciente(paciente.id, entrada, extra)) : await conRespuesta(crearPaciente(entrada, extra));
      if (!res.ok) {
        setErrores(res.errores ?? {});
        setAviso({ tono: "peligro", texto: res.error });
        return;
      }
      if (paciente) {
        setAviso({ tono: "exito", texto: "Cambios guardados." });
        router.refresh();
      } else if ("id" in res) { olvidar(); router.push(`/pacientes/${res.id}`); }
    });
  }

  return (
    <form onSubmit={enviar} noValidate className="grid gap-5">
      <p className="text-sm text-tinta-suave"><span aria-hidden="true" className="font-bold text-peligro">*</span> Obligatorio</p>

      {/* En el orden de la recepción: documento, nombre, celular, nacimiento y correo. */}
      <div className="grid gap-5 rounded-lg border border-linea bg-superficie p-4 sm:grid-cols-2">
        <Campo id={id("numero_documento")} etiqueta="Documento" requerido error={errores.numero_documento ?? errores.tipo_documento} className="sm:col-span-2">
          <div className="grid gap-3 sm:grid-cols-[16rem_1fr]">
            <Select {...props("tipo_documento")} aria-label="Tipo de documento" id={id("tipo_documento")} invalid={Boolean(errores.tipo_documento)}>
              {TIPOS_DOCUMENTO.map((t) => <option key={t} value={t}>{t} · {TIPO_DOCUMENTO_LABEL[t]}</option>)}
            </Select>
            <Input {...props("numero_documento", "documento")} inputMode="text" autoComplete="off" autoCapitalize="characters" placeholder="Número de documento" aria-label="Número de documento" />
          </div>
        </Campo>
        <Campo id={id("nombres")} etiqueta="Nombres" requerido error={errores.nombres}>
          <Input {...props("nombres", "nombres")} autoComplete="off" autoCapitalize="words" />
        </Campo>
        <Campo id={id("apellidos")} etiqueta="Apellidos" requerido error={errores.apellidos}>
          <Input {...props("apellidos", "apellidos")} autoComplete="off" autoCapitalize="words" />
        </Campo>
        {mostrar("telefono_movil") ? (
          <Campo id={id("telefono_movil")} etiqueta="Teléfono móvil" requerido={pide("telefono_movil")} error={errores.telefono_movil} ayuda="10 dígitos, por ejemplo 300 123 4567. Sirve para WhatsApp y recordatorios.">
            <Input {...props("telefono_movil", "telefono_movil")} type="tel" inputMode="tel" autoComplete="off" />
          </Campo>
        ) : null}
        {mostrar("fecha_nacimiento") ? (
          <Campo id={id("fecha_nacimiento")} etiqueta="Fecha de nacimiento" requerido={pide("fecha_nacimiento")} error={errores.fecha_nacimiento}>
            <Input {...props("fecha_nacimiento", "fecha_nacimiento")} type="date" min="1900-01-01" />
          </Campo>
        ) : null}
        {mostrar("sexo") ? (
          <Campo id={id("sexo")} etiqueta="Sexo" requerido={pide("sexo")} error={errores.sexo}>
            <Select {...props("sexo", "sexo")}>
              <option value="">Sin indicar</option>
              {SEXOS.map((s) => <option key={s} value={s}>{SEXO_LABEL[s]}</option>)}
            </Select>
          </Campo>
        ) : null}
        {mostrar("email") ? (
          <Campo id={id("email")} etiqueta="Correo electrónico" requerido={pide("email")} error={errores.email}>
            <Input {...props("email", "email")} type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} />
          </Campo>
        ) : null}
      </div>

      {secciones.filter((s) => s.visibles.some(mostrar)).map((s) => (
        <Seccion key={s.clave} titulo={s.titulo} descripcion={s.descripcion} abierta={abierta(s)} onAlternar={() => setManual((m) => ({ ...m, [s.clave]: !abierta(s) }))}>
          {s.clave === "contacto" ? (
            <>
              {mostrar("telefono_fijo") ? (
                <Campo id={id("telefono_fijo")} etiqueta="Teléfono fijo" requerido={pide("telefono_fijo")} error={errores.telefono_fijo}>
                  <Input {...props("telefono_fijo", "telefono_fijo")} type="tel" inputMode="tel" autoComplete="off" />
                </Campo>
              ) : null}
              {mostrar("direccion") ? (
                <Campo id={id("direccion")} etiqueta="Dirección" requerido={pide("direccion")} error={errores.direccion}>
                  <Input {...props("direccion", "direccion")} autoComplete="off" />
                </Campo>
              ) : null}
              {mostrar("municipio_codigo") ? (
                municipios ? (
                  <Campo id={id("municipio_codigo")} etiqueta="Municipio" requerido={pide("municipio_codigo")} error={errores.municipio_codigo}>
                    <CampoMunicipio id={id("municipio_codigo")} valor={v.municipio_codigo ?? ""} actual={municipio} invalido={Boolean(errores.municipio_codigo)} onCambio={(x, m) => { poner("municipio_codigo", x); setMunicipio(m ?? null); }} />
                  </Campo>
                ) : (
                  <Campo id={id("municipio_codigo")} etiqueta="Municipio (código DIVIPOLA)" requerido={pide("municipio_codigo")} error={errores.municipio_codigo} ayuda="5 dígitos, por ejemplo 11001 para Bogotá.">
                    <Input {...props("municipio_codigo", "municipio_codigo")} inputMode="numeric" maxLength={5} autoComplete="off" />
                  </Campo>
                )
              ) : null}
              {mostrar("zona") ? (
                <Campo id={id("zona")} etiqueta="Zona" requerido={pide("zona")} error={errores.zona}>
                  <Select {...props("zona", "zona")}>
                    <option value="">Sin indicar</option>
                    {ZONAS.map((z) => <option key={z} value={z}>{ZONA_LABEL[z]}</option>)}
                  </Select>
                </Campo>
              ) : null}
            </>
          ) : null}
          {s.clave === "afiliacion" ? (
            <>
              {mostrar("eps") ? (
                <Campo id={id("eps")} etiqueta="EPS" requerido={pide("eps")} error={errores.eps}>
                  <Input {...props("eps", "eps")} autoComplete="off" />
                </Campo>
              ) : null}
              {mostrar("regimen") ? (
                <Campo id={id("regimen")} etiqueta="Régimen" requerido={pide("regimen")} error={errores.regimen}>
                  <Select {...props("regimen", "regimen")}>
                    <option value="">Sin indicar</option>
                    {REGIMENES.map((r) => <option key={r} value={r}>{REGIMEN_LABEL[r]}</option>)}
                  </Select>
                </Campo>
              ) : null}
              {mostrar("ocupacion") ? (
                <Campo id={id("ocupacion")} etiqueta="Ocupación" requerido={pide("ocupacion")} error={errores.ocupacion}>
                  <Input {...props("ocupacion", "ocupacion")} autoComplete="off" />
                </Campo>
              ) : null}
              {mostrar("genero") ? (
                <Campo id={id("genero")} etiqueta="Género" requerido={pide("genero")} error={errores.genero}>
                  <Input {...props("genero", "genero")} autoComplete="off" />
                </Campo>
              ) : null}
            </>
          ) : null}
          {s.clave === "acudiente" ? (
            <>
              <Campo id={id("acudiente_nombre")} etiqueta="Nombre del acudiente" requerido={pide("acudiente")} error={errores.acudiente_nombre}>
                <Input {...props("acudiente_nombre", "acudiente")} autoComplete="off" />
              </Campo>
              <Campo id={id("acudiente_telefono")} etiqueta="Teléfono del acudiente" requerido={pide("acudiente")} error={errores.acudiente_telefono}>
                <Input {...props("acudiente_telefono", "acudiente")} type="tel" inputMode="tel" autoComplete="off" />
              </Campo>
              <Campo id={id("acudiente_parentesco")} etiqueta="Parentesco" error={errores.acudiente_parentesco}>
                <Input {...props("acudiente_parentesco")} autoComplete="off" placeholder="Madre, padre, hijo…" />
              </Campo>
            </>
          ) : null}
          {s.clave === "clinica" ? (
            <>
              {mostrar("alertas_medicas") ? (
                <Campo id={id("alertas_medicas")} etiqueta="Alertas médicas" requerido={pide("alertas_medicas")} error={errores.alertas_medicas} ayuda="Alergias o condiciones que el equipo debe ver primero. Aparecen en rojo arriba de la ficha." className="sm:col-span-2">
                  <textarea {...propsArea("alertas_medicas", "alertas_medicas")} rows={3} className="min-h-24 w-full rounded-lg border border-linea-fuerte bg-superficie px-3.5 py-2 text-base text-tinta hover:border-marino-400" />
                </Campo>
              ) : null}
              {mostrar("observaciones") ? (
                <Campo id={id("observaciones")} etiqueta="Observaciones" requerido={pide("observaciones")} error={errores.observaciones} className="sm:col-span-2">
                  <textarea {...propsArea("observaciones", "observaciones")} rows={3} className="min-h-24 w-full rounded-lg border border-linea-fuerte bg-superficie px-3.5 py-2 text-base text-tinta hover:border-marino-400" />
                </Campo>
              ) : null}
            </>
          ) : null}
        </Seccion>
      ))}

      {rips ? (
        <fieldset className="grid gap-4 rounded-lg border border-linea bg-superficie p-4 sm:grid-cols-2">
          <legend className="px-1 text-lg font-bold text-marino-900">Datos para RIPS</legend>
          <p className="text-base text-tinta-suave sm:col-span-2">Los pide el Ministerio de Salud. No son obligatorios para guardar la ficha.</p>
          {CAMPOS_RIPS.map((c) => (
            <CampoRef key={c.campo} id={id(c.campo)} etiqueta={c.etiqueta} lista={rips[c.tabla]} valor={datosRips[c.campo]} onCambio={(x) => setDatosRips((d) => ({ ...d, [c.campo]: x }))} />
          ))}
        </fieldset>
      ) : null}

      <div className="rounded-lg border border-linea bg-superficie p-4">
        <label htmlFor={id("consentimiento")} className="flex min-h-11 cursor-pointer items-start gap-3">
          <input
            id={id("consentimiento")}
            type="checkbox"
            checked={consentimiento}
            onChange={(e) => setConsentimiento(e.target.checked)}
            className="mt-1 size-6 shrink-0 accent-marino-900"
          />
          <span className="text-base">
            <span className="font-semibold text-tinta">El paciente autoriza el tratamiento de sus datos personales y de salud.</span>
            <span className="mt-0.5 block text-sm text-tinta-suave">
              Ley 1581 de 2012. Marca la casilla solo si el paciente lo autorizó.{" "}
              <a href={POLITICA_DATOS_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-marino-700 underline underline-offset-2">
                Ver lo que autoriza el paciente
                <ExternalLink aria-hidden="true" className="size-4" />
              </a>
            </span>
          </span>
        </label>
        {paciente?.consentimiento_datos && paciente.consentimiento_fecha ? (
          <p className="mt-2 pl-9 text-sm text-tinta-suave">Autorizado el {new Date(paciente.consentimiento_fecha).toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "long", year: "numeric" })}.</p>
        ) : null}
      </div>

      {aviso ? <Alert tone={aviso.tono}>{aviso.texto}</Alert> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={guardando} loadingText="Guardando…" className="min-h-12 px-8 text-lg">
          {paciente ? "Guardar cambios" : "Crear paciente"}
        </Button>
        {!paciente ? (
          <Button variant="fantasma" className="min-h-12 text-lg" onClick={() => { if (!confirmarDescarte(hay)) return; olvidar(); router.push("/pacientes"); }}>Cancelar</Button>
        ) : null}
      </div>
    </form>
  );
}
