/** Texto para cuando no se sabe si el servidor alcanzó a guardar. Nunca afirma que falló: puede haber quedado guardado. */
export const SIN_RESPUESTA =
  "No recibimos respuesta del servidor. Puede que sí haya quedado guardado: actualiza la página y revisa antes de repetirlo.";

/**
 * Espera una Server Action con un límite. Si la red falla o el servidor no responde a tiempo, devuelve un error claro
 * en vez de dejar la pantalla en «Guardando…» para siempre.
 */
export async function conRespuesta<T extends { ok: boolean }>(accion: Promise<T>, ms = 25_000, mensaje = SIN_RESPUESTA): Promise<T | { ok: false; error: string }> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<{ ok: false; error: string }>((resolver) => {
    reloj = setTimeout(() => resolver({ ok: false, error: mensaje }), ms);
  });
  try {
    return await Promise.race([accion, limite]);
  } catch {
    return { ok: false, error: mensaje };
  } finally {
    clearTimeout(reloj);
  }
}
