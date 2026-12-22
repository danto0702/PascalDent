export const dynamic = "force-dynamic";

import { FeatureGate } from "@/components/shell/feature-gate";

export default function ConveniosLayout({ children }: { children: React.ReactNode }) {
  return <FeatureGate code="convenios">{children}</FeatureGate>;
}
