import Image from "next/image";
import { FdiGrid } from "@/components/brand/fdi-grid";

/** Marco de las pantallas de cuenta (2FA, recuperar, restablecer): barra marino, tarjeta clara y la pieza FDI del paso. */
export function AuthCard({
  piece,
  stepLabel,
  children,
}: {
  /** Pieza FDI que se ilumina para el paso actual. */
  piece: number;
  stepLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-hueso">
      <header className="superficie-marino bg-marino-900 text-white shadow-md">
        <div className="mx-auto flex min-h-16 max-w-3xl items-center gap-3 px-4">
          <Image src="/brand/logo-app.png" alt="" width={40} height={40} priority className="size-10 rounded-[10px]" />
          <span className="text-lg font-bold">PascalDent</span>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 py-8 sm:py-12">
        <div className="rounded-lg border border-linea bg-superficie p-5 shadow-sm sm:p-8">{children}</div>
        <div className="mt-6 flex items-center gap-4 px-1 text-marino-400">
          <FdiGrid highlight={[piece]} className="w-40 shrink-0 text-marino-400" />
          {stepLabel ? <p className="text-sm text-tinta-suave" data-datos="">{stepLabel} · pieza {piece}</p> : null}
        </div>
      </main>
    </div>
  );
}
