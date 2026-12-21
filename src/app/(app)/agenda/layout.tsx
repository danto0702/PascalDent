export const dynamic = "force-dynamic";

import { FeatureGate } from "@/components/shell/feature-gate";

// Patrón: cada módulo bloquea su árbol de rutas con FeatureGate (misma cascada feature_enabled de la base).
export default function AgendaLayout({ children }: { children: React.ReactNode }) {
  return <FeatureGate code="agenda">{children}</FeatureGate>;
}
