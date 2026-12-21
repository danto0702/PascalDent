export const dynamic = "force-dynamic";

import { FeatureGate } from "@/components/shell/feature-gate";

export default function CajaLayout({ children }: { children: React.ReactNode }) {
  return <FeatureGate code="caja">{children}</FeatureGate>;
}
