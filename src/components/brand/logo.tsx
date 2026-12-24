import Image from "next/image";
import { cn } from "@/lib/cn";

/** Logotipo de PascalDent (amarillo y azul). Sobre el azul marino va en una placa blanca: sin ella «Dent» no se ve. */
export function Logo({ placa = false, className }: { placa?: boolean; className?: string }) {
  const logo = <Image src="/brand/logo.svg" alt="PascalDent, by PascalIA" width={1702} height={484} priority unoptimized className={cn("w-auto max-w-none", className ?? "h-9")} />;
  return placa ? <span className="inline-flex shrink-0 rounded-lg bg-white px-2 py-1">{logo}</span> : logo;
}
