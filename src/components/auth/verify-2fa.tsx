"use client";

import { ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { OtpInput } from "@/components/ui/otp-input";
import { authErrorMessage } from "@/lib/auth-errors";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { AuthCard } from "./auth-card";

export function Verify2fa({ next }: { next: string }) {
  const router = useRouter();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void createBrowserSupabase()
      ?.auth.mfa.listFactors()
      .then(({ data, error: e }) => {
        if (e) setError(authErrorMessage(e, "mfa"));
        else setFactorId(data.totp[0]?.id ?? null);
      });
  }, []);

  async function submit(value = code) {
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
        setCode("");
        return;
      }
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError(authErrorMessage(err, "mfa"));
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    await createBrowserSupabase()?.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <AuthCard piece={21} stepLabel="Verificación">
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} aria-labelledby="v2fa-titulo">
        <div className="flex size-12 items-center justify-center rounded-lg bg-marino-900 text-white">
          <ShieldCheck aria-hidden="true" className="size-6" />
        </div>
        <h1 id="v2fa-titulo" className="mt-4 text-3xl font-bold text-marino-900">Código de verificación</h1>
        <p className="mt-1.5 text-tinta-suave">Abre tu app de autenticación y escribe el código de 6 dígitos que aparece para PascalDent.</p>
        <div className="mt-7">
          <OtpInput value={code} onChange={setCode} onComplete={(v) => void submit(v)} disabled={busy || !factorId} invalid={Boolean(error)} autoFocus />
        </div>
        {error ? <Alert tone="peligro" className="mt-4">{error}</Alert> : null}
        <Button type="submit" block loading={busy} loadingText="Verificando…" disabled={!factorId} className="mt-5 min-h-12 text-lg">Verificar</Button>
        <Button type="button" variant="fantasma" block onClick={leave} disabled={busy} className="mt-2">Salir</Button>
      </form>
    </AuthCard>
  );
}
