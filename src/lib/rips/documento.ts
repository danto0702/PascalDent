/** Todo lo que se necesita para revisar y armar el RIPS de un documento. Lo llena el servidor; la lógica es pura. */
import type { TipoDocumento } from "@/lib/pacientes/constantes";
import type { Referencias } from "./referencias";

export type TipoLinea = "consulta" | "procedimiento";

export interface ClinicaRips {
  nit: string | null;
  factura_electronica: boolean;
  zona_urbana: string | null;
  zona_rural: string | null;
}

export interface EncabezadoRips {
  num_factura: string;
  fecha_factura: string;
  total_factura: number;
  total_moderador: number;
  periodo_desde: string;
  periodo_hasta: string;
  cobertura_plan: string | null;
  modalidad_pago: string | null;
  sede_nombre: string;
  codigo_habilitacion: string | null;
}

export interface PacienteRips {
  id: string;
  nombre: string;
  tipo_documento: TipoDocumento;
  numero_documento: string;
  fecha_nacimiento: string | null;
  sexo: "H" | "M" | "I" | null;
  municipio_codigo: string | null;
  zona: "U" | "R" | null;
  pais_residencia: string | null;
  pais_origen: string | null;
  tipo_usuario: string | null;
  incapacidad: boolean;
  registro_siras: string | null;
}

export interface LineaRips {
  id: string;
  patient_id: string;
  tipo: TipoLinea;
  cups: string | null;
  descripcion: string;
  diente: number | null;
  /** Instante de la atención (ISO). */
  fecha: string;
  profesional_nombre: string | null;
  prof_tipo_doc: string | null;
  prof_num_doc: string | null;
  dx_principal: string | null;
  dx_rel1: string | null;
  dx_rel2: string | null;
  dx_rel3: string | null;
  tipo_dx: string | null;
  finalidad: string | null;
  causa: string | null;
  modalidad: string | null;
  grupo: string | null;
  servicio: string | null;
  via: string | null;
  autorizacion: string | null;
  vr_servicio: number;
  concepto_recaudo: string | null;
  valor_moderador: number;
  num_fev_moderador: string | null;
}

export interface Cie10Rips { aplica_sexo: number | null; edad_min: number | null; edad_max: number | null; activo: boolean }

export interface DocumentoRips {
  ahora: Date;
  clinica: ClinicaRips;
  encabezado: EncabezadoRips;
  pacientes: PacienteRips[];
  lineas: LineaRips[];
  refs: Referencias;
  /** Si el catálogo CIE-10 está cargado, todo diagnóstico debe estar en él. */
  cie10Cargado: boolean;
  /** Solo los diagnósticos usados. */
  cie10: Map<string, Cie10Rips>;
}

/** «aaaa-mm-dd hh:mm» en hora de Colombia (UTC-5, sin horario de verano). */
export function fechaHoraColombia(iso: string | Date): string {
  const d = new Date(new Date(iso).getTime() - 5 * 3600_000);
  return d.toISOString().slice(0, 16).replace("T", " ");
}
export const fechaColombia = (iso: string | Date): string => fechaHoraColombia(iso).slice(0, 10);
