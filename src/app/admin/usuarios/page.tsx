import { UsuariosView } from "@/components/admin/usuarios-view";
import { loadUsersData } from "@/lib/admin-data.server";
import { requirePlatformAdmin } from "@/lib/auth.server";

export const metadata = { title: "Usuarios" };

export default async function UsuariosPage({ searchParams }: { searchParams: Promise<{ clinica?: string | string[] }> }) {
  const { clinica } = await searchParams;
  const { supabase, user } = await requirePlatformAdmin();
  const data = await loadUsersData(supabase);
  return <UsuariosView {...data} currentUserId={user.id} clinicaInicial={data.clinics.some((c) => c.id === clinica) ? (clinica as string) : ""} />;
}
