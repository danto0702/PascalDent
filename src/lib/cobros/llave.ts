/** Llave de envío (idempotencia): una por formulario abierto. Repetirla no cobra dos veces. */
export function nuevaLlave(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
