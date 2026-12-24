import { Logo } from "@/components/brand/logo";
import Link from "next/link";
import { EnlacesLegales } from "@/components/legal/enlaces";
import { LEGAL } from "@/lib/legal/empresa";

export const metadata = { robots: LEGAL.borrador ? { index: false, follow: false } : undefined };

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col bg-hueso">
      <header className="superficie-marino bg-marino-900 text-white print:hidden">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3 px-5 py-3">
          <Link href="/legal" className="inline-flex min-h-11 items-center"><Logo blanco className="h-9 sm:h-11" /></Link>
          <Link href="/" className="ml-auto inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-4">Ir a la aplicación</Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8">{children}</main>
      <footer className="border-t border-linea bg-superficie print:hidden"><EnlacesLegales className="mx-auto max-w-3xl px-5 py-4" /></footer>
    </div>
  );
}
