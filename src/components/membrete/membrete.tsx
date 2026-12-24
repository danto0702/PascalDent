import { cn } from "@/lib/cn";
import { lineasMembrete, type Membrete } from "@/lib/membrete/membrete";

/** Encabezado de todo lo que se imprime: logotipo, nombre y datos de la clínica. `tira` = papel de 80 mm. */
export function EncabezadoMembrete({ m, tamano = "carta" }: { m: Membrete; tamano?: "carta" | "media" | "tira" }) {
  const tira = tamano === "tira";
  return (
    <header className={cn("border-b-2 border-marino-900 pb-3", tira ? "text-center" : "flex flex-wrap items-center gap-x-4 gap-y-2")}>
      {m.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- imagen privada incrustada como data URL
        <img src={m.logo} alt={`Logotipo de ${m.clinica}`} className={cn("object-contain", tira ? "mx-auto mb-1.5 max-h-[16mm] max-w-[50mm]" : tamano === "media" ? "max-h-[18mm] max-w-[36mm] object-left" : "max-h-[22mm] max-w-[52mm] object-left")} />
      ) : null}
      <div className={cn("min-w-0", !tira && "flex-1 basis-52")}>
        <p className={cn("font-bold break-words text-marino-900", tira ? "text-base leading-5" : tamano === "media" ? "text-xl leading-6" : "text-2xl leading-7")}>{m.clinica}</p>
        {lineasMembrete(m).map((l) => <p key={l} className={cn("datos break-words text-tinta-suave", tira ? "text-[12px] leading-4" : "text-sm")}>{l.split(" · ").map((x, i, t) => <span key={x} className="mr-1 inline-block max-w-full">{i < t.length - 1 ? `${x} ·` : x}</span>)}</p>)}
      </div>
    </header>
  );
}

/** Cierre: la frase de la clínica y, debajo, la nota propia del documento. */
export function PieMembrete({ m, className, children }: { m: Membrete; className?: string; children?: React.ReactNode }) {
  return (
    <footer className={cn("border-t border-linea-fuerte pt-2 text-xs text-tinta-suave break-inside-avoid", className)}>
      {m.pie ? <p className="mb-1 text-center text-sm text-tinta">{m.pie}</p> : null}
      {children ? <div className="justificado">{children}</div> : null}
    </footer>
  );
}
