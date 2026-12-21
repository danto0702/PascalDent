import "server-only";
import { calcularAcceso, type AccesoHistoria } from "./acceso";
import type { VersionAnamnesis } from "./anamnesis";
import type { CondicionOdonto, EntradaOdonto } from "./odontograma";
import type { DatosHistoria, NotaAclaratoria } from "./tipos";
import { getSessionState } from "@/lib/auth.server";
import type { Supabase } from "@/lib/pacientes/data.server";

export interface ContextoHistoria {
  supabase: Supabase;
  userId: string;
  clinicId: string;
  acceso: AccesoHistoria;
}

/** Sesión + clínica + permisos de historia (rol y features). La base de datos vuelve a exigirlos en cada consulta. */
export async function contextoHistoria(): Promise<ContextoHistoria | null> {
  const s = await getSessionState();
  const clinicId = s?.profile?.clinic_id;
  if (!s || !clinicId) return null;
  const [h, o] = await Promise.all(
    ["historia_clinica", "odontograma"].map(async (code) => {
      const { data } = await s.supabase.rpc("feature_enabled", { clinic: clinicId, user: s.user.id, code });
      return data === true;
    }),
  );
  return { supabase: s.supabase, userId: s.user.id, clinicId, acceso: calcularAcceso(s.profile?.roleCode, { historia_clinica: h, odontograma: o }) };
}

/** Todo lo de la historia de un paciente (las políticas RLS filtran por clínica, rol y feature). */
export async function cargarHistoria(ctx: ContextoHistoria, patientId: string): Promise<DatosHistoria> {
  const { supabase } = ctx;
  const { data: rec } = await supabase.from("clinical_records").select("id").eq("patient_id", patientId).maybeSingle();
  const recordId = (rec?.id as string | undefined) ?? null;
  const vacio: DatosHistoria = { recordId, versiones: [], entradas: [], notas: [], condiciones: [], cupsConDatos: false, puedeEscribir: ctx.acceso.puedeEscribir, odontograma: ctx.acceso.odontograma };
  if (!recordId) return vacio;

  const [v, e, n, c, cups] = await Promise.all([
    supabase.from("anamnesis_versions").select("*").eq("record_id", recordId).order("version", { ascending: false }),
    ctx.acceso.odontograma ? supabase.from("odontogram_entries").select("*").eq("record_id", recordId).order("seq", { ascending: false }).limit(5000) : Promise.resolve({ data: [] }),
    supabase.from("clinical_addenda").select("*").eq("record_id", recordId).order("created_at", { ascending: true }),
    ctx.acceso.odontograma ? supabase.from("odontogram_conditions").select("*").order("orden") : Promise.resolve({ data: [] }),
    ctx.acceso.odontograma ? supabase.from("cups_catalog").select("codigo", { count: "exact", head: true }).limit(1) : Promise.resolve({ count: 0 }),
  ]);
  const versiones = (v.data ?? []) as VersionAnamnesis[];
  const entradas = ((e.data ?? []) as EntradaOdonto[]).map((x) => ({ ...x, seq: Number(x.seq) }));
  const notas = (n.data ?? []) as NotaAclaratoria[];

  // Nombres de los autores (los perfiles de la misma clínica son visibles).
  const ids = [...new Set([...versiones, ...entradas, ...notas].map((x) => x.created_by).filter((x): x is string => !!x))];
  const nombres = new Map<string, string>();
  if (ids.length) {
    const { data: perfiles } = await supabase.from("profiles").select("user_id, full_name").in("user_id", ids);
    for (const p of perfiles ?? []) nombres.set(p.user_id as string, (p.full_name as string | null) ?? "Usuario");
  }
  const autor = (id: string | null) => (id ? (nombres.get(id) ?? "Usuario") : null);
  return {
    ...vacio,
    versiones: versiones.map((x) => ({ ...x, autor: autor(x.created_by) })),
    entradas: entradas.map((x) => ({ ...x, autor: autor(x.created_by) })),
    notas: notas.map((x) => ({ ...x, autor: autor(x.created_by) })),
    condiciones: (c.data ?? []) as CondicionOdonto[],
    cupsConDatos: ((cups as { count?: number | null }).count ?? 0) > 0,
  };
}
