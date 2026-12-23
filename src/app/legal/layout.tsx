import Image from "next/image";
import Link from "next/link";
import { EnlacesLegales } from "@/components/legal/enlaces";
import { LEGAL } from "@/lib/legal/empresa";

export const metadata = { robots: LEGAL.borrador ? { index: false, follow: false } : undefined };

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col bg-hueso">
      <header className="superficie-marino bg-marino-900 text-white print:hidden">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3 px-5 py-3">
          <Image src="/brand/logo-app.png" alt="" width={48} height={48} className="size-12 rounded-xl" />
          <Link href="/legal" className="inline-flex min-h-11 items-center text-xl font-bold text-white no-underline">PascalDent</Link>
          <Link href="/" className="ml-auto inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-4">Ir a la aplicación</Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-8">{children}</main>
      <footer className="border-t border-linea bg-superficie print:hidden"><EnlacesLegales className="mx-auto max-w-3xl px-5 py-4" /></footer>
    </div>
  );
}
