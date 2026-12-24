import type { CuentaCobro } from "./cuentas";

export interface MedioPago {
  code: string;
  nombre: string;
  es_efectivo: boolean;
  requiere_referencia: boolean;
  /** Transferencia, QR, Bre-B, Nequi y Daviplata: quedan «por verificar» hasta confirmar que el dinero llegó. */
  requiere_verificacion?: boolean;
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
  /** Membrete con que se emitió. Falta o viene vacío si la clínica aún no lo había configurado. */
  membrete?: { razon_social?: string | null; nit?: string | null; ciudad?: string | null; correo?: string | null; web?: string | null; pie?: string | null; logo_path?: string | null };
  clinica: string;
  direccion: string | null;
  telefono: string | null;
  paciente: string;
  documento: string;
  cajero: string | null;
  fecha: string;
  /** `cuenta` = nombre de la cuenta de cobro usada (nunca su número). Ausente en recibos anteriores a F3-3a. */
  medios: Array<{ medio: string; nombre: string; monto: number; referencia: string | null; cuenta?: string | null }>;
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
  /** Logotipo incrustado (data URL); solo se carga al mostrar un recibo, no en las listas. */
  logo?: string | null;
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
  /** Cuentas y QR activos que esta persona puede usar al cobrar (vacío si no hay o no tiene la función). */
  cuentas: CuentaCobro[];
  puedeVerificar: boolean;
  puedeConfigurarCuentas: boolean;
}

/** Pago por verificar: un medio que exige confirmar que el dinero llegó a la cuenta de la clínica. */
export interface PagoPorVerificar {
  line_id: string;
  payment_id: string;
  receipt_id: string;
  recibo: number;
  fecha: string;
  patient_id: string;
  paciente: string;
  medio: string;
  medio_nombre: string;
  monto: number;
  referencia: string | null;
  cuenta: string | null;
  /** Enlace temporal (firmado) al comprobante, si hay. */
  comprobante_url: string | null;
  referencia_repetida: boolean;
  cobrado_por: string | null;
}

/** Avisos al registrar un abono: no bloquean nada. */
export interface AvisosAbono {
  porVerificar: number;
  referenciasRepetidas: Array<{ medio: string; referencia: string; recibo: number }>;
}

export type Resultado<T> = ({ ok: true } & T) | { ok: false; error: string };
