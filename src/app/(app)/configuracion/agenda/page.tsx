import { redirect } from "next/navigation";
import { ConfigAgenda } from "@/components/agenda/config-agenda";
import { EstadoMarca } from "@/components/shell/estado-marca";
import { cargarBloqueos, cargarCatalogos, cargarConfig, contextoAgenda, esAdminDeClinica } from "@/lib/agenda/data.server";

export const metadata = { title: "Configuración de la agenda" };

export default async function ConfigAgendaPage() {
  const ctx = await contextoAgenda();
  if (!ctx) redirect("/login");
  if (!(await esAdminDeClinica(ctx.supabase))) {
    return (
      <EstadoMarca compacto titulo="Solo para el dueño o el administrador" href="/agenda" accion="Ir a la agenda">
        Pídele a quien administra tu clínica que cambie la configuración de la agenda.
      </EstadoMarca>
    );
  }
  const ahora = new Date();
  const [config, catalogos, bloqueos, clinica, cuentas] = await Promise.all([
    cargarConfig(ctx.supabase),
    cargarCatalogos(ctx.supabase),
    cargarBloqueos(ctx.supabase, ahora, new Date(ahora.getTime() + 400 * 86400_000)),
    ctx.supabase.from("clinics").select("name").eq("id", ctx.clinicId).maybeSingle(),
    ctx.supabase.from("profiles").select("user_id, full_name, username, roles(code)").eq("clinic_id", ctx.clinicId),
  ]);
  const cuentasProfesionales = ((cuentas.data ?? []) as unknown as Array<{ user_id: string; full_name: string | null; username: string | null; roles: { code: string } | { code: string }[] | null }>)
    .filter((c) => {
      const code = Array.isArray(c.roles) ? c.roles[0]?.code : c.roles?.code;
      return code === "profesional" || code === "owner" || code === "admin";
    })
    .map((c) => ({ id: c.user_id, nombre: c.full_name?.trim() || c.username || "Usuario sin nombre" }));
  return (
    <ConfigAgenda
      config={config}
      clinicaNombre={(clinica.data?.name as string | undefined) ?? "tu clínica"}
      profesionales={catalogos.profesionales}
      sillones={catalogos.sillones}
      motivos={catalogos.motivos}
      horarios={catalogos.horarios}
      bloqueos={bloqueos}
      cuentas={cuentasProfesionales}
    />
  );
}
