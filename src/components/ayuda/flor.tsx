import { cn } from "@/lib/cn";

/** Pascalia: la flor del logo de PascalIA en 3D. `vuelta` cuenta las respuestas: con cada una inclina la cabeza. */
export function Flor({ vuelta = 0, className }: { vuelta?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- ya viene en WebP y a su tamaño
  return <img key={vuelta} src="/brand/pascalia.webp" alt="" width={208} height={208} className={cn(vuelta > 0 && "flor-saluda", className)} />;
}
