"use client";

import { ArrowLeft, ShieldCheck } from "lucide-react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { FdiGrid } from "@/components/brand/fdi-grid";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OtpInput } from "@/components/ui/otp-input";
import { PasswordInput } from "@/components/ui/password-input";
import { authErrorMessage, safeNextPath, validateCredentials } from "@/lib/auth-errors";
import { createBrowserSupabase, isSupabaseConfigured } from "@/lib/supabase/client";

type Step = "credenciales" | "codigo";

// Cada paso ilumina una pieza: 11 para entrar, 21 (su vecina) para verificar.
const STEP_PIECE: Record<Step, number> = { credenciales: 11, codigo: 21 };

export function LoginView() {
  const router = useRouter();
  const params = useSearchParams();
  const ids = { email: useId(), password: useId(), emailErr: useId(), passErr: useId(), otpErr: useId() };

  const configured = isSupabaseConfigured();
  const [step, setStep] = useState<Step>("credenciales");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [code, setCode] = useState("");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const piece = STEP_PIECE[step];

  function goNext() {
    router.replace(safeNextPath(params.get("next")));
    router.refresh();
  }

  async function submitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const invalid = validateCredentials({ email, password });
    setFieldErrors(invalid ?? {});
    if (invalid) return;
    const supabase = createBrowserSupabase();
    if (!supabase) return;

    setBusy(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) {
        setError(authErrorMessage(signInError, "login"));
        return;
      }
      const { data: aal, error: aalError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aalError) {
        setError(authErrorMessage(aalError, "login"));
        return;
      }
      if (aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
        const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
        const totp = factors?.totp?.[0];
        if (factorsError || !totp) {
          setError(authErrorMessage(factorsError ?? { code: "mfa_verification_failed" }, "mfa"));
          return;
        }
        setFactorId(totp.id);
        setCode("");
        setStep("codigo");
        return;
      }
      goNext();
    } catch (err) {
      setError(authErrorMessage(err, "login"));
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(value = code) {
    setError(null);
    if (value.length !== 6) {
      setError("El código debe tener 6 dígitos. Complétalo y vuelve a tocar «Verificar».");
      return;
    }
    const supabase = createBrowserSupabase();
    if (!supabase || !factorId) return;
    setBusy(true);
    try {
      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId });
      if (challengeError || !challenge) {
        setError(authErrorMessage(challengeError, "mfa"));
        return;
      }
      const { error: verifyError } = await supabase.auth.mfa.verify({ factorId, challengeId: challenge.id, code: value });
      if (verifyError) {
        setError(authErrorMessage(verifyError, "mfa"));
        setCode("");
        return;
      }
      goNext();
    } catch (err) {
      setError(authErrorMessage(err, "mfa"));
    } finally {
      setBusy(false);
    }
  }

  async function forgotPassword() {
    setError(null);
    setNotice(null);
    const value = email.trim();
    if (!value || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setFieldErrors({ email: "Escribe tu correo aquí y vuelve a tocar «¿Olvidaste tu contraseña?» para enviarte el enlace." });
      return;
    }
    const supabase = createBrowserSupabase();
    if (!supabase) return;
    setBusy(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(value, { redirectTo: `${window.location.origin}/login` });
      if (resetError) setError(authErrorMessage(resetError, "reset"));
      else setNotice(`Si ${value} tiene una cuenta, le enviamos un enlace para crear una contraseña nueva. Revisa también la carpeta de spam.`);
    } catch (err) {
      setError(authErrorMessage(err, "reset"));
    } finally {
      setBusy(false);
    }
  }

  async function backToCredentials() {
    await createBrowserSupabase()?.auth.signOut();
    setStep("credenciales");
    setCode("");
    setError(null);
    setPassword("");
  }

  return (
    <div className="flex min-h-dvh flex-1 flex-col lg:flex-row">
      {/* Panel de marca (escritorio) */}
      <aside className="superficie-marino relative hidden flex-col justify-between overflow-hidden bg-marino-900 px-12 py-12 text-white lg:flex lg:w-[46%] xl:px-16">
        <Image src="/brand/logo-app.png" alt="PascalDent, by PascalIA" width={112} height={112} priority className="size-28 rounded-[22px] shadow-lg" />
        <div>
          <h2 className="max-w-md text-3xl font-bold">Qué bueno verte. Entra y mira cómo va el día.</h2>
          <p className="mt-3 max-w-md text-lg text-marino-100">Agenda, pacientes y caja en un solo lugar, sin complicaciones.</p>
        </div>
        <div>
          <FdiGrid
            highlight={[piece]}
            className="w-full text-marino-300/70"
            title={`Cuadrícula de piezas dentales FDI con la pieza ${piece} resaltada`}
          />
          <p className="mt-4 text-sm text-marino-200" data-datos="">
            Paso {step === "credenciales" ? 1 : 2} de 2 · pieza {piece}
          </p>
        </div>
      </aside>

      {/* Móvil: logo compacto */}
      <header className="superficie-marino flex items-center gap-3 bg-marino-900 px-5 py-3 text-white lg:hidden">
        <Image src="/brand/logo-app.png" alt="" width={48} height={48} priority className="size-12 rounded-xl" />
        <span className="text-xl font-bold">PascalDent</span>
      </header>

      <main className="flex flex-1 items-start justify-center bg-hueso px-5 py-8 sm:px-8 lg:items-center lg:px-12">
        <div className="w-full max-w-md">
          {!configured ? (
            <Alert tone="aviso" title="Falta configurar el servidor de acceso" className="mb-6">
              No encontramos las variables NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY. Complétalas en el archivo .env.local (hay un ejemplo en .env.example) y reinicia la aplicación.
            </Alert>
          ) : null}

          {step === "credenciales" ? (
            <form onSubmit={submitCredentials} noValidate aria-labelledby="login-titulo">
              <h1 id="login-titulo" className="text-3xl font-bold text-marino-900">
                Ingresar
              </h1>
              <p className="mt-1.5 text-tinta-suave">Usa el correo y la contraseña de tu cuenta.</p>

              <div className="mt-7">
                <Label htmlFor={ids.email}>Correo electrónico</Label>
                <Input
                  id={ids.email}
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? ids.emailErr : undefined}
                  disabled={busy || !configured}
                />
                <FieldError id={ids.emailErr}>{fieldErrors.email}</FieldError>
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
                <button type="button" onClick={forgotPassword} disabled={busy || !configured} className="enlace min-h-11 text-base disabled:opacity-60">
                  ¿Olvidaste tu contraseña?
                </button>
              </div>

              {error ? <Alert tone="peligro" className="mt-3">{error}</Alert> : null}
              {notice ? <Alert tone="exito" className="mt-3">{notice}</Alert> : null}

              <Button type="submit" block loading={busy} loadingText="Entrando…" disabled={!configured} className="mt-5 min-h-12 text-lg">
                Entrar
              </Button>
            </form>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitCode();
              }}
              aria-labelledby="codigo-titulo"
            >
              <div className="flex size-12 items-center justify-center rounded-lg bg-marino-900 text-white">
                <ShieldCheck aria-hidden="true" className="size-6" />
              </div>
              <h1 id="codigo-titulo" className="mt-4 text-3xl font-bold text-marino-900">
                Código de verificación
              </h1>
              <p className="mt-1.5 text-tinta-suave">Abre tu app de autenticación y escribe el código de 6 dígitos que aparece para PascalDent.</p>

              <div className="mt-7">
                <OtpInput
                  value={code}
                  onChange={setCode}
                  onComplete={(v) => void submitCode(v)}
                  disabled={busy}
                  invalid={Boolean(error)}
                  autoFocus
                  describedBy={error ? ids.otpErr : undefined}
                />
              </div>

              {error ? (
                <div id={ids.otpErr}>
                  <Alert tone="peligro" className="mt-4">{error}</Alert>
                </div>
              ) : null}

              <Button type="submit" block loading={busy} loadingText="Verificando…" className="mt-5 min-h-12 text-lg">
                Verificar
              </Button>
              <Button type="button" variant="fantasma" block onClick={backToCredentials} disabled={busy} className="mt-2">
                <ArrowLeft aria-hidden="true" className="size-5" />
                Volver
              </Button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
