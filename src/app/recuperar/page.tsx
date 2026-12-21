import { Suspense } from "react";
import { RecoverView } from "@/components/auth/recover-view";

export const metadata = { title: "Recuperar contraseña" };

export default function Page() {
  return (
    <Suspense>
      <RecoverView />
    </Suspense>
  );
}
