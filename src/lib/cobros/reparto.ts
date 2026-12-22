/**
 * Vista previa de un abono (solo para MOSTRAR antes de guardar). La base repite estas reglas y decide:
 * lo que vale es lo que devuelve register_payment. Todo en pesos enteros.
 */
export interface ItemPendiente { item_id: string; descripcion: string; saldo: number; plan_numero: number }
export interface Asignacion { item_id: string; descripcion: string; monto: number; plan_numero: number }

/** Reparto automático: al presupuesto más antiguo con saldo (la lista ya viene en ese orden); lo que sobra queda a favor. */
export function repartoAutomatico(items: readonly ItemPendiente[], total: number): { asignaciones: Asignacion[]; aFavor: number } {
  let resto = Math.max(0, Math.trunc(total));
  const asignaciones: Asignacion[] = [];
  for (const i of items) {
    if (resto <= 0) break;
    if (i.saldo <= 0) continue;
    const tomar = Math.min(resto, i.saldo);
    asignaciones.push({ item_id: i.item_id, descripcion: i.descripcion, monto: tomar, plan_numero: i.plan_numero });
    resto -= tomar;
  }
  return { asignaciones, aFavor: resto };
}

export function sumar(valores: ReadonlyArray<number | null | undefined>): number {
  return valores.reduce<number>((s, v) => s + (v ?? 0), 0);
}

/** Valida un reparto manual: cada valor entero, no mayor que el saldo del ítem, y que la suma no supere el abono. */
export function validarRepartoManual(items: readonly ItemPendiente[], valores: Readonly<Record<string, number>>, total: number): string | null {
  let suma = 0;
  for (const i of items) {
    const v = valores[i.item_id] ?? 0;
    if (!Number.isInteger(v) || v < 0) return "Cada valor del reparto debe ser un entero en pesos.";
    if (v > i.saldo) return `«${i.descripcion}» solo tiene pendiente ${i.saldo.toLocaleString("es-CO")} pesos.`;
    suma += v;
  }
  if (suma > total) return "El reparto supera el valor del abono.";
  return null;
}

/** Diferencia del cierre: conteo menos lo esperado (negativa = falta dinero). */
export function diferenciaCierre(esperado: number, conteo: number): number {
  return conteo - esperado;
}
