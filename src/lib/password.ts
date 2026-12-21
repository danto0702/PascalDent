export const MIN_PASSWORD_LENGTH = 8;

/** Reglas de la contraseña nueva (las mismas que explica el mensaje «weak_password»). Devuelve mensajes por campo o null. */
export function validateNewPassword(password: string, confirm: string): { password?: string; confirm?: string } | null {
  const errors: { password?: string; confirm?: string } = {};
  if (!password) errors.password = "Escribe la contraseña nueva.";
  else if (password.length < MIN_PASSWORD_LENGTH) errors.password = `Usa al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  else if (!/[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(password) || !/\d/.test(password)) errors.password = "Combina letras y números (por ejemplo: Sonrisa2026).";
  if (!confirm) errors.confirm = "Repite la contraseña para confirmar.";
  else if (password && confirm !== password) errors.confirm = "Las dos contraseñas no coinciden. Revisa que sean iguales.";
  return Object.keys(errors).length ? errors : null;
}

export function validateEmail(email: string): string | null {
  const e = email.trim();
  if (!e) return "Escribe tu correo electrónico.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return "El correo no parece completo. Ejemplo: nombre@clinica.com.";
  return null;
}
