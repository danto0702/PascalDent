import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Todo menos archivos estáticos, íconos, el service worker y el manifest.
  matcher: ["/((?!_next/static|_next/image|brand/|icons/|sw\\.js|manifest\\.webmanifest|favicon\\.ico|apple-icon|.*\\.(?:png|jpg|jpeg|svg|webp|ico|css|js|woff2?)$).*)"],
};
