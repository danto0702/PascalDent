/** Rutas que se abren sin sesión. Todo lo demás exige sesión. */
const PUBLIC_EXACT = new Set(["/", "/login", "/recuperar", "/restablecer", "/offline", "/manifest.webmanifest", "/sw.js", "/favicon.ico", "/legal", "/recorrido", "/instalar", "/robots.txt", "/sitemap.xml", "/api/salud"]);

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_EXACT.has(pathname) || pathname.startsWith("/auth/") || pathname.startsWith("/legal/");
}
