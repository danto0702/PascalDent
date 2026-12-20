import { CircleAlert } from "lucide-react";
import { cn } from "@/lib/cn";

/** Mensaje de error de un campo. Enlázalo con aria-describedby desde el campo. */
export function FieldError({ id, children, className }: { id?: string; children?: React.ReactNode; className?: string }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className={cn("mt-1.5 flex items-start gap-1.5 text-sm font-medium text-peligro", className)}>
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
