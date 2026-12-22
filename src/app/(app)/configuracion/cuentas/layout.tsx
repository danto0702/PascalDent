export const dynamic = "force-dynamic";

import { FeatureGate } from "@/components/shell/feature-gate";

export default function CuentasLayout({ children }: { children: React.ReactNode }) {
  return <FeatureGate code="pago_qr">{children}</FeatureGate>;
}
