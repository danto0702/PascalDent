export const dynamic = "force-dynamic";

import { FeatureGate } from "@/components/shell/feature-gate";

export default function RipsLayout({ children }: { children: React.ReactNode }) {
  return <FeatureGate code="rips">{children}</FeatureGate>;
}
