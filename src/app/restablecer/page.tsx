import { Suspense } from "react";
import { ResetView } from "@/components/auth/reset-view";

export const metadata = { title: "Crear contraseña nueva" };

export default function Page() {
  return (
    <Suspense>
      <ResetView />
    </Suspense>
  );
}
