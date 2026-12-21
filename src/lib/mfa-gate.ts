/**
 * Regla de segundo factor (TOTP). Es pura para poder probarla; la usan el middleware y las páginas.
 * - El super administrador y los roles owner y admin DEBEN tener 2FA.
 * - Quien ya tiene un factor verificado y está en aal1 debe pasar por el paso del código (cualquier rol).
 * - La base lo refuerza: las escrituras sensibles exigen aal2 (pascaldent.is_aal2()).
 */

export const TWO_FACTOR_ROLES = ["owner", "admin"] as const;

export function requiresTwoFactor(input: { isPlatformAdmin: boolean; roleCode: string | null | undefined }): boolean {
  if (input.isPlatformAdmin) return true;
  return input.roleCode != null && (TWO_FACTOR_ROLES as readonly string[]).includes(input.roleCode);
}

export type AssuranceLevel = string | null | undefined;

export type MfaGate =
  | { kind: "ok" }
  /** La cuenta debe tener 2FA y aún no tiene un factor verificado. */
  | { kind: "enroll" }
  /** Tiene factor verificado pero la sesión está en aal1. */
  | { kind: "verify" };

export function mfaGate(input: { required: boolean; currentLevel: AssuranceLevel; nextLevel: AssuranceLevel }): MfaGate {
  const { required, currentLevel, nextLevel } = input;
  if (currentLevel === "aal2") return { kind: "ok" };
  if (nextLevel === "aal2") return { kind: "verify" }; // hay factor verificado y falta el código
  return required ? { kind: "enroll" } : { kind: "ok" };
}

export const ENROLL_PATH = "/seguridad/activar-2fa";
export const VERIFY_PATH = "/seguridad/verificar-2fa";

export function gatePath(gate: MfaGate): string | null {
  return gate.kind === "enroll" ? ENROLL_PATH : gate.kind === "verify" ? VERIFY_PATH : null;
}

/** Rutas que se pueden abrir sin aal2 (para poder completar el flujo de 2FA y salir). */
export function isSecurityPath(pathname: string): boolean {
  return pathname === "/seguridad" || pathname.startsWith("/seguridad/");
}

/** Rutas que se abren sin sesión. Todo lo demás exige sesión. */
const PUBLIC_EXACT = new Set(["/", "/login", "/recuperar", "/restablecer", "/offline", "/manifest.webmanifest", "/sw.js", "/favicon.ico"]);
export function isPublicPath(pathname: string): boolean {
  return PUBLIC_EXACT.has(pathname) || pathname.startsWith("/auth/");
}
