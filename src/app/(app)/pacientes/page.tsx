import { redirect } from "next/navigation";
import { PaginaLista } from "@/components/pacientes/pagina-lista";
import { buscarPacientes, contextoPacientes } from "@/lib/pacientes/data.server";
import { filtroEstadoDe } from "@/lib/pacientes/tipos";

export const metadata = { title: "Pacientes" };

export default async function PacientesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.slice(0, 100) ?? "";
  const estado = filtroEstadoDe(sp.estado);
  const ctx = await contextoPacientes();
  if (!ctx) redirect("/login");
  const { items, siguiente, error } = await buscarPacientes(ctx.supabase, { q, estado });
  return <PaginaLista q={q} estado={estado} items={items} siguiente={siguiente} error={error} />;
}
