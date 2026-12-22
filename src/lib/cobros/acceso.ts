/** Roles (espejo de can_collect / can_view_account / is_clinic_admin en la migración 20261222000002_cobros.sql). La base vuelve a exigirlos. */
export const ROLES_COBRAR = ["owner", "admin", "recepcion", "caja"] as const;
export const ROLES_VER_CUENTA = ["owner", "admin", "profesional", "recepcion", "caja"] as const;
export const ROLES_ANULAR = ["owner", "admin"] as const;
export const ROLES_REPORTE = ["owner", "admin", "caja"] as const;
export const ROLES_VER_TODAS_LAS_CAJAS = ["owner", "admin", "caja"] as const;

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
}

export function calcularAccesoCobros(rol: string | null | undefined, f: { caja: boolean; presupuestos: boolean; cobros_flexibles: boolean; reportes: boolean }): AccesoCobros {
  const en = (lista: readonly string[]) => !!rol && lista.includes(rol);
  const cobra = en(ROLES_COBRAR) && f.caja;
  return {
    puedeVer: en(ROLES_VER_CUENTA) && (f.caja || f.presupuestos),
    puedeCobrar: cobra,
    puedeAnular: en(ROLES_ANULAR) && f.caja,
    flexibles: cobra && f.cobros_flexibles,
    puedeReporte: en(ROLES_REPORTE) && f.reportes,
    veTodasLasCajas: en(ROLES_VER_TODAS_LAS_CAJAS) && f.caja,
  };
}
