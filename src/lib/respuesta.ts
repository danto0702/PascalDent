/** Texto para cuando no se sabe si el servidor alcanzó a guardar. Nunca afirma que falló: puede haber quedado guardado. */
export const SIN_RESPUESTA =
  "No recibimos respuesta del servidor. Puede que sí haya quedado guardado: actualiza la página y revisa antes de repetirlo.";

/** Para lecturas y búsquedas: no se guarda nada, así que solo hay que volver a intentar. */
export const SIN_CARGA = "No pudimos cargar, intenta de nuevo.";

/** Límite de las importaciones por lotes y de la carga de PDF. */
export const MS_LOTE = 120_000;
/** Límite de las acciones que arman un PDF firmado o hablan con el servicio de firmas. */
export const MS_FIRMA = 60_000;

/** El fallo que arma conRespuesta. Los campos opcionales que traen algunos resultados van declarados para poder leerlos sin estrechar. */
export interface SinRespuesta { ok: false; error: string; errores?: undefined; conflicto?: undefined; fieldErrors?: undefined }

/** Una redirección de Next viaja como excepción: hay que dejarla pasar. */
const esRedireccion = (e: unknown): boolean => {
  const d = (e as { digest?: unknown } | null)?.digest;
  return typeof d === "string" && d.startsWith("NEXT_");
};

/**
 * Espera una Server Action con un límite. Si la red falla o el servidor no responde a tiempo, devuelve un error claro
 * en vez de dejar la pantalla en «Guardando…» para siempre.
 */
export async function conRespuesta<T extends { ok: boolean }>(accion: Promise<T>, ms = 25_000, mensaje = SIN_RESPUESTA): Promise<T | SinRespuesta> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<SinRespuesta>((resolver) => {
    reloj = setTimeout(() => resolver({ ok: false, error: mensaje }), ms);
  });
  try {
    return await Promise.race([accion, limite]);
  } catch (e) {
    if (esRedireccion(e)) throw e;
    return { ok: false, error: mensaje };
  } finally {
    clearTimeout(reloj);
  }
}
