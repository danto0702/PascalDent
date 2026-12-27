import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isPublicPath } from "../routes";

/**
 * Renueva la sesión (cookies) y protege las rutas privadas:
 * sin sesión → /login. El proxy solo orienta: cada layout y Server Action vuelve a comprobar
 * y la base de datos aplica Row Level Security.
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

  // getClaims() comprueba aquí mismo la firma del token (sin viaje) y renueva las cookies si venció. Si no puede, pregunta al servidor.
  // Que la cuenta siga activa lo confirma getSessionState() con getUser() antes de mostrar o guardar algo.
  const { data, error } = await supabase.auth.getClaims();
  const user = data?.claims ?? (error ? (await supabase.auth.getUser()).data.user : null);

  if (!user) {
    if (isPublicPath(pathname)) return response;
    return withCookies(redirectTo(request, "/login", pathname + request.nextUrl.search), response);
  }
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
