import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { gatePath, isPublicPath, isSecurityPath, mfaGate, requiresTwoFactor } from "../mfa-gate";

/**
 * Renueva la sesión (cookies) y protege las rutas privadas:
 * sin sesión → /login; con sesión pero sin el segundo factor → activar o verificar 2FA.
 * El proxy solo orienta: cada layout y Server Action vuelve a comprobar, y la base exige aal2.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const { pathname } = request.nextUrl;
  // Sin configuración no hay sesión posible: /login muestra el aviso.
  if (!url || !key) return isPublicPath(pathname) ? NextResponse.next({ request }) : redirectTo(request, "/login");

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    db: { schema: "pascaldent" },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  // getUser() valida el token con el servidor y renueva las cookies si hace falta.
  const { data } = await supabase.auth.getUser();
  const user = data.user;

  if (!user) {
    if (isPublicPath(pathname)) return response;
    return withCookies(redirectTo(request, "/login", pathname + request.nextUrl.search), response);
  }
  if (isPublicPath(pathname) || pathname === "/seguridad") return response;

  // Páginas de seguridad: solo requieren sesión; /seguridad/* decide por su cuenta si ya no hacen falta.
  if (isSecurityPath(pathname)) return response;

  const { data: profile } = await supabase.from("profiles").select("is_platform_admin, roles(code)").eq("user_id", user.id).maybeSingle();
  const role = profile?.roles as { code?: string } | { code?: string }[] | null | undefined;
  const roleCode = Array.isArray(role) ? role[0]?.code : role?.code;
  const required = requiresTwoFactor({ isPlatformAdmin: profile?.is_platform_admin === true, roleCode });

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const target = gatePath(mfaGate({ required, currentLevel: aal?.currentLevel, nextLevel: aal?.nextLevel }));
  if (target) return withCookies(redirectTo(request, target, pathname + request.nextUrl.search), response);
  return response;
}

function redirectTo(request: NextRequest, path: string, next?: string): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = path;
  url.search = "";
  if (next && next !== "/") url.searchParams.set("next", next);
  return NextResponse.redirect(url);
}

/** Conserva las cookies renovadas en la redirección. */
function withCookies(target: NextResponse, source: NextResponse): NextResponse {
  source.cookies.getAll().forEach((c) => target.cookies.set(c));
  return target;
}
