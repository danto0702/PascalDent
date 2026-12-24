/**
 * Quita el papel de la foto de una firma: deja solo el trazo, sobre fondo transparente. Modifica `px` (RGBA) y devuelve si quedó un trazo.
 * El tono del papel se mide en la misma foto, porque una foto en la clínica casi nunca sale blanca.
 */
export function quitarPapel(px: Uint8ClampedArray): boolean {
  const luz = (i: number) => 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2];
  const cuenta = new Array<number>(256).fill(0);
  let n = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200) { cuenta[Math.round(luz(i))]++; n++; }
  if (!n) return false;
  let papel = 0;
  for (let acumulado = 0; papel < 255; papel++) { acumulado += cuenta[papel]; if (acumulado >= n / 2) break; }
  let trazo = 0;
  for (let i = 0; i < px.length; i += 4) {
    // Una imagen que ya viene sin fondo se deja como está.
    if (px[i + 3] <= 200) { if (px[i + 3] > 60) trazo++; continue; }
    const a = Math.max(0, Math.min(1, (papel * 0.8 - luz(i)) / (papel * 0.25 || 1)));
    px[i + 3] = Math.round(a * 255);
    if (a > 0.5) trazo++;
  }
  const parte = trazo / (px.length / 4);
  return parte > 0.0005 && parte < 0.4;
}
