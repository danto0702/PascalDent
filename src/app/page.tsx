export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { getSessionState } from "@/lib/auth.server";
import { homePathFor } from "@/lib/modules";

/** Punto de entrada: sin sesión → /login; super administrador sin clínica → /admin; el resto → /inicio. */
export default async function Home() {
  const state = await getSessionState();
  if (!state) redirect("/login");
  redirect(homePathFor(state.profile));
}
