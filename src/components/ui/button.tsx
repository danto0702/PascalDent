import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import { Spinner } from "./spinner";

export type ButtonVariant = "primario" | "secundario" | "fantasma" | "peligro";

export const buttonVariants: Record<ButtonVariant, string> = {
  // Amarillo = lo accionable; el texto va siempre en marino.
  primario:
    "bg-amarillo-400 text-marino-900 shadow-sm hover:bg-amarillo-300 active:bg-amarillo-500 border border-amarillo-500",
  secundario:
    "bg-superficie text-marino-900 border border-marino-900 hover:bg-marino-50 active:bg-marino-100",
  fantasma: "bg-transparent text-marino-800 border border-transparent hover:bg-marino-50 active:bg-marino-100",
  peligro: "bg-peligro text-white border border-peligro hover:bg-[#8a2721] active:bg-[#74211c]",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  loading?: boolean;
  loadingText?: string;
  block?: boolean;
}

export function Button({
  variant = "primario",
  loading = false,
  loadingText,
  block = false,
  disabled,
  className,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg py-2 text-base font-semibold transition-colors",
        // Un relleno propio («px-0») reemplaza al de la base; juntos se contradicen.
        !/(^|\s)px-/.test(className ?? "") && "px-5",
        "disabled:cursor-not-allowed disabled:border-linea disabled:bg-superficie-2 disabled:text-tinta-suave disabled:shadow-none",
        buttonVariants[variant],
        block && "w-full",
        className,
      )}
      {...rest}
    >
      {loading ? <Spinner /> : null}
      {loading && loadingText ? loadingText : children}
    </button>
  );
}
