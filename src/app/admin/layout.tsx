export const dynamic = "force-dynamic";

import Image from "next/image";
import { AdminNav, AdminSignOut } from "@/components/admin/admin-nav";
import { BottomNav } from "@/components/shell/app-nav";
import { ADMIN_MODULES } from "@/lib/modules";
import { requirePlatformAdmin } from "@/lib/auth.server";

export const metadata = { title: { default: "Plataforma", template: "%s · Plataforma · PascalDent" } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { profile, user } = await requirePlatformAdmin();
  return (
    <div className="flex min-h-dvh flex-col bg-hueso">
      <header className="superficie-marino sticky top-0 z-30 bg-marino-900 text-white shadow-md">
        <div className="mx-auto flex min-h-16 max-w-[1440px] flex-wrap items-center gap-x-4 gap-y-1 px-4 py-1 lg:px-6">
          <Image src="/brand/logo-app.png" alt="PascalDent" width={40} height={40} priority className="size-10 rounded-[10px]" />
          <span className="text-lg font-bold">
            PascalDent<span className="hidden font-normal text-marino-200 sm:max-md:inline xl:inline"> · Plataforma</span>
          </span>
          <div className="ml-2 hidden flex-1 md:block">
            <AdminNav />
          </div>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden max-w-60 truncate text-sm text-marino-100 xl:inline" title="Super administrador">
              {profile?.full_name ?? user.email}
            </span>
            <span className="hidden md:inline"><AdminSignOut /></span>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 pb-24 md:pb-8 lg:px-6 lg:py-8">{children}</main>
      <BottomNav modules={[...ADMIN_MODULES]} />
    </div>
  );
}
