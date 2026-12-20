import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/cn";

export type AlertTone = "info" | "exito" | "aviso" | "peligro";

const tones: Record<AlertTone, { box: string; Icon: typeof Info }> = {
  info: { box: "border-info-borde bg-info-fondo text-info", Icon: Info },
  exito: { box: "border-exito-borde bg-exito-fondo text-exito", Icon: CircleCheck },
  aviso: { box: "border-aviso-borde bg-aviso-fondo text-aviso", Icon: TriangleAlert },
  peligro: { box: "border-peligro-borde bg-peligro-fondo text-peligro", Icon: CircleAlert },
};

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: AlertTone;
  title?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const { box, Icon } = tones[tone];
  return (
    <div role={tone === "peligro" || tone === "aviso" ? "alert" : "status"} className={cn("flex gap-3 rounded-lg border p-4", box, className)}>
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <div className="text-base">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={title ? "mt-0.5" : undefined}>{children}</div> : null}
      </div>
    </div>
  );
}
