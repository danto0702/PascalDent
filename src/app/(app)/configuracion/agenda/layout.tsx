export const dynamic = "force-dynamic";

import { FeatureGate } from "@/components/shell/feature-gate";

export default function ConfigAgendaLayout({ children }: { children: React.ReactNode }) {
  return <FeatureGate code="agenda">{children}</FeatureGate>;
}
