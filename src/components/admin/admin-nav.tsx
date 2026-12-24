"use client";

import { LogOut, MessageCircleQuestion, Stethoscope, TableProperties } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ICONS, SignOutButton } from "@/components/shell/app-nav";
import { cn } from "@/lib/cn";
import { ADMIN_MODULES } from "@/lib/modules";

const ENLACES = [
  ...ADMIN_MODULES.map(({ href, label, icon }) => ({ href, label, Icon: ICONS[icon] })),
  { href: "/admin/cie10", label: "CIE-10", Icon: Stethoscope },
  { href: "/admin/rips", label: "RIPS", Icon: TableProperties },
  { href: "/admin/dudas", label: "Dudas", Icon: MessageCircleQuestion },
];

/** En pantallas medianas van sin ícono, para que quepan en una sola línea. */
export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Consola de la plataforma" className="hidden flex-wrap items-stretch gap-x-0.5 md:flex">
      {ENLACES.map(({ href, label, Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn("relative flex min-h-11 items-center gap-2 rounded-lg px-2.5 text-base font-semibold whitespace-nowrap text-white hover:bg-white/10", active && "bg-white/10")}>
            <Icon aria-hidden="true" className="hidden size-5 min-[1440px]:block" />
            {label}
            {active ? <span aria-hidden="true" className="absolute inset-x-2.5 bottom-0 h-1 rounded-full bg-amarillo-400" /> : null}
          </Link>
        );
      })}
    </nav>
  );
}

export function AdminSignOut() {
  return (
    <SignOutButton className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-base font-semibold text-white hover:bg-white/10">
      <LogOut aria-hidden="true" className="size-5" />
      Salir
    </SignOutButton>
  );
}
