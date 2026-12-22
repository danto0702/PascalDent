/**
 * Dinero en pesos colombianos ENTEROS. Nada de float: los porcentajes se llevan en centésimas (enteros) y el redondeo es
 * «mitad hacia arriba» a la unidad de peso, igual que la base de datos (supabase/migrations/20261222000001_presupuestos.sql).
 * Esto solo sirve para MOSTRAR una vista previa antes de guardar: los totales válidos son los que calcula la base.
 */

export type TipoDescuento = "porcentaje" | "valor";

export const MAX_PESOS = 100_000_000_000;
export const MAX_CANTIDAD = 999;

const FORMATO = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0, minimumFractionDigits: 0 });

/** «$ 1.234.567» (siempre sin decimales). */
export function formatoCop(n: number): string {
  return FORMATO.format(Math.trunc(n)).replace(/\u00a0/g, " ");
}

/**
 * Pesos escritos por una persona: «80000», «80.000», «$ 80.000», «80,000». Solo enteros: «80.5» o «80000,50» no valen
 * (en pesos no hay centavos). Devuelve null si no es un entero válido en el rango.
 */
export function parsearPesos(texto: string | number | null | undefined): number | null {
  if (typeof texto === "number") return Number.isSafeInteger(texto) && texto >= 0 && texto <= MAX_PESOS ? texto : null;
  const t = String(texto ?? "").replace(/[$\s]/g, "").replace(/^COP/i, "");
  if (!t) return null;
  let digitos: string;
  if (/^\d+$/.test(t)) digitos = t;
  else if (/^\d{1,3}([.,]\d{3})+$/.test(t)) digitos = t.replace(/[.,]/g, "");
  else return null;
  const n = Number(digitos);
  return Number.isSafeInteger(n) && n <= MAX_PESOS ? n : null;
}

/** Porcentaje escrito como «33,33» o «33.33» con hasta 2 decimales → centésimas enteras (3333). null si no es válido o pasa de 100. */
export function parsearPorcentajeCentesimas(texto: string | number | null | undefined): number | null {
  const t = String(texto ?? "").trim().replace("%", "").trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const [e, d = ""] = t.split(".");
  const c = Number(e) * 100 + Number(d.padEnd(2, "0"));
  return c <= 10000 ? c : null;
}

/** round(valor * num / den) con la mitad hacia arriba, en enteros exactos (BigInt). */
function dividirRedondeado(valor: number, num: number, den: number): number {
  const n = BigInt(valor) * BigInt(num);
  const d = BigInt(den);
  const dos = BigInt(2);
  return Number((n * dos + d) / (dos * d));
}

/** Precio con el descuento general de un convenio: round(base * (100 - pct) / 100). */
export function precioConConvenio(precioBase: number, pctCentesimas: number): number {
  return dividirRedondeado(precioBase, 10000 - pctCentesimas, 10000);
}

export interface EntradaCalculo {
  precioUnitario: number;
  cantidad: number;
  descTipo: TipoDescuento | null;
  /** Porcentaje en centésimas (3333 = 33,33 %) o pesos enteros, según el tipo. */
  descValor: number | null;
}
export interface ResultadoItem { bruto: number; descuento: number; total: number }

/** bruto = precio × cantidad; descuento por % = round(bruto × pct / 100) o por valor; total = bruto − descuento. */
export function calcularItem(e: EntradaCalculo): ResultadoItem | { error: string } {
  if (!Number.isInteger(e.cantidad) || e.cantidad < 1 || e.cantidad > MAX_CANTIDAD) return { error: `La cantidad va de 1 a ${MAX_CANTIDAD}.` };
  const bruto = e.precioUnitario * e.cantidad;
  let descuento = 0;
  if (e.descTipo === "porcentaje" && e.descValor !== null) {
    if (e.descValor < 0 || e.descValor > 10000) return { error: "El porcentaje de descuento va de 0 a 100." };
    descuento = dividirRedondeado(bruto, e.descValor, 10000);
  } else if (e.descTipo === "valor" && e.descValor !== null) {
    if (!Number.isInteger(e.descValor) || e.descValor < 0) return { error: "El descuento debe ser un valor en pesos, sin decimales." };
    descuento = e.descValor;
  }
  if (descuento > bruto) return { error: "El descuento no puede ser mayor que el valor del ítem." };
  return { bruto, descuento, total: bruto - descuento };
}

export interface TotalesPlan { subtotal: number; descuento: number; total: number; ahorroConvenio: number }

/** Suma de los ítems (los anulados no entran). El valor oficial lo calcula la base. */
export function totalesDe(items: ReadonlyArray<{ bruto: number; descuento: number; total: number; precioLista?: number; precioUnitario?: number; cantidad?: number; anulado?: boolean }>): TotalesPlan {
  let subtotal = 0, descuento = 0, total = 0, ahorro = 0;
  for (const i of items) {
    if (i.anulado) continue;
    subtotal += i.bruto; descuento += i.descuento; total += i.total;
    if (i.precioLista !== undefined && i.precioUnitario !== undefined) ahorro += (i.precioLista - i.precioUnitario) * (i.cantidad ?? 1);
  }
  return { subtotal, descuento, total, ahorroConvenio: ahorro };
}
