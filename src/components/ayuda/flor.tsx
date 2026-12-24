import { cn } from "@/lib/cn";

export type Pose = "normal" | "saluda" | "piensa" | "celebra" | "nose";
export const POSES: readonly Pose[] = ["normal", "saluda", "piensa", "celebra", "nose"];
const archivo = (p: Pose) => `/brand/pascalia${p === "normal" ? "" : `-${p}`}.webp`;

/** Pascalia: la flor del logo de PascalIA en 3D. Al cambiar de pose (o de `vuelta`) inclina la cabeza. */
export function Flor({ pose = "normal", vuelta = 0, className }: { pose?: Pose; vuelta?: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- ya viene en WebP y a su tamaño
  return <img key={`${pose}${vuelta}`} src={archivo(pose)} alt="" width={240} height={240} data-pose={pose} className={cn((vuelta > 0 || pose !== "normal") && "flor-saluda", className)} />;
}

/** Baja todas las poses al abrir el chat, para que el cambio de cara no parpadee. */
export function PrecargarPoses() {
  return <>{POSES.map((p) => <link key={p} rel="preload" as="image" href={archivo(p)} />)}</>;
}
