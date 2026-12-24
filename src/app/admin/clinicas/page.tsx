import { Plus, Search } from "lucide-react";
import Link from "next/link";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MODE_LABEL, STATUS_LABEL } from "@/lib/admin-schemas";
import { loadClinics, loadPlans, safeSearch } from "@/lib/admin-data.server";
import { requirePlatformAdmin } from "@/lib/auth.server";

export const metadata = { title: "Clínicas" };
const STATUS_TONE: Record<string, BadgeTone> = { activa: "exito", suspendida: "aviso", cancelada: "peligro" };

export default async function ClinicasPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { supabase } = await requirePlatformAdmin();
  const { q } = await searchParams;
  const [clinics, plans] = await Promise.all([loadClinics(supabase, q), loadPlans(supabase)]);
  const planName = (id: string) => plans.find((p) => p.id === id)?.name ?? "—";
  const modeName = (c: string) => MODE_LABEL[c as keyof typeof MODE_LABEL] ?? c;
  const query = safeSearch(q);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-marino-900">Clínicas</h1>
          <p className="mt-1 text-tinta-suave" data-datos="">{clinics.length} {clinics.length === 1 ? "clínica" : "clínicas"}{query ? ` con «${query}»` : ""}</p>
        </div>
        <Link href="/admin/clinicas/nueva" className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-amarillo-500 bg-amarillo-400 px-5 text-lg font-semibold text-marino-900 shadow-sm hover:bg-amarillo-300">
          <Plus aria-hidden="true" className="size-5" />
          Nueva clínica
        </Link>
      </div>

      <form role="search" className="mt-5 flex max-w-xl items-end gap-2">
        <div className="flex-1">
          <Label htmlFor="q">Buscar por nombre o identificador</Label>
          <Input id="q" name="q" type="search" defaultValue={query} placeholder="Ej.: sonrisa" autoComplete="off" />
        </div>
        <Button type="submit" variant="secundario" className="min-h-11"><Search aria-hidden="true" className="size-5" />Buscar</Button>
      </form>

      {clinics.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed border-linea-fuerte bg-superficie p-8 text-center text-tinta-suave">
          {query ? "No encontramos clínicas con esa búsqueda. Prueba con otra palabra." : "Aún no hay clínicas. Crea la primera con «Nueva clínica»."}
        </p>
      ) : (
        <>
          <div className="mt-6 hidden overflow-hidden rounded-lg border border-linea bg-superficie md:block">
            <table className="w-full text-left text-base">
              <caption className="sr-only">Clínicas de la plataforma</caption>
              <thead className="bg-superficie-2 text-sm text-tinta-suave">
                <tr><th scope="col" className="px-4 py-3 font-semibold">Clínica</th><th scope="col" className="px-4 py-3 font-semibold">Plan</th><th scope="col" className="px-4 py-3 font-semibold">Modo</th><th scope="col" className="px-4 py-3 font-semibold">Estado</th><th scope="col" className="px-4 py-3 font-semibold">Creada</th><th scope="col" className="px-4 py-3 font-semibold"><span className="sr-only">Acciones</span></th></tr>
              </thead>
              <tbody className="divide-y divide-linea">
                {clinics.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3"><p className="font-semibold text-tinta">{c.name}</p><p className="text-sm text-tinta-suave">{c.slug}</p></td>
                    <td className="px-4 py-3">{planName(c.plan_id)}</td>
                    <td className="px-4 py-3">{modeName(c.ui_mode_code)}</td>
                    <td className="px-4 py-3"><Badge tone={STATUS_TONE[c.status] ?? "neutro"}>{STATUS_LABEL[c.status as keyof typeof STATUS_LABEL] ?? c.status}</Badge></td>
                    <td className="px-4 py-3"><time dateTime={c.created_at}>{new Date(c.created_at).toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "2-digit", month: "short", year: "numeric" })}</time></td>
                    <td className="px-4 py-3"><div className="flex justify-end gap-1"><Link href={`/admin/clinicas/${c.id}/funciones`} className="enlace flex min-h-11 items-center px-2">Funciones</Link><Link href={`/admin/clinicas/${c.id}`} className="enlace flex min-h-11 items-center px-2">Editar</Link></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="mt-6 grid gap-3 md:hidden">
            {clinics.map((c) => (
              <li key={c.id} className="rounded-lg border border-linea bg-superficie p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="truncate text-lg font-bold text-tinta">{c.name}</p><p className="text-sm text-tinta-suave">{c.slug}</p></div>
                  <Badge tone={STATUS_TONE[c.status] ?? "neutro"}>{STATUS_LABEL[c.status as keyof typeof STATUS_LABEL] ?? c.status}</Badge>
                </div>
                <p className="mt-2 text-base">Plan {planName(c.plan_id)} · Modo {modeName(c.ui_mode_code)}</p>
                <div className="mt-2 flex gap-4"><Link href={`/admin/clinicas/${c.id}/funciones`} className="enlace flex min-h-11 items-center">Funciones</Link><Link href={`/admin/clinicas/${c.id}`} className="enlace flex min-h-11 items-center">Editar</Link></div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
