import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { buttonVariants, type ButtonVariant } from "./button";

/** Enlace con la apariencia de un botón (misma altura táctil y variantes). */
export function LinkButton({ variant = "primario", className, ...rest }: ComponentProps<typeof Link> & { variant?: ButtonVariant }) {
  return (
    <Link
      className={cn("inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 py-2 text-base font-semibold transition-colors", buttonVariants[variant], className)}
      {...rest}
    />
  );
}
