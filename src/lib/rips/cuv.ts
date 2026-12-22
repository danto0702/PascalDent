/** Lee la respuesta del validador del Ministerio. Solo toma el CUV si se reconoce sin duda; si no, se pide pegarlo. */

export const MAX_RESPUESTA = 300_000;
const CLAVES = new Set(["codigounicovalidacion", "cuv"]);
const HEX = /^[0-9a-f]{64,128}$/i;

export interface LecturaRespuesta { cuv: string | null; motivo: string | null }

export function detectarCuv(texto: string, numFactura: string): LecturaRespuesta {
  const no = (motivo: string): LecturaRespuesta => ({ cuv: null, motivo });
  let raiz: unknown;
  try { raiz = JSON.parse(texto.replace(/^\uFEFF/, "")); } catch { return no("El archivo no es un JSON. Pega el CUV a mano."); }
  const cuvs = new Set<string>();
  const facturas = new Set<string>();
  let rechazado = false;
  const recorrer = (v: unknown, nivel: number) => {
    if (nivel > 6 || !v || typeof v !== "object") return;
    for (const [k, x] of Object.entries(v)) {
      const clave = k.toLowerCase();
      if (CLAVES.has(clave) && typeof x === "string" && HEX.test(x.trim())) cuvs.add(x.trim());
      if (clave === "numfactura" && typeof x === "string") facturas.add(x.trim().toUpperCase());
      if (clave === "resultstate" && x === false) rechazado = true;
      recorrer(x, nivel + 1);
    }
  };
  recorrer(raiz, 0);
  if (facturas.size && !facturas.has(numFactura.toUpperCase())) return no("La respuesta es de otra factura. Revisa el archivo.");
  if (rechazado) return no("La respuesta indica que el Ministerio no aprobó el envío.");
  if (cuvs.size !== 1) return no("No encontramos el CUV con claridad. Pégalo a mano.");
  return { cuv: [...cuvs][0], motivo: null };
}
