"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClinicSchema, fieldErrorsOf, resetFeatureSchema, setFeatureSchema, updateClinicSchema, updatePlanPricesSchema, userProfileSchema, type ActionResult } from "@/lib/admin-schemas";
import { getSessionState } from "@/lib/auth.server";
import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;
type Ctx = { db: Db; userId: string };

/** Solo el super administrador. La base lo exige otra vez (política is_platform_admin). */
async function adminContext(): Promise<Ctx | { error: string }> {
  const s = await getSessionState();
  if (!s) return { error: "Tu sesión terminó. Vuelve a ingresar." };
  if (!s.profile?.is_platform_admin) return { error: "No tienes permiso para hacer este cambio." };
  return { db: s.supabase, userId: s.user.id };
}

function failed(message: string, code?: string): ActionResult {
  if (code === "42501") return { ok: false, error: "La base de datos rechazó el cambio por permisos. Vuelve a ingresar e inténtalo de nuevo." };
  return { ok: false, error: message };
}

/** Registra el cambio en pascaldent.audit_log. Si falla, avisa claramente (el cambio ya quedó aplicado). */
async function audit(ctx: Ctx, row: { clinic_id: string | null; action: string; table_name: string; record_id: string; old_data?: unknown; new_data?: unknown }): Promise<string | null> {
  const { error } = await ctx.db.from("audit_log").insert({ user_id: ctx.userId, old_data: null, new_data: null, ...row });
  return error ? " El cambio se guardó, pero no pudimos registrarlo en la auditoría; avisa a soporte." : null;
}

export async function createClinic(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await adminContext();
  if ("error" in ctx) return { ok: false, error: ctx.error };
  const parsed = createClinicSchema.safeParse({ name: form.get("name") ?? "", slug: form.get("slug") ?? "", planId: form.get("planId") ?? "", mode: form.get("mode") ?? "", nivel: form.get("nivel") ?? "" });
  if (!parsed.success) return { ok: false, error: "Revisa los campos marcados.", fieldErrors: fieldErrorsOf(parsed.error) };
  const { name, slug, planId, mode, nivel } = parsed.data;
  const { data, error } = await ctx.db.from("clinics").insert({ name, slug, plan_id: planId, ui_mode_code: mode, nivel }).select("id").single();
  if (error || !data) {
    if (error?.code === "23505") return { ok: false, error: "Revisa los campos marcados.", fieldErrors: { slug: "Ese identificador ya lo usa otra clínica. Prueba con otro." } };
    if (error?.code === "23503") return { ok: false, error: "Revisa los campos marcados.", fieldErrors: { planId: "El plan elegido ya no existe. Actualiza la página." } };
    return failed("No pudimos crear la clínica. Inténtalo de nuevo.", error?.code);
  }
  await audit(ctx, { clinic_id: data.id, action: "clinica.crear", table_name: "clinics", record_id: data.id, new_data: { name, slug, plan_id: planId, ui_mode_code: mode, nivel } });
  revalidatePath("/admin/clinicas");
  redirect(`/admin/usuarios?clinica=${data.id}`);
}

export async function updateClinic(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await adminContext();
  if ("error" in ctx) return { ok: false, error: ctx.error };
  const parsed = updateClinicSchema.safeParse({ id: form.get("id") ?? "", planId: form.get("planId") ?? "", mode: form.get("mode") ?? "", nivel: form.get("nivel") ?? "", status: form.get("status") ?? "" });
  if (!parsed.success) return { ok: false, error: "Revisa los campos marcados.", fieldErrors: fieldErrorsOf(parsed.error) };
  const { id, planId, mode, status, nivel } = parsed.data;
  const { data: old } = await ctx.db.from("clinics").select("plan_id, ui_mode_code, status, nivel").eq("id", id).maybeSingle();
  if (!old) return { ok: false, error: "No encontramos la clínica. Puede que ya no exista." };
  const { data, error } = await ctx.db.from("clinics").update({ plan_id: planId, ui_mode_code: mode, status, nivel }).eq("id", id).select("id");
  if (error) return failed("No pudimos guardar los cambios. Inténtalo de nuevo.", error.code);
  if (!data?.length) return failed("La base de datos no aplicó el cambio (permiso). Vuelve a ingresar e inténtalo.");
  const warn = await audit(ctx, { clinic_id: id, action: "clinica.editar", table_name: "clinics", record_id: id, old_data: old, new_data: { plan_id: planId, ui_mode_code: mode, status, nivel } });
  revalidatePath("/admin/clinicas");
  revalidatePath(`/admin/clinicas/${id}`);
  return { ok: true, message: `Cambios guardados.${warn ?? ""}` };
}

/** Rol y «también atiende pacientes» de un usuario. La función de la base lo hace todo de una vez y lo deja en la auditoría. */
export async function setUserProfile(input: { userId: string; roleId: string; atiende: boolean }): Promise<ActionResult<{ citasFuturas: number }>> {
  const ctx = await adminContext();
  if ("error" in ctx) return { ok: false, error: ctx.error };
  const parsed = userProfileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Elige un rol." };
  const { data, error } = await ctx.db.rpc("set_user_profile", { p_user: parsed.data.userId, p_role: parsed.data.roleId, p_atiende: parsed.data.atiende });
  if (error) {
    if (error.hint === "ultimo_dueno") return { ok: false, error: "Es el único dueño de la clínica. Primero ponle el rol de Dueño a otra persona." };
    if (error.hint === "no_existe" || error.hint === "rol_no_existe") return { ok: false, error: "Ese usuario o ese rol ya no existe. Actualiza la página." };
    return error.code === "42501" ? { ok: false, error: "La base de datos rechazó el cambio por permisos. Vuelve a ingresar e inténtalo de nuevo." } : { ok: false, error: "No pudimos guardar el rol. Inténtalo de nuevo." };
  }
  revalidatePath("/admin/usuarios");
  return { ok: true, message: "Rol guardado.", data: { citasFuturas: Number((data as { citas_futuras?: number } | null)?.citas_futuras ?? 0) } };
}

export async function setClinicFeature(input: { clinicId: string; code: string; enabled: boolean }): Promise<ActionResult> {
  const ctx = await adminContext();
  if ("error" in ctx) return { ok: false, error: ctx.error };
  const parsed = setFeatureSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Datos no válidos. Actualiza la página e inténtalo de nuevo." };
  const { clinicId, code, enabled } = parsed.data;
  // El plan es el techo: no se guarda una activación que el plan no permite.
  const { data: clinic } = await ctx.db.from("clinics").select("plan_id").eq("id", clinicId).maybeSingle();
  if (!clinic) return { ok: false, error: "No encontramos la clínica." };
  const { data: inPlan } = await ctx.db.from("plan_features").select("feature_code").eq("plan_id", clinic.plan_id).eq("feature_code", code).maybeSingle();
  if (!inPlan) return { ok: false, error: "El plan de esta clínica no incluye esa función. Cambia el plan para activarla." };
  const { data: old } = await ctx.db.from("clinic_features").select("enabled").eq("clinic_id", clinicId).eq("feature_code", code).maybeSingle();
  const { error } = await ctx.db.from("clinic_features").upsert({ clinic_id: clinicId, feature_code: code, enabled }, { onConflict: "clinic_id,feature_code" });
  if (error) return failed("No pudimos guardar el cambio. Inténtalo de nuevo.", error.code);
  const warn = await audit(ctx, { clinic_id: clinicId, action: "funcion.cambiar", table_name: "clinic_features", record_id: code, old_data: old ?? null, new_data: { enabled } });
  revalidatePath(`/admin/clinicas/${clinicId}/funciones`);
  return { ok: true, message: `Función ${enabled ? "activada" : "apagada"}.${warn ?? ""}` };
}

export async function resetClinicFeature(input: { clinicId: string; code: string }): Promise<ActionResult> {
  const ctx = await adminContext();
  if ("error" in ctx) return { ok: false, error: ctx.error };
  const parsed = resetFeatureSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Datos no válidos. Actualiza la página e inténtalo de nuevo." };
  const { clinicId, code } = parsed.data;
  const { data: old } = await ctx.db.from("clinic_features").select("enabled").eq("clinic_id", clinicId).eq("feature_code", code).maybeSingle();
  const { error } = await ctx.db.from("clinic_features").delete().eq("clinic_id", clinicId).eq("feature_code", code);
  if (error) return failed("No pudimos volver al valor del modo. Inténtalo de nuevo.", error.code);
  const warn = await audit(ctx, { clinic_id: clinicId, action: "funcion.restablecer", table_name: "clinic_features", record_id: code, old_data: old ?? null, new_data: null });
  revalidatePath(`/admin/clinicas/${clinicId}/funciones`);
  return { ok: true, message: `Volvió al valor del modo.${warn ?? ""}` };
}

export async function updatePlanPrices(_prev: ActionResult | null, form: FormData): Promise<ActionResult> {
  const ctx = await adminContext();
  if ("error" in ctx) return { ok: false, error: ctx.error };
  const parsed = updatePlanPricesSchema.safeParse({ planId: form.get("planId") ?? "", basePrice: String(form.get("basePrice") ?? ""), extraPrice: String(form.get("extraPrice") ?? "") });
  if (!parsed.success) return { ok: false, error: "Revisa los precios.", fieldErrors: fieldErrorsOf(parsed.error) };
  const { planId, basePrice, extraPrice } = parsed.data;
  const { data: old } = await ctx.db.from("plans").select("code, base_price_cop, extra_professional_price_cop").eq("id", planId).maybeSingle();
  if (!old) return { ok: false, error: "No encontramos el plan." };
  const { data, error } = await ctx.db.from("plans").update({ base_price_cop: basePrice, extra_professional_price_cop: extraPrice }).eq("id", planId).select("id");
  if (error) return failed("No pudimos guardar los precios. Inténtalo de nuevo.", error.code);
  if (!data?.length) return failed("La base de datos no aplicó el cambio (permiso). Vuelve a ingresar e inténtalo.");
  const warn = await audit(ctx, { clinic_id: null, action: "plan.precios", table_name: "plans", record_id: planId, old_data: old, new_data: { base_price_cop: basePrice, extra_professional_price_cop: extraPrice } });
  revalidatePath("/admin/planes");
  return { ok: true, message: `Precios guardados.${warn ?? ""}` };
}
