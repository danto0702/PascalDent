/** Traduce errores de Supabase Auth a mensajes en español que nombran el problema y la solución. */

export type AuthContext = "login" | "reset";

interface AuthErrorLike {
  code?: string;
  message?: string;
  status?: number;
  name?: string;
}

function asLike(error: unknown): AuthErrorLike {
  if (error && typeof error === "object") return error as AuthErrorLike;
  if (typeof error === "string") return { message: error };
  return {};
}

export function authErrorMessage(error: unknown, context: AuthContext = "login"): string {
  const { code, message = "", status, name } = asLike(error);
  const text = message.toLowerCase();

  if (name === "AuthRetryableFetchError" || status === 0 || /failed to fetch|network|fetch failed/.test(text)) {
    return "No pudimos conectar con el servidor. Revisa tu conexión a internet e inténtalo de nuevo.";
  }

  switch (code) {
    case "invalid_credentials":
      return "El usuario, el correo o la contraseña no coinciden. Revísalos e inténtalo de nuevo; si no recuerdas la contraseña, usa «¿Olvidaste tu contraseña?».";
    case "email_not_confirmed":
      return "Tu correo aún no está confirmado. Abre el mensaje de confirmación que te enviamos o pide a tu administrador que lo reenvíe.";
    case "user_banned":
      return "Esta cuenta está bloqueada. Comunícate con el administrador de tu clínica para reactivarla.";
    case "user_not_found":
      return "No encontramos una cuenta con ese usuario o correo. Revisa que esté bien escrito o pide acceso a tu administrador.";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
      return "Hiciste muchos intentos seguidos. Espera unos minutos y vuelve a intentarlo.";
    case "otp_expired":
    case "flow_state_expired":
    case "flow_state_not_found":
    case "bad_code_verifier":
      return "El enlace venció, ya se usó o se abrió en otro navegador. Pide uno nuevo en «Recuperar contraseña» y ábrelo en el mismo navegador donde lo pediste.";
    case "same_password":
      return "La contraseña nueva debe ser distinta de la anterior. Escribe otra.";
    case "session_expired":
    case "session_not_found":
      return "Tu sesión terminó. Vuelve a ingresar con tu usuario y contraseña.";
    case "weak_password":
      return "La contraseña es muy débil. Usa al menos 8 caracteres, con letras y números.";
    case "validation_failed":
      return "Revisa que el usuario o el correo estén bien escritos (por ejemplo, ana.perez o nombre@clinica.com).";
  }

  if (status === 429) return "Hiciste muchos intentos seguidos. Espera unos minutos y vuelve a intentarlo.";
  if (status !== undefined && status >= 500) return "El servicio tuvo un problema de nuestro lado. Espera un momento e inténtalo de nuevo.";
  if (/invalid login credentials/.test(text)) return authErrorMessage({ code: "invalid_credentials" }, context);

  return "No pudimos completar la acción. Inténtalo de nuevo y, si sigue igual, comunícate con soporte.";
}

export interface CredentialsInput {
  email: string;
  password: string;
}

/** Validación previa al envío: devuelve mensajes por campo o null si todo está bien. */
export function validateCredentials({ email, password }: CredentialsInput): { email?: string; password?: string } | null {
  const errors: { email?: string; password?: string } = {};
  const e = email.trim();
  if (!e) errors.email = "Escribe tu correo electrónico.";
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) errors.email = "El correo no parece completo. Ejemplo: nombre@clinica.com.";
  if (!password) errors.password = "Escribe tu contraseña.";
  return Object.keys(errors).length ? errors : null;
}

/** Solo rutas internas como destino tras ingresar; evita redirecciones abiertas. */
export function safeNextPath(next: string | null | undefined, fallback = "/agenda"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  return next;
}
