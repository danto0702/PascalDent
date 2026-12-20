import { Suspense } from "react";
import { LoginView } from "@/components/login/login-view";

export const metadata = { title: "Ingresar" };

export default function Login() {
  return (
    <Suspense>
      <LoginView />
    </Suspense>
  );
}
