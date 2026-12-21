"use client";

import { ArrowLeft, KeyRound } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authErrorMessage } from "@/lib/auth-errors";
import { validateEmail } from "@/lib/password";
import { createBrowserSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { AuthCard } from "./auth-card";

export function RecoverView() {
  const params = useSearchParams();
  const id = useId();
  const [email, setEmail] = useState(params.get("correo") ?? "");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const configured = isSupabaseConfigured();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const invalid = validateEmail(email);
    setFieldError(invalid ?? undefined);
    if (invalid) return;
    const supabase = createBrowserSupabase();
    if (!supabase) return;
    setBusy(true);
    try {
      const value = email.trim();
      const { error: e2 } = await supabase.auth.resetPasswordForEmail(value, { redirectTo: `${window.location.origin}/restablecer` });
      if (e2) setError(authErrorMessage(e2, "reset"));
      else setSentTo(value);
    } catch (err) {
      setError(authErrorMessage(err, "reset"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard piece={11} stepLabel="Recuperar acceso">
      <div className="flex size-12 items-center justify-center rounded-lg bg-marino-900 text-white">
        <KeyRound aria-hidden="true" className="size-6" />
      </div>
      <h1 className="mt-4 text-3xl font-bold text-marino-900">Recuperar contraseña</h1>
      {sentTo ? (
        <div className="mt-4">
          <Alert tone="exito" title="Revisa tu correo">
            Si {sentTo} tiene una cuenta, le enviamos un enlace para crear una contraseña nueva. Ábrelo en este mismo navegador. Si no lo ves, mira la carpeta de spam.
          </Alert>
          <Link href="/login" className="enlace mt-5 inline-flex min-h-11 items-center gap-2 text-base"><ArrowLeft aria-hidden="true" className="size-4" />Volver a ingresar</Link>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mt-2">
          <p className="text-tinta-suave">Escribe el correo de tu cuenta y te enviamos un enlace para crear una contraseña nueva.</p>
          <div className="mt-6">
            <Label htmlFor={id}>Correo electrónico</Label>
            <Input id={id} type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} invalid={Boolean(fieldError)} aria-describedby={fieldError ? `${id}-err` : undefined} disabled={busy || !configured} />
            <FieldError id={`${id}-err`}>{fieldError}</FieldError>
          </div>
          {error ? <Alert tone="peligro" className="mt-4">{error}</Alert> : null}
          <Button type="submit" block loading={busy} loadingText="Enviando…" disabled={!configured} className="mt-5 min-h-12 text-lg">Enviar enlace</Button>
          <Link href="/login" className="enlace mt-3 inline-flex min-h-11 items-center gap-2 text-base"><ArrowLeft aria-hidden="true" className="size-4" />Volver a ingresar</Link>
        </form>
      )}
    </AuthCard>
  );
}
