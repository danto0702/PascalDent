/** Llave de envío (idempotencia): una por formulario abierto. Repetirla no cobra dos veces. */
export function nuevaLlave(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Agrega la llave a lo que se guarda. La base devuelve lo ya guardado si la llave y el contenido se repiten. */
export function conLlave<T extends object>(datos: T, llave?: string): T & { llave?: string } {
  return typeof llave === "string" && llave.length >= 8 && llave.length <= 80 ? { ...datos, llave } : datos;
}

/** Para los guardados con llave: aquí sí es seguro volver a tocar «Guardar». */
export const SIN_RESPUESTA_REPETIBLE = "No recibimos respuesta del servidor. Revisa tu conexión y toca «Guardar» otra vez: si ya había quedado guardado, no se repite.";

export const ENVIO_DISTINTO = "El primer intento sí quedó guardado, pero sin tus últimos cambios. Actualiza la página para verlo y completa ahí lo que falte. Después borra este borrador.";
