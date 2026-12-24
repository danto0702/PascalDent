import type { InputHTMLAttributes, Ref } from "react";
import { cn } from "@/lib/cn";

export const inputBase =
  "min-h-11 w-full rounded-lg border bg-superficie px-3.5 py-2 text-base text-tinta placeholder:text-tinta-suave/80 " +
  "disabled:cursor-not-allowed disabled:bg-superficie-2 disabled:text-tinta-suave";

/** Si el campo pide un ancho propio («w-36»), se quita el 100 % de la base: las dos clases juntas se contradicen y ganaba la de la base. */
export const baseCampo = (className?: string) => (/(^|\s)w-/.test(className ?? "") ? inputBase.replace("w-full ", "") : inputBase);

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export function Input({ invalid = false, className, ...rest }: InputProps) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cn(baseCampo(className), invalid ? "border-peligro" : "border-linea-fuerte hover:border-marino-400", className)}
      {...rest}
    />
  );
}
