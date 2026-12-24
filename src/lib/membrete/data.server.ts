import "server-only";
import type { Supabase } from "@/lib/pacientes/data.server";
import { BUCKET_MARCA, type Membrete } from "./membrete";

export interface FilaMembrete { razon_social: string | null; nit: string | null; ciudad: string | null; correo: string | null; web: string | null; pie: string | null; logo_path: string | null }

/** Logotipo incrustado. Si no se puede bajar, el documento sale igual, sin él. */
export async function cargarLogo(supabase: Supabase, ruta: string | null | undefined): Promise<string | null> {
  if (!ruta) return null;
  const { data } = await supabase.storage.from(BUCKET_MARCA).download(ruta);
  return data ? `data:image/png;base64,${Buffer.from(await data.arrayBuffer()).toString("base64")}` : null;
}

export async function cargarFilaMembrete(supabase: Supabase, clinicId: string) {
  const [c, b, l] = await Promise.all([
    supabase.from("clinics").select("name").eq("id", clinicId).maybeSingle(),
    supabase.from("branches").select("address, phone").eq("clinic_id", clinicId).order("created_at").limit(1).maybeSingle(),
    supabase.from("clinic_letterhead").select("razon_social, nit, ciudad, correo, web, pie, logo_path").eq("clinic_id", clinicId).maybeSingle(),
  ]);
  return { clinica: (c.data?.name as string | undefined) ?? "Clínica", direccion: (b.data?.address as string | null) ?? null, telefono: (b.data?.phone as string | null) ?? null, fila: (l.data as FilaMembrete | null) ?? null };
}

export const armarMembrete = (d: { clinica: string; direccion: string | null; telefono: string | null }, f: Partial<FilaMembrete> | null, logo: string | null): Membrete => ({
  clinica: d.clinica, direccion: d.direccion, telefono: d.telefono, razonSocial: f?.razon_social ?? null, nit: f?.nit ?? null, ciudad: f?.ciudad ?? null,
  correo: f?.correo ?? null, web: f?.web ?? null, pie: f?.pie ?? null, logo,
});

/** Membrete vigente de la clínica, listo para imprimir. */
export async function cargarMembrete(supabase: Supabase, clinicId: string): Promise<Membrete> {
  const d = await cargarFilaMembrete(supabase, clinicId);
  return armarMembrete(d, d.fila, await cargarLogo(supabase, d.fila?.logo_path));
}
