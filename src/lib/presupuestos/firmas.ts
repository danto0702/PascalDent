/** Firma guardada para presupuestos. `professional_id` nulo = la de la clínica. */
export interface FirmaGuardada { id: string; professional_id: string | null; nombre: string; cargo: string | null; path: string; sha256: string; created_at: string; retirada_en: string | null }

export const MODOS_FIRMA = ["profesional", "clinica", "ninguna"] as const;
export type ModoFirma = (typeof MODOS_FIRMA)[number];
export const esModoFirma = (x: unknown): x is ModoFirma => (MODOS_FIRMA as readonly unknown[]).includes(x);

/**
 * Firma que lleva un presupuesto. En «profesional», si quien atiende no tiene firma guardada, sale la de la clínica.
 * `instante` = cuándo se aceptó: un presupuesto aceptado conserva la firma que estaba vigente ese día, aunque después cambie.
 */
export function elegirFirma(modo: ModoFirma, firmas: readonly FirmaGuardada[], professionalId: string | null, instante?: string | null): FirmaGuardada | null {
  if (modo === "ninguna") return null;
  const t = instante ? Date.parse(instante) : null;
  const vale = (f: FirmaGuardada) => (t === null ? !f.retirada_en : Date.parse(f.created_at) <= t && (!f.retirada_en || Date.parse(f.retirada_en) > t));
  const de = (id: string | null) => firmas.find((f) => f.professional_id === id && vale(f)) ?? null;
  return (modo === "profesional" && professionalId ? de(professionalId) : null) ?? de(null);
}
