import { UsuariosView } from "@/components/admin/usuarios-view";
import { loadUsersData } from "@/lib/admin-data.server";
import { requirePlatformAdmin } from "@/lib/auth.server";

export const metadata = { title: "Usuarios" };

export default async function UsuariosPage() {
  const { supabase, user } = await requirePlatformAdmin();
  const data = await loadUsersData(supabase);
  return <UsuariosView {...data} currentUserId={user.id} />;
}
