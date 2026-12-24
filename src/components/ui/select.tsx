import type { SelectHTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import { baseCampo } from "./input";

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

export function Select({ invalid = false, className, children, ...rest }: SelectProps) {
  return (
    <select aria-invalid={invalid || undefined} className={cn(baseCampo(className), "appearance-auto pr-8", invalid ? "border-peligro" : "border-linea-fuerte hover:border-marino-400", className)} {...rest}>
      {children}
    </select>
  );
}
