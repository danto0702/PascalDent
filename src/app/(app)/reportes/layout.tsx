export const dynamic = "force-dynamic";

import { FeatureGate } from "@/components/shell/feature-gate";

export default function ReportesLayout({ children }: { children: React.ReactNode }) {
  return <FeatureGate code="reportes">{children}</FeatureGate>;
}
