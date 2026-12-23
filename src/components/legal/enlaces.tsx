import Link from "next/link";
import { cn } from "@/lib/cn";
import { DOCUMENTOS } from "@/lib/legal/documentos";
import { EMPRESA } from "@/lib/legal/empresa";

export function EnlacesLegales({ className }: { className?: string }) {
  return (
    <nav aria-label="Información legal" className={cn("text-base text-tinta-suave", className)}>
      <ul className="flex flex-wrap gap-x-5">
        {DOCUMENTOS.map((d) => <li key={d.slug}><Link href={`/legal/${d.slug}`} className="enlace inline-flex min-h-11 items-center">{d.menu}</Link></li>)}
      </ul>
      <p className="mt-1">PascalDent es de {EMPRESA.razonSocial}, NIT <span className="datos">{EMPRESA.nit}</span>.</p>
    </nav>
  );
}
