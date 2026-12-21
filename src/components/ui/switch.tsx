"use client";

import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface SwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "role"> {
  checked: boolean;
  onCheckedChange?: (checked: boolean) => void;
}

/** Interruptor accesible (role=switch). Objetivo táctil de 44 px; el estado no depende solo del color. */
export function Switch({ checked, onCheckedChange, disabled, className, ...rest }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange?.(!checked)}
      className={cn("group inline-flex min-h-11 min-w-14 shrink-0 items-center justify-center rounded-lg disabled:cursor-not-allowed", className)}
      {...rest}
    >
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-8 w-14 items-center rounded-full border-2 transition-colors",
          checked ? "border-marino-900 bg-marino-900" : "border-linea-fuerte bg-superficie-2",
          disabled && "opacity-55",
        )}
      >
        <span className={cn("absolute size-5 rounded-full transition-all", checked ? "left-[calc(100%-1.5rem)] bg-amarillo-400" : "left-1 bg-linea-fuerte")} />
      </span>
    </button>
  );
}
