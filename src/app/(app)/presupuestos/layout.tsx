export const dynamic = "force-dynamic";

import { FeatureGate } from "@/components/shell/feature-gate";

export default function PresupuestosLayout({ children }: { children: React.ReactNode }) {
  return <FeatureGate code="presupuestos">{children}</FeatureGate>;
}
