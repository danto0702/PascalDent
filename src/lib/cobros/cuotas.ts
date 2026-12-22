export type Periodicidad = "semanal" | "quincenal" | "mensual";
export interface CuotaPrevia { numero: number; fecha: string; valor: number }

/** Suma n días o n meses a una fecha ISO (AAAA-MM-DD) sin zonas horarias; el mes se ajusta al último día cuando hace falta (31 ene + 1 mes = 28 feb). */
export function sumarPeriodo(iso: string, periodicidad: Periodicidad, veces: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  if (periodicidad === "mensual") {
    const total = (m - 1) + veces;
    const anio = a + Math.floor(total / 12);
    const mes = ((total % 12) + 12) % 12;
    const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
    return `${anio}-${String(mes + 1).padStart(2, "0")}-${String(Math.min(d, ultimo)).padStart(2, "0")}`;
  }
  const dias = periodicidad === "semanal" ? 7 : 15;
  const f = new Date(Date.UTC(a, m - 1, d + dias * veces));
  return f.toISOString().slice(0, 10);
}

/**
 * Cuotas iguales con el residuo en la ÚLTIMA cuota (igual que create_installments en la base): saldo = n × base + residuo, y el residuo
 * (menor que n) se suma a la última. La suma de las cuotas es exactamente el saldo.
 */
export function generarCuotas(saldo: number, n: number, primera: string, periodicidad: Periodicidad): CuotaPrevia[] | { error: string } {
  if (!Number.isInteger(saldo) || saldo < 1) return { error: "No hay saldo para financiar." };
  if (!Number.isInteger(n) || n < 2 || n > 60) return { error: "Elige entre 2 y 60 cuotas." };
  if (saldo < n) return { error: "El saldo no alcanza para tantas cuotas." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(primera)) return { error: "Elige la fecha de la primera cuota." };
  const base = Math.floor(saldo / n);
  return Array.from({ length: n }, (_, i) => ({ numero: i + 1, fecha: sumarPeriodo(primera, periodicidad, i), valor: i === n - 1 ? saldo - base * (n - 1) : base }));
}

/** El cronograma está «vencido» si alguna cuota lo está; «al día» si no; «pagado» si todas están pagadas. */
export function estadoCronograma(cuotas: ReadonlyArray<{ estado: string }>): "al_dia" | "vencido" | "pagado" {
  if (cuotas.some((c) => c.estado === "vencida")) return "vencido";
  if (cuotas.length > 0 && cuotas.every((c) => c.estado === "pagada")) return "pagado";
  return "al_dia";
}
