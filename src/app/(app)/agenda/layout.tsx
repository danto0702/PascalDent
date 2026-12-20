export const dynamic = "force-dynamic";

import { requireFeature } from "@/lib/features.server";

// Ejemplo del patrón: cada módulo bloquea su árbol de rutas con requireFeature en su layout.
export default async function AgendaLayout({ children }: { children: React.ReactNode }) {
  await requireFeature("agenda");
  return <>{children}</>;
}
