"use client";

import { LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ICONS, SignOutButton } from "@/components/shell/app-nav";
import { cn } from "@/lib/cn";
import { ADMIN_MODULES } from "@/lib/modules";

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Consola de la plataforma" className="hidden items-stretch gap-1 md:flex">
      {ADMIN_MODULES.map(({ href, label, icon }) => {
        const Icon = ICONS[icon];
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn("relative flex min-h-11 items-center gap-2 rounded-lg px-3.5 text-base font-semibold text-white hover:bg-white/10", active && "bg-white/10")}>
            <Icon aria-hidden="true" className="size-5" />
            {label}
            {active ? <span aria-hidden="true" className="absolute inset-x-3 -bottom-2 h-1 rounded-full bg-amarillo-400" /> : null}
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
