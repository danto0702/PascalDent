import Image from "next/image";
import { cn } from "@/lib/cn";

/** Logotipo de PascalDent: amarillo y azul sobre fondos claros; `blanco` para la barra y los paneles azul marino. */
export function Logo({ blanco = false, className }: { blanco?: boolean; className?: string }) {
  return <Image src={blanco ? "/brand/logo-blanco.svg" : "/brand/logo.svg"} alt={blanco ? "PascalDent" : "PascalDent, by PascalIA"} width={1702} height={blanco ? 429 : 484} priority unoptimized className={cn("w-auto max-w-none shrink-0", className ?? "h-9")} />;
}
