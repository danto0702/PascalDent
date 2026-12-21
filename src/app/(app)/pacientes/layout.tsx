export const dynamic = "force-dynamic";

import { FeatureGate } from "@/components/shell/feature-gate";

export default function PacientesLayout({ children }: { children: React.ReactNode }) {
  return <FeatureGate code="pacientes">{children}</FeatureGate>;
}
