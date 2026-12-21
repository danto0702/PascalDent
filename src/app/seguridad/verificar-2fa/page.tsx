export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { Verify2fa } from "@/components/auth/verify-2fa";
import { safeNextPath } from "@/lib/auth-errors";
import { getSessionState } from "@/lib/auth.server";
import { ENROLL_PATH } from "@/lib/mfa-gate";

export const metadata = { title: "Código de verificación" };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const state = await getSessionState();
  if (!state) redirect("/login");
  const { next } = await searchParams;
  const dest = safeNextPath(next, state.profile?.is_platform_admin ? "/admin" : "/agenda");
  if (state.mfaPath === ENROLL_PATH) redirect(`${ENROLL_PATH}?next=${encodeURIComponent(dest)}`);
  if (state.mfaPath === null) {
    // Sin paso pendiente: o ya está en aal2 o no tiene factor y no lo necesita.
    redirect(dest);
  }
  return <Verify2fa next={dest} />;
}
