"use client";

import { CircleCheck, ShieldCheck } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { OtpInput } from "@/components/ui/otp-input";
import { authErrorMessage } from "@/lib/auth-errors";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { AuthCard } from "./auth-card";

type Step = "inicio" | "codigo" | "listo";

export function Enroll2fa({ next, required }: { next: string; required: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("inicio");
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start() {
    setError(null);
    const supabase = createBrowserSupabase();
    if (!supabase) return;
    setBusy(true);
    try {
      // Si quedó un intento a medias, se descarta para poder generar un QR nuevo.
      const { data: list } = await supabase.auth.mfa.listFactors();
      for (const f of list?.all ?? []) {
        if (f.factor_type === "totp" && f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error: e } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "PascalDent", issuer: "PascalDent" });
      if (e || !data) return setError(authErrorMessage(e, "mfa"));
      setFactorId(data.id);
      setQr(data.totp.qr_code);
      setSecret(data.totp.secret);
      setStep("codigo");
    } catch (err) {
      setError(authErrorMessage(err, "mfa"));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(value = code) {
    setError(null);
    if (value.length !== 6) return setError("El código debe tener 6 dígitos. Complétalo y vuelve a tocar «Confirmar».");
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
      setStep("listo");
    } catch (err) {
      setError(authErrorMessage(err, "mfa"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard piece={step === "listo" ? 21 : 11} stepLabel={step === "inicio" ? "Paso 1 de 3" : step === "codigo" ? "Paso 2 de 3" : "Paso 3 de 3"}>
      {step === "listo" ? (
        <div>
          <div className="flex size-12 items-center justify-center rounded-lg bg-exito text-white">
            <CircleCheck aria-hidden="true" className="size-6" />
          </div>
          <h1 className="mt-4 text-3xl font-bold text-marino-900">Tu cuenta quedó protegida</h1>
          <p className="mt-1.5 text-tinta-suave">Desde ahora, al ingresar te pediremos el código de 6 dígitos de tu app de autenticación.</p>
          <Button block className="mt-6 min-h-12 text-lg" onClick={() => { router.replace(next); router.refresh(); }}>Continuar</Button>
        </div>
      ) : (
        <div>
          <div className="flex size-12 items-center justify-center rounded-lg bg-marino-900 text-white">
            <ShieldCheck aria-hidden="true" className="size-6" />
          </div>
          <h1 className="mt-4 text-3xl font-bold text-marino-900">Activa la verificación en dos pasos</h1>
          <p className="mt-1.5 text-tinta-suave">
            {required ? "Tu rol la necesita para proteger los datos de los pacientes. " : ""}Te toma un minuto y solo se hace una vez.
          </p>

          {step === "inicio" ? (
            <div className="mt-6">
              <ol className="list-decimal space-y-2 pl-6 text-base">
                <li>Instala una app de autenticación en tu celular (Google Authenticator, Microsoft Authenticator o Authy).</li>
                <li>Toca «Generar código QR» y escanéalo con la app.</li>
                <li>Escribe aquí el código de 6 dígitos que muestre la app.</li>
              </ol>
              {error ? <Alert tone="peligro" className="mt-4">{error}</Alert> : null}
              <Button block loading={busy} loadingText="Generando…" onClick={start} className="mt-6 min-h-12 text-lg">Generar código QR</Button>
            </div>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); void confirm(); }} className="mt-6">
              <p className="font-semibold text-tinta">Escanea este QR con tu app de autenticación</p>
              {qr ? (
                <div className="mt-3 inline-block rounded-lg border border-linea bg-white p-3">
                  <Image src={qr} alt="Código QR para tu app de autenticación" width={192} height={192} unoptimized className="size-48" />
                </div>
              ) : null}
              <p className="mt-3 text-sm text-tinta-suave">¿No puedes escanear? Escribe esta clave en la app:</p>
              <p className="mt-1 break-all rounded-lg bg-superficie-2 px-3 py-2 font-mono text-base text-tinta" data-datos="">{secret}</p>
              <p className="mt-6 font-semibold text-tinta">Escribe el código de 6 dígitos</p>
              <div className="mt-2">
                <OtpInput value={code} onChange={setCode} onComplete={(v) => void confirm(v)} disabled={busy} invalid={Boolean(error)} autoFocus />
              </div>
              {error ? <Alert tone="peligro" className="mt-4">{error}</Alert> : null}
              <Button type="submit" block loading={busy} loadingText="Confirmando…" className="mt-5 min-h-12 text-lg">Confirmar</Button>
            </form>
          )}
        </div>
      )}
    </AuthCard>
  );
}
