"use client";

import { KeyRound } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import { OtpInput } from "@/components/ui/otp-input";
import { PasswordInput } from "@/components/ui/password-input";
import { authErrorMessage } from "@/lib/auth-errors";
import { validateNewPassword } from "@/lib/password";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { AuthCard } from "./auth-card";

type Phase = "verificando" | "codigo" | "formulario" | "invalido" | "hecho";

/** Lee errores que Supabase pone en el fragmento (#error_code=otp_expired&...) o en la consulta. */
function linkError(params: URLSearchParams): { code?: string } | null {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const code = hash.get("error_code") ?? params.get("error_code");
  return code || hash.get("error") || params.get("error") ? { code: code ?? "otp_expired" } : null;
}

export function ResetView() {
  const router = useRouter();
  const params = useSearchParams();
  const ids = { pass: useId(), confirm: useId() };
  const started = useRef(false);
  const [phase, setPhase] = useState<Phase>("verificando");
  const [error, setError] = useState<string | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ password?: string; confirm?: string }>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const supabase = createBrowserSupabase();
    (async () => {
      if (!supabase) throw { message: "Falta configurar el servidor de acceso. Avisa a soporte." };
      const bad = linkError(params);
      if (bad) throw bad;
      const code = params.get("code");
      const tokenHash = params.get("token_hash");
      if (code) {
        const { error: e } = await supabase.auth.exchangeCodeForSession(code);
        if (e) throw e;
      } else if (tokenHash && params.get("type") === "recovery") {
        const { error: e } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
        if (e) throw e;
      } else {
        throw { code: "otp_expired" };
      }
      // Que el enlace no quede en la barra de direcciones ni en el historial.
      window.history.replaceState(null, "", "/restablecer");
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
        const { data: f } = await supabase.auth.mfa.listFactors();
        setFactorId(f?.totp[0]?.id ?? null);
        setPhase("codigo");
      } else setPhase("formulario");
    })().catch((err) => {
      setError(authErrorMessage(err, "reset"));
      setPhase("invalido");
    });
  }, [params]);

  async function verifyCode(value = otp) {
    setError(null);
    if (value.length !== 6) return setError("El código debe tener 6 dígitos. Complétalo y vuelve a tocar «Verificar».");
    const supabase = createBrowserSupabase();
    if (!supabase || !factorId) return;
    setBusy(true);
    try {
      const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId });
      if (chErr || !ch) return setError(authErrorMessage(chErr, "mfa"));
      const { error: vErr } = await supabase.auth.mfa.verify({ factorId, challengeId: ch.id, code: value });
      if (vErr) {
        setError(authErrorMessage(vErr, "mfa"));
        setOtp("");
        return;
      }
      setPhase("formulario");
    } catch (err) {
      setError(authErrorMessage(err, "mfa"));
    } finally {
      setBusy(false);
    }
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const invalid = validateNewPassword(password, confirm);
    setFieldErrors(invalid ?? {});
    if (invalid) return;
    const supabase = createBrowserSupabase();
    if (!supabase) return;
    setBusy(true);
    try {
      const { error: e2 } = await supabase.auth.updateUser({ password });
      if (e2) return setError(authErrorMessage(e2, "reset"));
      await supabase.auth.signOut();
      setPhase("hecho");
    } catch (err) {
      setError(authErrorMessage(err, "reset"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard piece={phase === "hecho" ? 21 : 11} stepLabel="Contraseña nueva">
      <div className="flex size-12 items-center justify-center rounded-lg bg-marino-900 text-white">
        <KeyRound aria-hidden="true" className="size-6" />
      </div>
      {phase === "verificando" ? (
        <div role="status"><h1 className="mt-4 text-3xl font-bold text-marino-900">Revisando tu enlace…</h1></div>
      ) : null}

      {phase === "invalido" ? (
        <div>
          <h1 className="mt-4 text-3xl font-bold text-marino-900">No pudimos abrir el enlace</h1>
          <Alert tone="peligro" className="mt-4">{error}</Alert>
          <Link href="/recuperar" className="mt-5 inline-flex min-h-12 items-center justify-center rounded-lg border border-amarillo-500 bg-amarillo-400 px-5 text-lg font-semibold text-marino-900 hover:bg-amarillo-300">Pedir un enlace nuevo</Link>
        </div>
      ) : null}

      {phase === "codigo" ? (
        <form onSubmit={(e) => { e.preventDefault(); void verifyCode(); }}>
          <h1 className="mt-4 text-3xl font-bold text-marino-900">Primero confirma que eres tú</h1>
          <p className="mt-1.5 text-tinta-suave">Escribe el código de 6 dígitos de tu app de autenticación.</p>
          <div className="mt-6"><OtpInput value={otp} onChange={setOtp} onComplete={(v) => void verifyCode(v)} disabled={busy} invalid={Boolean(error)} autoFocus /></div>
          {error ? <Alert tone="peligro" className="mt-4">{error}</Alert> : null}
          <Button type="submit" block loading={busy} loadingText="Verificando…" className="mt-5 min-h-12 text-lg">Verificar</Button>
        </form>
      ) : null}

      {phase === "formulario" ? (
        <form onSubmit={savePassword} noValidate>
          <h1 className="mt-4 text-3xl font-bold text-marino-900">Crea tu contraseña nueva</h1>
          <p className="mt-1.5 text-tinta-suave">Usa al menos 8 caracteres, con letras y números.</p>
          <div className="mt-6">
            <Label htmlFor={ids.pass}>Contraseña nueva</Label>
            <PasswordInput id={ids.pass} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} invalid={Boolean(fieldErrors.password)} aria-describedby={fieldErrors.password ? `${ids.pass}-err` : undefined} disabled={busy} />
            <FieldError id={`${ids.pass}-err`}>{fieldErrors.password}</FieldError>
          </div>
          <div className="mt-5">
            <Label htmlFor={ids.confirm}>Repite la contraseña</Label>
            <PasswordInput id={ids.confirm} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} invalid={Boolean(fieldErrors.confirm)} aria-describedby={fieldErrors.confirm ? `${ids.confirm}-err` : undefined} disabled={busy} />
            <FieldError id={`${ids.confirm}-err`}>{fieldErrors.confirm}</FieldError>
          </div>
          {error ? <Alert tone="peligro" className="mt-4">{error}</Alert> : null}
          <Button type="submit" block loading={busy} loadingText="Guardando…" className="mt-5 min-h-12 text-lg">Guardar contraseña</Button>
        </form>
      ) : null}

      {phase === "hecho" ? (
        <div>
          <h1 className="mt-4 text-3xl font-bold text-marino-900">Contraseña actualizada</h1>
          <Alert tone="exito" className="mt-4">Ya puedes ingresar con tu contraseña nueva.</Alert>
          <Button block className="mt-5 min-h-12 text-lg" onClick={() => { router.replace("/login"); router.refresh(); }}>Ir a ingresar</Button>
        </div>
      ) : null}
    </AuthCard>
  );
}
