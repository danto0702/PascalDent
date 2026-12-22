export interface MedioPago {
  code: string;
  nombre: string;
  es_efectivo: boolean;
  requiere_referencia: boolean;
  orden: number;
}

export interface ItemCuenta { item_id: string; descripcion: string; diente: number | null; total: number; pagado: number; saldo: number }
export interface PlanCuenta {
  plan_id: string;
  numero: number;
  version: number;
  estado: string;
  aceptado_en: string | null;
  total: number;
  pagado: number;
  debe: number;
  items: ItemCuenta[];
}
export interface PagoCuenta {
  payment_id: string;
  receipt_id: string;
  numero: number;
  fecha: string;
  total: number;
  a_favor: number;
  estado: "vigente" | "anulado";
  usuario: string | null;
  medios: Array<{ medio: string; monto: number }>;
}
export type EstadoCuota = "pagada" | "parcial" | "pendiente" | "vencida";
export interface CuotaCuenta {
  installment_plan_id: string;
  plan_id: string;
  numero: number;
  fecha: string;
  valor: number;
  pagado: number;
  estado: EstadoCuota;
}
/** Estado de cuenta de un paciente (lo arma la base: total, pagado, debe y saldo a favor son suyos). */
export interface CuentaPaciente {
  total: number;
  pagado: number;
  debe: number;
  saldo_favor: number;
  planes: PlanCuenta[];
  pagos: PagoCuenta[];
  cuotas: CuotaCuenta[];
}

/** Copia inmutable de lo que dice el recibo (receipts.datos). */
export interface DatosRecibo {
  clinica: string;
  direccion: string | null;
  telefono: string | null;
  paciente: string;
  documento: string;
  cajero: string | null;
  fecha: string;
  medios: Array<{ medio: string; nombre: string; monto: number; referencia: string | null }>;
  conceptos: Array<{ descripcion: string; plan_numero: number; plan_version: number; monto: number; saldo_despues: number }>;
  total: number;
  asignado: number;
  a_favor: number;
  deuda_antes: number;
  deuda_despues: number;
  favor_antes: number;
  favor_despues: number;
  nota: string | null;
}
export interface Recibo {
  id: string;
  numero: number;
  estado: "vigente" | "anulado";
  created_at: string;
  anulado_en: string | null;
  anulado_motivo: string | null;
  payment_id: string;
  patient_id: string;
  datos: DatosRecibo;
}

export interface SesionCaja {
  id: string;
  user_id: string;
  usuario_nombre: string | null;
  base: number;
  estado: "abierta" | "cerrada";
  abierta_en: string;
  cerrada_en: string | null;
  conteo_efectivo: number | null;
  esperado_efectivo: number | null;
  diferencia: number | null;
  resumen: Array<{ medio: string; nombre: string; ingresos: number; egresos: number }> | null;
  nota_cierre: string | null;
}
export interface MovimientoCaja {
  id: string;
  session_id: string;
  tipo: "ingreso" | "egreso";
  origen: "manual" | "pago" | "anulacion" | "devolucion";
  medio: string;
  monto: number;
  referencia: string | null;
  motivo: string | null;
  payment_id: string | null;
  created_at: string;
  user_id: string | null;
  recibo: number | null;
  paciente: string | null;
}
export interface ResumenCaja {
  session_id: string;
  estado: string;
  base: number;
  esperado_efectivo: number;
  por_medio: Array<{ medio: string; nombre: string; ingresos: number; egresos: number }>;
}
export interface CuentaPorCobrar {
  patient_id: string;
  paciente: string;
  documento: string;
  telefono: string | null;
  deuda: number;
  pagado: number;
  saldo_favor: number;
  cuotas_vencidas: number;
  valor_vencido: number;
  proximo_vencimiento: string | null;
  ultimo_pago: string | null;
}
export interface FilaRecaudo {
  fecha: string;
  tipo: "ingreso" | "egreso";
  origen: "manual" | "pago" | "anulacion" | "devolucion";
  medio: string;
  monto: number;
  referencia: string | null;
  recibo: number | null;
  paciente: string | null;
  usuario_id: string | null;
  usuario: string | null;
  motivo: string | null;
}

/** Lo que necesita la pestaña «Cuenta» de la ficha. */
export interface DatosCuenta {
  cuenta: CuentaPaciente;
  medios: MedioPago[];
  /** Caja abierta del usuario (null = no tiene). */
  caja: { id: string; abierta_en: string } | null;
  paciente: { nombre: string; telefono: string | null };
  clinica: string;
  puedeCobrar: boolean;
  puedeAnular: boolean;
  flexibles: boolean;
}

export type Resultado<T> = ({ ok: true } & T) | { ok: false; error: string };
