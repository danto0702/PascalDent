export const dynamic = "force-dynamic";

import { Logo } from "@/components/brand/logo";
import { Building2, LogOut } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { FranjaBorradores, ProveedorBorradores } from "@/components/borrador/borradores";
import { Asistente } from "@/components/ayuda/asistente";
import { BottomNav, EnlaceAyuda, SignOutButton, TopNav } from "@/components/shell/app-nav";
import { ADMIN_MODULES, APP_MODULES, visibleModules } from "@/lib/modules";
import { createClient } from "@/lib/supabase/server";
import { avisoSuscripcion, type Suscripcion } from "@/lib/suscripciones";

/** Carga sesión, clínica y módulos habilitados. Devuelve null si no hay sesión (o falta configuración). */
async function loadShell() {
  let supabase;
  try {
    supabase = await createClient();
  } catch {
    return null; // faltan variables de entorno: /login muestra el aviso
  }
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return null;

  const { data: profile, error: sinLeer } = await supabase.from("profiles").select("clinic_id, full_name, is_platform_admin").eq("user_id", user.id).maybeSingle();
  const clinicId = profile?.clinic_id ?? null;
  // Las cuentas se comparten con otras aplicaciones: sin perfil con clínica (o de plataforma) no se entra a PascalDent.
  if (!clinicId && profile?.is_platform_admin !== true) return sinLeer ? "sin_leer" : "sin_acceso";

  let clinicName: string | null = null;
  // Clínica suspendida o usuario desactivado: la base ya no entrega la clínica, aunque el perfil la tenga.
  let enPausa = false;
  // Terminada la gracia la base no deja guardar nada (lo saben todos los roles, no solo el dueño).
  let soloConsulta = false;
  let aviso: ReturnType<typeof avisoSuscripcion> = null;
  const enabled: Record<string, boolean> = {};
  if (clinicId) {
    const { data: clinic, error } = await supabase.from("clinics").select("name").eq("id", clinicId).maybeSingle();
    enPausa = !clinic && !error;
    clinicName = clinic?.name ?? null;
    // feature_enabled() es la misma cascada que resolveFeature (plan, clínica, rol, usuario).
    const codes = [...new Set(APP_MODULES.flatMap((m) => (m.feature ? [m.feature] : [])))];
    const [suscripcion, consulta] = await Promise.all([
      supabase.rpc("my_subscription"),
      supabase.rpc("solo_consulta"),
      ...codes.map(async (code) => {
        const { data: ok } = await supabase.rpc("feature_enabled", { clinic: clinicId, user: user.id, code });
        enabled[code] = ok === true;
      }),
    ]);
    soloConsulta = consulta.data === true;
    // La base solo responde al dueño o administrador; si falla, no se muestra aviso.
    aviso = avisoSuscripcion(suscripcion.data as Suscripcion | null);
    // RIPS es solo para el dueño o un administrador.
    if (enabled.rips) enabled.rips = (await supabase.rpc("is_clinic_admin")).data === true;
  }
  return { userId: user.id, userName: profile?.full_name ?? user.email ?? "", clinicName, isPlatformAdmin: profile?.is_platform_admin === true, enabled, enPausa, aviso, soloConsulta };
}

/** Cuenta válida que no es de ninguna clínica: no ve el programa, solo cómo salir. */
function SinAcceso({ falla }: { falla: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col bg-hueso">
      <header className="superficie-marino flex min-h-16 items-center bg-marino-900 px-4 text-white lg:px-6"><Logo blanco className="h-9" /></header>
      <main className="mx-auto w-full max-w-xl px-4 py-12">
        <h1 className="mb-4 text-3xl font-bold text-marino-900">{falla ? "No pudimos abrir tu cuenta" : "Esta cuenta no tiene acceso a PascalDent"}</h1>
        <Alert tone="aviso" title={falla ? "Revisa tu conexión e intenta de nuevo" : "No pertenece a ninguna clínica"}>
          {falla ? "Tus datos siguen guardados. Actualiza la página en un momento." : "Si trabajas en una clínica que usa PascalDent, pide tu usuario a quien la administra."}
        </Alert>
        <SignOutButton className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-lg border border-marino-900 bg-superficie px-5 text-base font-semibold text-marino-900 hover:bg-marino-50">
          <LogOut aria-hidden="true" className="size-5" />
          Salir y entrar con otro usuario
        </SignOutButton>
      </main>
    </div>
  );
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const shell = await loadShell();
  if (!shell) redirect("/login");
  if (typeof shell === "string") return <SinAcceso falla={shell === "sin_leer"} />;

  // El super administrador sin clínica navega por la consola, no por módulos de clínica.
  const modules = shell.isPlatformAdmin && !shell.clinicName ? [...ADMIN_MODULES] : visibleModules(shell.enabled);
  // Sin clínica (p. ej. super administrador) solo queda Configuración.
  return (
    <ProveedorBorradores usuario={shell.userId}>
    <div className="flex min-h-dvh flex-col bg-hueso">
      <header className="superficie-marino sticky top-0 z-30 bg-marino-900 text-white shadow-md print:hidden">
        <div className="mx-auto flex min-h-16 max-w-[1440px] items-center gap-2 px-4 lg:px-6 xl:gap-4">
          <Logo blanco className="h-8 sm:h-9 lg:h-7 xl:h-9" />
          <div className="flex-1 max-lg:hidden xl:ml-2">
            <TopNav modules={modules} />
          </div>
          <div className="ml-auto flex min-w-0 items-center gap-2 text-sm max-[359px]:hidden lg:max-xl:hidden" title="Clínica activa">
            <Building2 aria-hidden="true" className="size-5 shrink-0 text-amarillo-300 max-sm:hidden" />
            <span className="min-w-0 truncate font-semibold">
              <span className="sr-only">Clínica: </span>
              {shell.clinicName ?? (shell.isPlatformAdmin ? "Plataforma" : "Sin clínica")}
            </span>
          </div>
          <EnlaceAyuda />
          <SignOutButton className="hidden min-h-11 items-center gap-2 rounded-lg px-3 text-base font-semibold text-white hover:bg-white/10 lg:flex">
            <LogOut aria-hidden="true" className="size-5" />
            Salir
          </SignOutButton>
        </div>
      </header>
      <div className="mx-auto w-full max-w-[1440px] flex-1 pb-36 lg:pb-24 print:max-w-none print:pb-0">
        {shell.enPausa ? (
          <main className="mx-auto max-w-xl px-4 py-12">
            <h1 className="mb-4 text-3xl font-bold text-marino-900">Tu acceso está en pausa</h1>
            <Alert tone="aviso" title="Por ahora no puedes ver la información de la clínica">
              Los datos siguen guardados. Habla con la persona que administra PascalDent en tu clínica para volver a entrar.
            </Alert>
          </main>
        ) : (
          <>
            {shell.aviso ? (
              <div className="px-4 pt-4 lg:px-8 print:hidden">
                <Alert tone={shell.aviso.tono} title={shell.aviso.titulo}><Link href="/configuracion/suscripcion" className="enlace inline-flex min-h-11 items-center">Ver mi suscripción</Link></Alert>
              </div>
            ) : shell.soloConsulta ? (
              <div className="px-4 pt-4 lg:px-8 print:hidden">
                <Alert tone="aviso" title="La clínica está en solo consulta">Puedes ver e imprimir todo, pero no guardar cambios. Habla con el dueño o administrador de la clínica.</Alert>
              </div>
            ) : null}
            {shell.soloConsulta ? <span hidden data-solo-consulta="" /> : null}
            <FranjaBorradores />
            {children}
          </>
        )}
      </div>
      <div className="print:hidden"><BottomNav modules={modules} /></div>
      {shell.enPausa ? null : <Asistente />}
    </div>
    </ProveedorBorradores>
  );
}
