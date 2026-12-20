export const OTP_LENGTH = 6;

/** Deja solo dígitos y recorta al largo del código. */
export function sanitizeOtp(raw: string, length = OTP_LENGTH): string {
  return raw.replace(/\D/g, "").slice(0, length);
}

/**
 * Aplica lo escrito o pegado en la casilla `index`. Devuelve el nuevo valor y la casilla que debe
 * recibir el foco (la siguiente vacía, o la última si el código quedó completo).
 */
export function applyOtpInput(value: string, index: number, raw: string, length = OTP_LENGTH): { value: string; focus: number } {
  const digits = sanitizeOtp(raw, length);
  const current = sanitizeOtp(value, length);
  if (digits === "") {
    // Borrado de la casilla: se quita ese dígito y se corre el resto.
    return { value: current.slice(0, index) + current.slice(index + 1), focus: index };
  }
  const next = sanitizeOtp(current.slice(0, index) + digits + current.slice(index + 1), length);
  return { value: next, focus: Math.min(index + digits.length, length - 1) };
}
