/** La bienvenida se recuerda por usuario y por equipo: si varias personas prueban con el mismo usuario, cada una la ve en su teléfono. */
export const claveBienvenida = (usuario: string) => `pd-bienvenida-${usuario}`;
export const SALUDO = "pd-flor-saludo";

/** Sin almacenamiento (navegación privada estricta) no se muestra: sin poder recordarla, saldría cada vez que abren Inicio. */
export function faltaBienvenida(usuario: string): boolean {
  try {
    const k = claveBienvenida(usuario);
    if (localStorage.getItem(k)) return false;
    localStorage.setItem("pd-prueba", "1");
    localStorage.removeItem("pd-prueba");
    return true;
  } catch {
    return false;
  }
}

export function recordarBienvenida(usuario: string): void {
  try {
    localStorage.setItem(claveBienvenida(usuario), new Date().toISOString());
    // Pascalia ya se presentó aquí: no hace falta su saludo aparte.
    localStorage.setItem(SALUDO, "1");
  } catch { /* se cierra por esta vez */ }
}
