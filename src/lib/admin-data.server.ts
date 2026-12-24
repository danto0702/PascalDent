import "server-only";
import type { CatalogFeature, ClinicFeatureInput } from "./feature-origin";
import type { createClient } from "./supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

export interface PlanRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  base_price_cop: number | null;
  included_professionals: number;
  extra_professional_price_cop: number | null;
  /** Los planes retirados se conservan por las clínicas y pagos que los nombran. */
  en_venta: boolean;
}
export interface ClinicRow {
  id: string;
  name: string;
  slug: string;
  plan_id: string;
  ui_mode_code: string;
  status: string;
  created_at: string;
}
export interface ModeRow { code: string; name: string; description: string | null }

/** Deja solo caracteres seguros para un filtro ilike de PostgREST. */
export function safeSearch(q: string | undefined): string {
  return (q ?? "").replace(/[^\p{L}\p{N}\s-]/gu, "").trim().slice(0, 60);
}

export async function loadPlans(db: Db): Promise<(PlanRow & { features: string[] })[]> {
  const [{ data: plans }, { data: pf }] = await Promise.all([
    db.from("plans").select("id, code, name, description, base_price_cop, included_professionals, extra_professional_price_cop, en_venta").order("base_price_cop", { ascending: true, nullsFirst: true }).order("name"),
    db.from("plan_features").select("plan_id, feature_code"),
  ]);
  const order = ["basico", "pro", "premium"];
  return ((plans ?? []) as PlanRow[])
    .map((p) => ({
      ...p,
      base_price_cop: p.base_price_cop == null ? null : Number(p.base_price_cop),
      extra_professional_price_cop: p.extra_professional_price_cop == null ? null : Number(p.extra_professional_price_cop),
      features: (pf ?? []).filter((r) => r.plan_id === p.id).map((r) => r.feature_code as string),
    }))
    .sort((a, b) => (order.indexOf(a.code) + 1 || 99) - (order.indexOf(b.code) + 1 || 99));
}

export async function loadModes(db: Db): Promise<ModeRow[]> {
  const { data } = await db.from("ui_modes").select("code, name, description");
  const order = ["simple", "estandar", "completo"];
  return ((data ?? []) as ModeRow[]).sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code));
}

export async function loadClinics(db: Db, q?: string): Promise<ClinicRow[]> {
  let query = db.from("clinics").select("id, name, slug, plan_id, ui_mode_code, status, created_at").order("created_at", { ascending: false }).limit(200);
  const s = safeSearch(q);
  if (s) query = query.or(`name.ilike.%${s}%,slug.ilike.%${s}%`);
  const { data } = await query;
  return (data ?? []) as ClinicRow[];
}

export async function loadCatalog(db: Db): Promise<CatalogFeature[]> {
  const { data } = await db.from("features").select("code, module, name, description, depends_on").order("module").order("code");
  return (data ?? []).map((f) => ({ code: f.code, module: f.module, name: f.name, description: f.description, dependsOn: (f.depends_on ?? []) as string[] }));
}

/** Todo lo necesario para calcular el estado de las funciones de una clínica. */
export async function loadClinicFeatureInput(db: Db, clinicId: string): Promise<{ clinic: ClinicRow; plan: PlanRow; input: ClinicFeatureInput } | null> {
  const { data: clinic } = await db.from("clinics").select("id, name, slug, plan_id, ui_mode_code, status, created_at").eq("id", clinicId).maybeSingle();
  if (!clinic) return null;
  const [catalog, { data: plan }, { data: pf }, { data: mode }, { data: mf }, { data: cf }] = await Promise.all([
    loadCatalog(db),
    db.from("plans").select("id, code, name, description, base_price_cop, included_professionals, extra_professional_price_cop, en_venta").eq("id", clinic.plan_id).maybeSingle(),
    db.from("plan_features").select("feature_code").eq("plan_id", clinic.plan_id),
    db.from("ui_modes").select("code, name").eq("code", clinic.ui_mode_code).maybeSingle(),
    db.from("ui_mode_features").select("feature_code").eq("mode_code", clinic.ui_mode_code),
    db.from("clinic_features").select("feature_code, enabled").eq("clinic_id", clinicId),
  ]);
  if (!plan) return null;
  return {
    clinic: clinic as ClinicRow,
    plan: plan as PlanRow,
    input: {
      catalog,
      planName: plan.name,
      planFeatures: (pf ?? []).map((r) => r.feature_code as string),
      modeName: mode?.name ?? clinic.ui_mode_code,
      modeFeatures: (mf ?? []).map((r) => r.feature_code as string),
      clinicOverrides: Object.fromEntries((cf ?? []).map((r) => [r.feature_code as string, r.enabled as boolean])),
    },
  };
}

export interface UserRow {
  user_id: string;
  full_name: string | null;
  username: string | null;
  is_platform_admin: boolean;
  clinic_id: string | null;
  role_id: string | null;
  /** Tiene un profesional activo en la agenda. */
  atiende: boolean;
}
export interface RoleRow { id: string; clinic_id: string | null; code: string; name: string }

/** Perfiles, clínicas y roles para /admin/usuarios (el super administrador ve todo por RLS). */
export async function loadUsersData(db: Db): Promise<{ users: UserRow[]; clinics: { id: string; name: string; nivel: number | null }[]; roles: RoleRow[] }> {
  const [{ data: users }, { data: clinics }, { data: roles }, { data: atienden }] = await Promise.all([
    db.from("profiles").select("user_id, full_name, username, is_platform_admin, clinic_id, role_id").order("created_at", { ascending: false }).limit(500),
    db.from("clinics").select("id, name, nivel").order("name"),
    db.from("roles").select("id, clinic_id, code, name").order("name"),
    db.rpc("usuarios_que_atienden"),
  ]);
  const atiende = new Set((atienden ?? []) as string[]);
  return { users: ((users ?? []) as Omit<UserRow, "atiende">[]).map((u) => ({ ...u, atiende: atiende.has(u.user_id) })), clinics: (clinics ?? []) as { id: string; name: string; nivel: number | null }[], roles: (roles ?? []) as RoleRow[] };
}
