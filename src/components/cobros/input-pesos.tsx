"use client";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";

/** Valor en pesos enteros: muestra «$ 1.234.567» mientras se escribe y entrega un número (o null si está vacío). No admite decimales. */
export function InputPesos({ id, valor, onChange, invalid, className, placeholder = "0", "aria-describedby": describedBy, autoFocus, grande = false, disabled }: {
  id: string;
  valor: number | null;
  onChange: (n: number | null) => void;
  invalid?: boolean;
  className?: string;
  placeholder?: string;
  "aria-describedby"?: string;
  autoFocus?: boolean;
  grande?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="relative">
      <span aria-hidden="true" className={cn("pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-semibold text-tinta-suave", grande ? "text-2xl" : "text-base")}>$</span>
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled}
        aria-describedby={describedBy}
        placeholder={placeholder}
        invalid={invalid}
        value={valor === null ? "" : valor.toLocaleString("es-CO")}
        onChange={(e) => {
          const d = e.target.value.replace(/\D/g, "").slice(0, 12);
          onChange(d ? Math.min(Number(d), 100_000_000_000) : null);
        }}
        className={cn("datos pl-8 text-right", grande && "min-h-14 pl-10 text-3xl font-bold", className)}
      />
    </div>
  );
}
