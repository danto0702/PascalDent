"use client";

import { useRef } from "react";
import { cn } from "@/lib/cn";
import { applyOtpInput, OTP_LENGTH, sanitizeOtp } from "@/lib/otp";
import { inputBase } from "./input";

export interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  length?: number;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  /** Nombre accesible del grupo. */
  label?: string;
  describedBy?: string;
}

export function OtpInput({
  value,
  onChange,
  onComplete,
  length = OTP_LENGTH,
  disabled,
  invalid,
  autoFocus,
  label = "Código de verificación",
  describedBy,
}: OtpInputProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const code = sanitizeOtp(value, length);

  function commit(next: string, focus: number) {
    onChange(next);
    refs.current[focus]?.focus();
    refs.current[focus]?.select();
    if (next.length === length) onComplete?.(next);
  }

  return (
    <div role="group" aria-label={label} aria-describedby={describedBy} className="flex gap-2 sm:gap-3">
      {Array.from({ length }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={code[i] ?? ""}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={length}
          autoFocus={autoFocus && i === 0}
          disabled={disabled}
          aria-label={`Dígito ${i + 1} de ${length}`}
          aria-invalid={invalid || undefined}
          data-datos=""
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const { value: next, focus } = applyOtpInput(code, i, e.target.value, length);
            commit(next, focus);
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !code[i] && i > 0) {
              e.preventDefault();
              commit(code.slice(0, i - 1) + code.slice(i), i - 1);
            } else if (e.key === "ArrowLeft" && i > 0) {
              e.preventDefault();
              refs.current[i - 1]?.focus();
            } else if (e.key === "ArrowRight" && i < length - 1) {
              e.preventDefault();
              refs.current[i + 1]?.focus();
            }
          }}
          onPaste={(e) => {
            e.preventDefault();
            const pasted = sanitizeOtp(e.clipboardData.getData("text"), length);
            if (!pasted) return;
            commit(pasted, Math.min(pasted.length, length - 1));
          }}
          className={cn(
            inputBase,
            "h-14 min-w-0 flex-1 px-0 text-center text-2xl font-semibold",
            invalid ? "border-peligro" : "border-linea-fuerte hover:border-marino-400",
          )}
        />
      ))}
    </div>
  );
}
