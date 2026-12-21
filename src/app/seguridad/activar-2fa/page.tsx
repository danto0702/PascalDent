export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { Enroll2fa } from "@/components/auth/enroll-2fa";
import { safeNextPath } from "@/lib/auth-errors";
import { getSessionState } from "@/lib/auth.server";
import { VERIFY_PATH } from "@/lib/mfa-gate";

export const metadata = { title: "Activar verificación en dos pasos" };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const state = await getSessionState();
  if (!state) redirect("/login");
  const { next } = await searchParams;
  const fallback = state.profile?.is_platform_admin ? "/admin" : "/agenda";
  // Ya tiene factor: o falta el código, o ya está listo.
  if (state.mfaPath === VERIFY_PATH) redirect(`${VERIFY_PATH}?next=${encodeURIComponent(safeNextPath(next, fallback))}`);
  return <Enroll2fa next={safeNextPath(next, fallback)} required={state.mfaPath !== null} />;
}
