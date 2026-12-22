import type { TipoDescuento } from "./dinero";

export type EstadoPlan = "borrador" | "presentado" | "aceptado" | "rechazado" | "vencido" | "en_curso" | "terminado" | "anulado";
export type EstadoItem = "pendiente" | "realizado" | "anulado";

export interface Servicio {
  id: string;
  nombre: string;
  cups_codigo: string | null;
  categoria: string | null;
  precio_base: number;
  duracion_min: number | null;
  activo: boolean;
}

export interface Convenio {
  id: string;
  nombre: string;
  entidad: string | null;
  nit: string | null;
  descuento_pct: number;
  vigencia_desde: string | null;
  vigencia_hasta: string | null;
  activo: boolean;
  /** Datos para RIPS (se editan solo con la feature «rips»). */
  tipo_pagador?: string | null;
  cobertura_plan?: string | null;
  modalidad_pago?: string | null;
}

export interface PrecioConvenio { agreement_id: string; service_id: string; precio: number }

export interface ItemPlan {
  id: string;
  plan_id: string;
  orden: number;
  service_id: string;
  descripcion: string;
  cups_codigo: string | null;
  diente: number | null;
  superficie: "V" | "L" | "M" | "D" | "O" | null;
  cantidad: number;
  precio_lista: number;
  precio_unitario: number;
  desc_tipo: TipoDescuento | null;
  desc_valor: number | null;
  bruto: number;
  descuento_monto: number;
  total: number;
  estado: EstadoItem;
  estado_motivo: string | null;
  realizado_en: string | null;
  adicional: boolean;
  origen_odontograma_id: string | null;
}

export interface Plan {
  id: string;
  patient_id: string;
  numero: number;
  version: number;
  reemplaza_a: string | null;
  professional_id: string | null;
  profesional_nombre: string | null;
  agreement_id: string | null;
  convenio_nombre: string | null;
  convenio_descuento_pct: number | null;
  estado: EstadoPlan;
  estado_motivo: string | null;
  vigencia_hasta: string;
  notas: string | null;
  subtotal: number;
  descuento_total: number;
  ahorro_convenio: number;
  total: number;
  total_aceptado: number | null;
  presentado_en: string | null;
  aceptado_en: string | null;
  created_at: string;
  updated_at: string;
}

export interface AceptacionPlan {
  id: string;
  plan_id: string;
  con_firma: boolean;
  firmante_tipo: "paciente" | "representante" | null;
  firmante_nombre: string | null;
  firmante_documento: string | null;
  firmante_parentesco: string | null;
  firma_metodo: "dibujada" | "escrita" | null;
  pdf_path: string | null;
  pdf_sha256: string | null;
  contenido_hash: string;
  total_aceptado: number;
  aceptado_en: string;
}

export interface PlanCompleto extends Plan {
  items: ItemPlan[];
  aceptacion: AceptacionPlan | null;
}

export interface PlanConPaciente extends Plan {
  paciente: string;
  documento: string;
}

/** Tratamiento «plan» del odontograma que se puede traer al presupuesto (solo lo ve quien puede leer la historia). */
export interface TratamientoOdonto {
  entry_id: string;
  diente: number;
  superficie: string | null;
  cups_codigo: string | null;
}

export type Resultado<T> = ({ ok: true } & T) | { ok: false; error: string };
