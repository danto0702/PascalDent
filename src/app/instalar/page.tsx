import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PasosInstalar } from "@/components/instalar/instalacion";
import { EnlacesLegales } from "@/components/legal/enlaces";

export const metadata: Metadata = { title: "Descargar la aplicación", description: "Instala PascalDent en tu celular, tableta o computador, sin tienda de aplicaciones." };

export default function InstalarPage() {
  return (
    <div className="flex flex-1 flex-col bg-hueso">
      <header className="superficie-marino bg-marino-900 text-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 lg:px-8">
          <Image src="/brand/logo-app.png" alt="" width={44} height={44} priority className="size-11 rounded-[10px]" />
          <Link href="/" className="inline-flex min-h-11 flex-1 items-center text-xl font-bold text-white no-underline">PascalDent</Link>
          <Link href="/login" className="inline-flex min-h-11 items-center rounded-lg px-3 text-base font-semibold text-white no-underline hover:bg-white/10">Entrar</Link>
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-5xl flex-1 grid-cols-1 content-start items-start gap-10 px-4 py-8 lg:grid-cols-[minmax(0,1fr)_17rem] lg:px-8 lg:py-12">
        <div className="grid gap-7">
          <div>
            <h1 className="text-3xl font-bold text-balance text-marino-900 lg:text-[2.75rem] lg:leading-[1.1]">Descarga PascalDent</h1>
            <p className="mt-3 max-w-[60ch] text-lg text-tinta">Se instala desde aquí, sin tienda de aplicaciones. Queda con su propio ícono y siempre abre la última versión.</p>
          </div>
          <PasosInstalar />
          <p className="max-w-[65ch] text-base text-tinta-suave">Para entrar necesitas el usuario de tu clínica. Con conexión a internet, tu información es la misma en todos tus equipos.</p>
        </div>
        <aside className="hidden rounded-lg border border-linea-fuerte bg-superficie p-5 text-center lg:block">
          <Image src="/brand/qr-instalar.svg" alt="Código QR que abre esta página en el celular" width={264} height={264} unoptimized className="w-full" />
          <p className="mt-3 text-base text-tinta">¿La quieres en el celular? Apunta la cámara a este código.</p>
        </aside>
      </main>
      <footer className="border-t border-linea bg-superficie"><EnlacesLegales className="mx-auto max-w-5xl px-4 py-4 lg:px-8" /></footer>
    </div>
  );
}
