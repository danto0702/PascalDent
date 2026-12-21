import { cn } from "@/lib/cn";

export type BadgeTone = "neutro" | "info" | "exito" | "aviso" | "peligro" | "marino";

const tones: Record<BadgeTone, string> = {
  neutro: "border-linea bg-superficie-2 text-tinta",
  info: "border-info-borde bg-info-fondo text-info",
  exito: "border-exito-borde bg-exito-fondo text-exito",
  aviso: "border-aviso-borde bg-aviso-fondo text-aviso",
  peligro: "border-peligro-borde bg-peligro-fondo text-peligro",
  marino: "border-marino-900 bg-marino-900 text-white",
};

/** Etiqueta corta. Siempre lleva texto (nunca solo color). */
export function Badge({ tone = "neutro", className, children }: { tone?: BadgeTone; className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex min-h-7 items-center rounded-md border px-2 text-sm font-semibold", tones[tone], className)}>{children}</span>;
}
