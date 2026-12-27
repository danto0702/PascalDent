"use client";

import { Logo } from "@/components/brand/logo";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { BotonInstalar } from "@/components/instalar/instalacion";
import { EnlacesLegales } from "@/components/legal/enlaces";
import { FdiGrid } from "@/components/brand/fdi-grid";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { authErrorMessage, safeNextPath } from "@/lib/auth-errors";
import { createBrowserSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { loginToEmail, validateLoginIdentifier } from "@/lib/usuarios";

// El paso del código ya no existe: la pieza 11 es la de entrar.
const PIECE = 11;

export function LoginView() {
  const router = useRouter();
  const params = useSearchParams();
  const ids = { login: useId(), password: useId(), loginErr: useId(), passErr: useId() };

  const configured = isSupabaseConfigured();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ login?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const piece = PIECE;

  function goNext() {
    const next = params.get("next");
    // Sin destino pedido, «/» decide: super administrador a /admin, el resto a su agenda.
    router.replace(next ? safeNextPath(next, "/") : "/");
    router.refresh();
  }

  async function submitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const invalid: { login?: string; password?: string } = {};
    const loginErr = validateLoginIdentifier(login);
    if (loginErr) invalid.login = loginErr;
    if (!password) invalid.password = "Escribe tu contraseña.";
    setFieldErrors(invalid);
    if (invalid.login || invalid.password) return;
    const supabase = createBrowserSupabase();
    if (!supabase) return;

    setBusy(true);
    try {
      const { data: entrada, error: signInError } = await supabase.auth.signInWithPassword({ email: loginToEmail(login), password });
      if (signInError) {
        setError(authErrorMessage(signInError, "login"));
        return;
      }
      // Una cuenta de otra aplicación de PascalIA no abre PascalDent (la base y las pantallas lo vuelven a comprobar).
      const { data: perfil, error: sinLeer } = await supabase.from("profiles").select("user_id").eq("user_id", entrada.user.id).maybeSingle();
      if (!perfil && !sinLeer) {
        await supabase.auth.signOut({ scope: "local" });
        setError("Esta cuenta no tiene acceso a PascalDent. Pide tu usuario a quien administra tu clínica.");
        return;
      }
      goNext();
    } catch (err) {
      setError(authErrorMessage(err, "login"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-1 flex-col lg:flex-row">
      {/* Panel de marca (escritorio) */}
      <aside className="superficie-marino relative hidden flex-col justify-between overflow-hidden bg-marino-900 px-12 py-12 text-white lg:flex lg:w-[46%] xl:px-16">
        <Logo blanco className="h-20 self-start xl:h-24" />
        <div>
          <h2 className="max-w-md text-3xl font-bold">Qué bueno verte. Entra y mira cómo va el día.</h2>
          <p className="mt-3 max-w-md text-lg text-marino-100">Agenda, pacientes y caja en un solo lugar, sin complicaciones.</p>
        </div>
        <div>
          <FdiGrid
            highlight={[piece]}
            className="w-[36.8vw] max-w-full text-marino-300/70"
            title={`Cuadrícula de piezas dentales FDI con la pieza ${piece} resaltada`}
          />
          <p className="mt-4 text-sm text-marino-200" data-datos="">
            Pieza {piece}
          </p>
        </div>
      </aside>

      {/* Móvil: logo compacto */}
      <header className="superficie-marino flex items-center gap-3 bg-marino-900 px-5 py-3 text-white lg:hidden">
        <Logo blanco className="h-12" />
      </header>

      <main className="flex flex-1 items-start justify-center bg-hueso px-5 py-8 sm:px-8 lg:items-center lg:px-12">
        <div className="w-full max-w-md">
          {!configured ? (
            <Alert tone="aviso" title="Falta configurar el servidor de acceso" className="mb-6">
              No encontramos las variables NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY. Complétalas en el archivo .env.local (hay un ejemplo en .env.example) y reinicia la aplicación.
            </Alert>
          ) : null}

          <form onSubmit={submitCredentials} noValidate aria-labelledby="login-titulo">
            <h1 id="login-titulo" className="text-3xl font-bold text-marino-900">
              Ingresar
            </h1>
            <p className="mt-1.5 text-tinta-suave">Usa tu usuario (o tu correo) y tu contraseña.</p>

            <div className="mt-7">
              <Label htmlFor={ids.login}>Usuario o correo</Label>
              <Input
                id={ids.login}
                type="text"
                inputMode="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                invalid={Boolean(fieldErrors.login)}
                aria-describedby={fieldErrors.login ? ids.loginErr : undefined}
                disabled={busy || !configured}
              />
              <FieldError id={ids.loginErr}>{fieldErrors.login}</FieldError>
            </div>

            <div className="mt-5">
              <Label htmlFor={ids.password}>Contraseña</Label>
              <PasswordInput
                id={ids.password}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? ids.passErr : undefined}
                disabled={busy || !configured}
              />
              <FieldError id={ids.passErr}>{fieldErrors.password}</FieldError>
            </div>

            <div className="mt-3">
              <Link href={`/recuperar${login.includes("@") ? `?correo=${encodeURIComponent(login.trim())}` : ""}`} className="enlace inline-flex min-h-11 items-center text-base">
                ¿Olvidaste tu contraseña?
              </Link>
            </div>

            {error ? <Alert tone="peligro" className="mt-3">{error}</Alert> : null}

            <Button type="submit" block loading={busy} loadingText="Entrando…" disabled={!configured} className="mt-5 min-h-12 text-lg">
              Entrar
            </Button>
          </form>
          <BotonInstalar className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-marino-900 bg-superficie px-5 text-base font-semibold text-marino-900 no-underline hover:bg-marino-50" />
          <EnlacesLegales className="mt-8 border-t border-linea pt-4" />
        </div>
      </main>
    </div>
  );
}
