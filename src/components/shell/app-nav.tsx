"use client";

import { BadgeCheck, BookText, Building2, CalendarDays, Ellipsis, CircleHelp, LogOut, Settings, Tags, UserCog, Users, Wallet, ChartColumn, ReceiptText, X, House, FileCheck2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { BotonInstalar } from "@/components/instalar/instalacion";
import { borrarTodos, hayBorradores } from "@/lib/borrador";
import { cn } from "@/lib/cn";
import type { AppModule, ModuleIcon } from "@/lib/modules";
import { createBrowserSupabase } from "@/lib/supabase/client";

export const ICONS: Record<ModuleIcon, LucideIcon> = {
  inicio: House,
  agenda: CalendarDays,
  pacientes: Users,
  caja: Wallet,
  presupuestos: ReceiptText,
  reportes: ChartColumn,
  configuracion: Settings,
  clinicas: Building2,
  usuarios: UserCog,
  planes: Tags,
  suscripciones: BadgeCheck,
  cups: BookText,
  rips: FileCheck2,
};

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Menú superior (escritorio). */
export function TopNav({ modules }: { modules: AppModule[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Módulos" className="hidden lg:block">
      <ul className="flex items-stretch gap-0.5 xl:gap-1">
        {modules.map((m) => {
          const Icon = ICONS[m.icon];
          const active = isActive(pathname, m.href);
          return (
            <li key={m.href}>
              <Link
                href={m.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-11 items-center gap-2 rounded-lg px-1.5 text-base xl:px-3 font-semibold text-white hover:bg-white/10",
                  active && "bg-white/10",
                )}
              >
                <Icon aria-hidden="true" className="hidden size-5 2xl:block" />
                {m.label}
                {active ? <span aria-hidden="true" className="absolute inset-x-3 -bottom-2 h-1 rounded-full bg-amarillo-400" /> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SignOutButton({ className, children }: { className?: string; children: React.ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      className={className}
      onClick={async () => {
        if (hayBorradores() && !window.confirm("Tienes algo escrito sin guardar. Si sales de tu cuenta se borra. ¿Salir de todas formas?")) return;
        setBusy(true);
        borrarTodos();
        await createBrowserSupabase()?.auth.signOut();
        router.replace("/login");
        router.refresh();
      }}
    >
      {children}
    </button>
  );
}

/** Ayuda: abre primero las guías de la pantalla donde está la persona. */
export function EnlaceAyuda() {
  const pathname = usePathname();
  const dentro = pathname.startsWith("/ayuda");
  return (
    <Link href={dentro ? "/ayuda" : `/ayuda?desde=${encodeURIComponent(pathname)}`} aria-current={dentro ? "page" : undefined} className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-2 text-base font-semibold text-white no-underline hover:bg-white/10 max-[359px]:ml-auto xl:px-3">
      <CircleHelp aria-hidden="true" className="size-6 text-amarillo-300 lg:size-5" />
      Ayuda
    </Link>
  );
}

/** Menú inferior (celular y tableta): hasta 4 accesos y «Más» con el resto y cerrar sesión. */
export function BottomNav({ modules }: { modules: AppModule[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // Con 5 módulos o menos caben 4 accesos + Más; «Más» siempre existe porque aloja cerrar sesión.
  const main = modules.slice(0, 4);
  const rest = modules.slice(4);
  const tab = "flex min-h-14 min-w-0 flex-1 flex-col [overflow-wrap:anywhere] items-center justify-center gap-0.5 rounded-lg px-0.5 text-center text-[0.8125rem] leading-tight font-semibold min-[360px]:text-xs min-[360px]:tracking-[-0.01em]";

  return (
    <>
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Más opciones">
          <button type="button" aria-label="Cerrar" className="absolute inset-0 bg-marino-950/50" onClick={() => setOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 rounded-t-lg border-t border-linea bg-superficie p-4 pb-24 shadow-lg">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-lg font-bold text-marino-900">Más</p>
              <button type="button" aria-label="Cerrar" onClick={() => setOpen(false)} className="flex size-11 items-center justify-center rounded-lg text-marino-900">
                <X aria-hidden="true" className="size-6" />
              </button>
            </div>
            <ul className="divide-y divide-linea">
              {rest.map((m) => {
                const Icon = ICONS[m.icon];
                return (
                  <li key={m.href}>
                    <Link href={m.href} onClick={() => setOpen(false)} className="flex min-h-12 items-center gap-3 text-base font-semibold text-marino-900">
                      <Icon aria-hidden="true" className="size-5" />
                      {m.label}
                    </Link>
                  </li>
                );
              })}
              <li className="empty:hidden"><BotonInstalar className="flex min-h-12 items-center gap-3 text-base font-semibold text-marino-900 no-underline" /></li>
              <li>
                <SignOutButton className="flex min-h-12 w-full items-center gap-3 text-base font-semibold text-peligro">
                  <LogOut aria-hidden="true" className="size-5" />
                  Cerrar sesión
                </SignOutButton>
              </li>
            </ul>
          </div>
        </div>
      ) : null}
      <nav aria-label="Módulos" className="superficie-marino fixed inset-x-0 bottom-0 z-50 border-t border-marino-700 bg-marino-900 pb-[env(safe-area-inset-bottom)] lg:hidden">
        <ul className="flex items-stretch px-1">
          {main.map((m) => {
            const Icon = ICONS[m.icon];
            const active = isActive(pathname, m.href);
            return (
              <li key={m.href} className="flex min-w-0 flex-auto">
                <Link href={m.href} aria-current={active ? "page" : undefined} className={cn(tab, active ? "bg-white/10 text-white" : "text-marino-100")}>
                  <Icon aria-hidden="true" className="size-6" />
                  {m.label}
                  <span aria-hidden="true" className={cn("h-1 w-6 rounded-full", active ? "bg-amarillo-400" : "bg-transparent")} />
                </Link>
              </li>
            );
          })}
          <li className="flex min-w-0 flex-auto">
            <button type="button" aria-expanded={open} onClick={() => setOpen(true)} className={cn(tab, "text-marino-100")}>
              <Ellipsis aria-hidden="true" className="size-6" />
              Más
              <span aria-hidden="true" className="h-1 w-6" />
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
