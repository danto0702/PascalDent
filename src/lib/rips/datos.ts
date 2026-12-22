/** Datos maestros de RIPS: validación compartida entre formularios y Server Actions. La base vuelve a exigirlo todo. */
import type { UsoLista } from "./referencias";

export const TIPOS_PAGADOR = [
  ["particular", "Particular (paga el paciente)"],
  ["eps_contributivo", "EPS, régimen contributivo"],
  ["eps_subsidiado", "EPS, régimen subsidiado"],
  ["prepagada", "Medicina prepagada"],
  ["complementario", "Plan complementario"],
  ["poliza", "Póliza de salud"],
  ["especial", "Régimen especial o de excepción"],
  ["arl", "ARL (riesgos laborales)"],
  ["soat", "SOAT (accidentes de tránsito)"],
  ["otro", "Otro"],
] as const;

export const TIPOS_DOCUMENTO_PROFESIONAL = [
  ["CC", "Cédula de ciudadanía"],
  ["CE", "Cédula de extranjería"],
  ["CD", "Carné diplomático"],
  ["PA", "Pasaporte"],
  ["SC", "Salvoconducto"],
  ["PE", "Permiso especial de permanencia"],
  ["DE", "Documento extranjero"],
  ["PT", "Permiso por protección temporal"],
] as const;

export interface Opcion { codigo: string; nombre: string; usos?: UsoLista[] }
export interface ListaRef { tabla: string; titulo: string; cargada: boolean; opciones: Opcion[] }

export const faltaTabla = (titulo: string) => `Falta cargar la tabla «${titulo}» en Administración.`;

/** Valores por defecto de la clínica y la tabla de donde sale cada uno. */
export const CAMPOS_POR_DEFECTO = [
  { campo: "modalidad_atencion", tabla: "ModalidadAtencion", etiqueta: "Modalidad de atención" },
  { campo: "grupo_servicios", tabla: "GrupoServicios", etiqueta: "Grupo de servicios" },
  { campo: "cod_servicio", tabla: "Servicios", etiqueta: "Servicio habilitado" },
  { campo: "finalidad_consulta", tabla: "RIPSFinalidadConsultaVersion2", etiqueta: "Finalidad de las consultas", uso: "consulta" },
  { campo: "finalidad_procedimiento", tabla: "RIPSFinalidadConsultaVersion2", etiqueta: "Finalidad de los procedimientos", uso: "procedimiento" },
  { campo: "causa_motivo", tabla: "RIPSCausaExternaVersion2", etiqueta: "Causa que motiva la atención", uso: "consulta" },
  { campo: "via_ingreso", tabla: "ViaIngresoUsuario", etiqueta: "Vía de ingreso", uso: "procedimiento" },
  { campo: "tipo_diagnostico", tabla: "RIPSTipoDiagnosticoPrincipalVersion2", etiqueta: "Tipo de diagnóstico habitual" },
  { campo: "zona_urbana", tabla: "ZonaVersion2", etiqueta: "Código para pacientes de zona urbana" },
  { campo: "zona_rural", tabla: "ZonaVersion2", etiqueta: "Código para pacientes de zona rural" },
] as const;

export type CampoPorDefecto = (typeof CAMPOS_POR_DEFECTO)[number]["campo"];

export const ETIQUETA_FALTANTE_CLINICA: Record<string, string> = {
  nit: "NIT", razon_social: "Razón social",
  ...Object.fromEntries(CAMPOS_POR_DEFECTO.map((c) => [c.campo, c.etiqueta])),
};

export type DatosFacturador = { nit: string | null; razon_social: string | null; factura_electronica: boolean } & Record<CampoPorDefecto, string | null>;

type Validacion<T> = { ok: true; datos: T } | { ok: false; error: string };

const texto = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
/** Código de tabla: se conserva como texto (ceros incluidos). "" = sin elegir; undefined = no válido. */
const codigo = (v: unknown): string | null | undefined => {
  const t = texto(v);
  return !t ? null : t.length <= 40 ? t : undefined;
};

export function validarFacturador(x: Record<string, unknown>): Validacion<DatosFacturador> {
  const nit = texto(x.nit).replace(/[.\s]/g, "");
  if (nit && !/^[0-9]{4,12}$/.test(nit)) return { ok: false, error: "El NIT son de 4 a 12 números, sin el dígito de verificación (lo que va después del guion)." };
  const razon = texto(x.razon_social).replace(/\s+/g, " ");
  if (razon.length > 200) return { ok: false, error: "La razón social admite hasta 200 caracteres." };
  const datos = { nit: nit || null, razon_social: razon || null, factura_electronica: x.factura_electronica !== false } as DatosFacturador;
  for (const c of CAMPOS_POR_DEFECTO) {
    const v = codigo(x[c.campo]);
    if (v === undefined) return { ok: false, error: `Revisa «${c.etiqueta}».` };
    datos[c.campo] = v;
  }
  return { ok: true, datos };
}

export function validarHabilitacion(v: unknown): Validacion<string | null> {
  const t = texto(v).replace(/\s/g, "");
  if (t && !/^[0-9]{12}$/.test(t)) return { ok: false, error: "El código de habilitación son exactamente 12 números (incluye los ceros del comienzo)." };
  return { ok: true, datos: t || null };
}

export function validarDocumentoProfesional(tipo: unknown, numero: unknown): Validacion<{ tipo_documento: string | null; numero_documento: string | null }> {
  const t = texto(tipo).toUpperCase();
  const n = texto(numero).replace(/[.\s-]/g, "").toUpperCase();
  if (!t && !n) return { ok: true, datos: { tipo_documento: null, numero_documento: null } };
  if (!TIPOS_DOCUMENTO_PROFESIONAL.some(([c]) => c === t)) return { ok: false, error: "Elige el tipo de documento." };
  if (!/^[A-Z0-9]{4,20}$/.test(n)) return { ok: false, error: "El número de documento va de 4 a 20 letras o números." };
  return { ok: true, datos: { tipo_documento: t, numero_documento: n } };
}

export interface DatosRipsPaciente { tipo_usuario_rips?: string | null; pais_residencia?: string | null; pais_origen?: string | null }

/** Solo valida lo que llega: un campo que la pantalla no mostró (tabla sin cargar) no se toca. Nada es obligatorio. */
export function validarRipsPaciente(x: unknown): Validacion<DatosRipsPaciente> {
  const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const datos: DatosRipsPaciente = {};
  if ("tipo_usuario_rips" in r) {
    const v = codigo(r.tipo_usuario_rips);
    if (v === undefined) return { ok: false, error: "Revisa el tipo de usuario." };
    datos.tipo_usuario_rips = v;
  }
  for (const c of ["pais_residencia", "pais_origen"] as const) {
    if (!(c in r)) continue;
    const t = texto(r[c]);
    if (t && !/^[0-9]{3}$/.test(t)) return { ok: false, error: "El país se indica con su código de 3 números." };
    datos[c] = t || null;
  }
  return { ok: true, datos };
}

export interface DatosRipsConvenio { tipo_pagador?: string | null; cobertura_plan?: string | null; modalidad_pago?: string | null }

export function validarRipsConvenio(x: unknown): Validacion<DatosRipsConvenio> {
  const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const datos: DatosRipsConvenio = {};
  if ("tipo_pagador" in r) {
    const t = texto(r.tipo_pagador);
    if (t && !TIPOS_PAGADOR.some(([c]) => c === t)) return { ok: false, error: "Elige quién paga el convenio." };
    datos.tipo_pagador = t || null;
  }
  for (const c of ["cobertura_plan", "modalidad_pago"] as const) {
    if (!(c in r)) continue;
    const v = codigo(r[c]);
    if (v === undefined) return { ok: false, error: "Revisa la cobertura y la modalidad de pago." };
    datos[c] = v;
  }
  return { ok: true, datos };
}

export const RIPS_APAGADO = "RIPS no está activo para tu usuario. Pídele a tu administrador que lo active.";

/** Mensaje para un error de la base relacionado con RIPS; null si no es de RIPS. */
export function mensajeRips(e: { code?: string; hint?: string }): string | null {
  if (e.hint === "codigo_rips") return "Un código elegido ya no está activo en la tabla del Ministerio. Actualiza la página y elige otro.";
  if (e.hint === "modulo_apagado") return RIPS_APAGADO;
  return null;
}

export interface Preparacion {
  tablas_faltantes: Array<{ code: string; nombre: string }>;
  clinica_faltantes: string[];
  sedes_sin_codigo: Array<{ id: string; nombre: string }>;
  profesionales_sin_documento: Array<{ id: string; nombre: string }>;
  pacientes_incompletos: {
    activos: number; total: number; fecha_nacimiento: number; sexo: number; municipio: number; zona: number; tipo_usuario: number;
    pais_residencia: number; pais_origen: number;
  };
  convenios_sin_pagador: Array<{ id: string; nombre: string }>;
}
