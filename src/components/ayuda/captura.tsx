import { cn } from "@/lib/cn";
import { zonaDe, type Captura as Id } from "@/lib/ayuda/guias";

const TAMANO = { m: [780, 1560], d: [1800, 1125] } as const;

/** Pantalla real de la aplicación con la zona que importa iluminada. La luz se desliza al cambiar de paso. */
export function Captura({ id, tipo, alt, senalar = true, prioridad = false, className }: { id: Id; tipo: "m" | "d"; alt: string; senalar?: boolean; prioridad?: boolean; className?: string }) {
  const [x, y, w, h] = zonaDe(id, tipo);
  return (
    <div className={cn("relative overflow-hidden border border-linea-fuerte bg-superficie shadow-lg", tipo === "m" ? "aspect-[1/2] rounded-[1.25rem]" : "aspect-[8/5] rounded-lg", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- ya viene en WebP y a su tamaño; «lazy» evita bajar la versión oculta */}
      <img src={`/ayuda/${id}-${tipo}.webp`} alt={alt} width={TAMANO[tipo][0]} height={TAMANO[tipo][1]} loading={prioridad ? "eager" : "lazy"} decoding="async" className="size-full object-cover" />
      {senalar ? <span aria-hidden="true" className="foco-guia" style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` }} /> : null}
    </div>
  );
}
