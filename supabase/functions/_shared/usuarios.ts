// Lógica pura de usuarios de PascalDent. Sin dependencias: la usan la Edge Function (Deno) y la app (Next).

export const USER_EMAIL_DOMAIN = "usuarios.pascaldent.pascalia.lat";
export const ALLOWED_ORIGINS = ["https://pascaldent.pascalia.lat", "http://localhost:3000"] as const;

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;
const USERNAME_RE = /^[a-z0-9.-]{3,30}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72;

/** Usuario válido: minúsculas, números, punto y guion, de 3 a 30 caracteres. Devuelve el mensaje o null. */
export function validateUsername(username: string): string | null {
  if (!username) return "Escribe el usuario.";
  if (username.length < USERNAME_MIN) return `El usuario necesita al menos ${USERNAME_MIN} caracteres.`;
  if (username.length > USERNAME_MAX) return `El usuario es muy largo (máximo ${USERNAME_MAX} caracteres).`;
  if (!USERNAME_RE.test(username)) return "Usa solo letras minúsculas sin tildes, números, punto y guion (por ejemplo: ana.perez).";
  return null;
}

export function usernameToEmail(username: string): string {
  return `${username.trim().toLowerCase()}@${USER_EMAIL_DOMAIN}`;
}

/** Texto del campo «Usuario o correo» → correo con el que se inicia sesión. Con «@» se deja como correo. */
export function loginToEmail(input: string): string {
  const t = input.trim().toLowerCase();
  return t.includes("@") ? t : usernameToEmail(t);
}

/** Correo interno → usuario; null si el correo no es de los internos. */
export function emailToUsername(email: string | null | undefined): string | null {
  const suffix = `@${USER_EMAIL_DOMAIN}`;
  const e = (email ?? "").trim().toLowerCase();
  return e.endsWith(suffix) && e.length > suffix.length ? e.slice(0, -suffix.length) : null;
}

/** Validación del campo «Usuario o correo» antes de enviarlo. */
export function validateLoginIdentifier(input: string): string | null {
  const t = input.trim();
  if (!t) return "Escribe tu usuario o correo.";
  if (t.includes("@")) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) ? null : "El correo no parece completo. Ejemplo: nombre@clinica.com.";
  return validateUsername(t.toLowerCase()) ? "El usuario no es válido. Usa minúsculas, números, punto y guion (3 a 30 caracteres)." : null;
}

export function validatePassword(password: string): string | null {
  if (!password) return "Escribe la contraseña.";
  if (password.length < PASSWORD_MIN) return `Usa al menos ${PASSWORD_MIN} caracteres.`;
  if (password.length > PASSWORD_MAX) return `La contraseña es muy larga (máximo ${PASSWORD_MAX} caracteres).`;
  if (!/[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(password) || !/\d/.test(password)) return "Combina letras y números.";
  return null;
}

const LOWER = "abcdefghijkmnpqrstuvwxyz"; // sin l, o
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // sin I, O
const DIGITS = "23456789"; // sin 0, 1
export const PASSWORD_ALPHABET = LOWER + UPPER + DIGITS;

/** Entero aleatorio uniforme en [0, max) con crypto (muestreo por rechazo, sin sesgo). */
function randomBelow(max: number, getRandomValues: (a: Uint32Array) => Uint32Array): number {
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  for (;;) {
    getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % max;
  }
}

/** Contraseña aleatoria segura (12 caracteres por defecto, con minúscula, mayúscula y número; sin caracteres ambiguos). */
export function generatePassword(length = 12, getRandomValues: (a: Uint32Array) => Uint32Array = (a) => crypto.getRandomValues(a)): string {
  const n = Math.max(length, 8);
  const pick = (set: string) => set[randomBelow(set.length, getRandomValues)];
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS)];
  while (chars.length < n) chars.push(pick(PASSWORD_ALPHABET));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1, getRandomValues);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

export function corsOrigin(origin: string | null | undefined): string | null {
  return origin && (ALLOWED_ORIGINS as readonly string[]).includes(origin) ? origin : null;
}

export type UserRequest =
  | { action: "crear"; fullName: string; username: string; password: string; isPlatformAdmin: true; clinicId: null; roleId: null }
  | { action: "crear"; fullName: string; username: string; password: string; isPlatformAdmin: false; clinicId: string; roleId: string }
  | { action: "restablecer"; userId: string; password: string }
  | { action: "desactivar"; userId: string };

export type ParseResult = { ok: true; value: UserRequest } | { ok: false; error: string; field?: string };

const bad = (error: string, field?: string): ParseResult => ({ ok: false, error, field });
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

/** Valida y normaliza el cuerpo que recibe la Edge Function. */
export function parseUserRequest(body: unknown): ParseResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) return bad("La solicitud no es válida.");
  const b = body as Record<string, unknown>;
  switch (b.action) {
    case "crear": {
      const fullName = typeof b.fullName === "string" ? b.fullName.trim().replace(/\s+/g, " ") : "";
      if (fullName.length < 2) return bad("Escribe el nombre completo (mínimo 2 letras).", "fullName");
      if (fullName.length > 80) return bad("El nombre es muy largo (máximo 80 caracteres).", "fullName");
      const username = typeof b.username === "string" ? b.username.trim().toLowerCase() : "";
      const uErr = validateUsername(username);
      if (uErr) return bad(uErr, "username");
      const password = typeof b.password === "string" ? b.password : "";
      const pErr = validatePassword(password);
      if (pErr) return bad(pErr, "password");
      if (b.isPlatformAdmin === true) return { ok: true, value: { action: "crear", fullName, username, password, isPlatformAdmin: true, clinicId: null, roleId: null } };
      if (!isUuid(b.clinicId)) return bad("Elige la clínica.", "clinicId");
      if (!isUuid(b.roleId)) return bad("Elige el rol.", "roleId");
      return { ok: true, value: { action: "crear", fullName, username, password, isPlatformAdmin: false, clinicId: b.clinicId, roleId: b.roleId } };
    }
    case "restablecer": {
      if (!isUuid(b.userId)) return bad("Usuario no válido.", "userId");
      const password = typeof b.password === "string" ? b.password : "";
      const pErr = validatePassword(password);
      if (pErr) return bad(pErr, "password");
      return { ok: true, value: { action: "restablecer", userId: b.userId, password } };
    }
    case "desactivar":
      return isUuid(b.userId) ? { ok: true, value: { action: "desactivar", userId: b.userId } } : bad("Usuario no válido.", "userId");
    default:
      return bad("Acción no reconocida.");
  }
}
