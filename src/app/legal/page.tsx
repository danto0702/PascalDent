import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { DOCUMENTOS } from "@/lib/legal/documentos";

export const metadata = { title: "Información legal" };

export default function LegalPage() {
  return (
    <>
      <h1 className="text-3xl font-bold text-marino-900">Información legal</h1>
      <ul className="mt-5 divide-y divide-linea border-y border-linea">
        {DOCUMENTOS.map((d) => (
          <li key={d.slug}>
            <Link href={`/legal/${d.slug}`} className="flex min-h-16 items-center gap-3 py-3 no-underline hover:bg-marino-50">
              <span className="min-w-0 flex-1"><span className="block text-lg font-bold text-marino-900">{d.titulo}</span><span className="block text-base text-tinta-suave">{d.resumen}</span></span>
              <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-marino-700" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
