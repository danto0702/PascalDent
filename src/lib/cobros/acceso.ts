/** Roles (espejo de can_collect / can_view_account / is_clinic_admin en la migración 20261222000002_cobros.sql). La base vuelve a exigirlos. */
export const ROLES_COBRAR = ["owner", "admin", "recepcion", "auxiliar", "caja"] as const;
export const ROLES_VER_CUENTA = ["owner", "admin", "profesional", "recepcion", "auxiliar", "caja"] as const;
export const ROLES_ANULAR = ["owner", "admin"] as const;
export const ROLES_REPORTE = ["owner", "admin", "caja"] as const;
export const ROLES_VER_TODAS_LAS_CAJAS = ["owner", "admin", "caja"] as const;
/** Confirman que el dinero llegó a la cuenta (espejo de can_verify_payments en 20261222000003_cuentas_cobro.sql). La recepción cobra pero no confirma. */
export const ROLES_VERIFICAR = ["owner", "admin", "caja"] as const;
/** Crean y editan las cuentas y QR de la clínica (is_clinic_admin). */
export const ROLES_CONFIGURAR_CUENTAS = ["owner", "admin"] as const;

export interface AccesoCobros {
  /** Ve el estado de cuenta (el profesional lo ve, pero no cobra). */
  puedeVer: boolean;
  puedeCobrar: boolean;
  /** Anula pagos y devuelve saldo a favor: solo dueño y administrador. */
  puedeAnular: boolean;
  /** Varios medios, reparto manual, saldo a favor y cuotas. Sin esto: un solo medio y reparto automático. */
  flexibles: boolean;
  puedeReporte: boolean;
  veTodasLasCajas: boolean;
  /** Cobra con QR o cuenta de la clínica (feature «pago_qr»): ve las cuentas activas y las usa al recibir un abono. */
  puedeUsarCuentas: boolean;
  /** Confirma «Sí llegó» en los pagos por verificar (owner, admin y caja). */
  puedeVerificar: boolean;
  /** Crea, edita e inactiva las cuentas y QR (owner y admin, con «pago_qr»). */
  puedeConfigurarCuentas: boolean;
}

export function calcularAccesoCobros(rol: string | null | undefined, f: { caja: boolean; presupuestos: boolean; cobros_flexibles: boolean; reportes: boolean; pago_qr?: boolean }): AccesoCobros {
  const en = (lista: readonly string[]) => !!rol && lista.includes(rol);
  const cobra = en(ROLES_COBRAR) && f.caja;
  return {
    puedeVer: en(ROLES_VER_CUENTA) && (f.caja || f.presupuestos),
    puedeCobrar: cobra,
    puedeAnular: en(ROLES_ANULAR) && f.caja,
    flexibles: cobra && f.cobros_flexibles,
    puedeReporte: en(ROLES_REPORTE) && f.reportes,
    veTodasLasCajas: en(ROLES_VER_TODAS_LAS_CAJAS) && f.caja,
    puedeUsarCuentas: cobra && !!f.pago_qr,
    puedeVerificar: en(ROLES_VERIFICAR) && f.caja,
    puedeConfigurarCuentas: en(ROLES_CONFIGURAR_CUENTAS) && !!f.pago_qr,
  };
}
