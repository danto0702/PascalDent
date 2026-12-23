"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf, parseCop, type ActionResult } from "@/lib/admin-schemas";
import { getSessionState } from "@/lib/auth.server";
import { errorSuscripcion, MEDIOS_SUSCRIPCION } from "@/lib/suscripciones";

const uuid = z.string().uuid("Identificador no válido.");
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Elige una fecha.");
const motivo = z.string().trim().min(5, "Escribe el motivo (mínimo 5 letras).").max(300, "Máximo 300 caracteres.");

const pagoSchema = z.object({
  clinicId: uuid,
  meses: z.coerce.number().int().min(1, "Elige los meses.").max(24, "Máximo 24 meses."),
  desde: fecha,
  valor: z.string().transform((v, ctx) => {
    const n = parseCop(v);
    if (typeof n === "number") return n;
    ctx.addIssue({ code: "custom", message: "Escribe el valor recibido, sin decimales (por ejemplo: 150000)." });
    return z.NEVER;
  }),
  medio: z.enum(Object.keys(MEDIOS_SUSCRIPCION) as [string, ...string[]], { error: "Elige el medio de pago." }),
  referencia: z.string().trim().max(80, "Máximo 80 caracteres."),
  pagadoEl: fecha,
  reactivar: z.boolean(),
  llave: z.string().min(8).max(80),
});
const ajusteSchema = z.object({ clinicId: uuid, vence: fecha, gracia: z.coerce.number().int().min(0, "De 0 a 60 días.").max(60, "De 0 a 60 días."), motivo });
const anularSchema = z.object({ clinicId: uuid, pagoId: uuid, motivo });

/** Solo el super administrador; las funciones de la base lo exigen otra vez y dejan la auditoría. */
async function rpc(fn: string, args: Record<string, unknown>, mensaje: string, clinicId?: string): Promise<ActionResult> {
  const s = await getSessionState();
  if (!s) return { ok: false, error: "Tu sesión terminó. Vuelve a ingresar." };
  if (!s.profile?.is_platform_admin) return { ok: false, error: "No tienes permiso para hacer este cambio." };
  const { error } = await s.supabase.rpc(fn, args);
  if (error) return { ok: false, error: errorSuscripcion(error) };
  revalidatePath("/admin/suscripciones");
  if (clinicId) revalidatePath(`/admin/suscripciones/${clinicId}`);
  return { ok: true, message: mensaje };
}
const invalido = (e: z.ZodError): ActionResult => ({ ok: false, error: "Revisa los campos marcados.", fieldErrors: fieldErrorsOf(e) });
const campo = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function registrarPago(form: FormData): Promise<ActionResult> {
  const p = pagoSchema.safeParse({
    clinicId: campo(form, "clinicId"), meses: campo(form, "meses"), desde: campo(form, "desde"), valor: campo(form, "valor"), medio: campo(form, "medio"),
    referencia: campo(form, "referencia"), pagadoEl: campo(form, "pagadoEl"), reactivar: form.get("reactivar") === "on", llave: campo(form, "llave"),
  });
  if (!p.success) return invalido(p.error);
  const d = p.data;
  return rpc("register_subscription_payment", {
    p_clinic: d.clinicId, p_meses: d.meses, p_desde: d.desde, p_valor: d.valor, p_medio: d.medio, p_referencia: d.referencia, p_pagado_el: d.pagadoEl, p_reactivar: d.reactivar, p_key: d.llave,
  }, "Pago registrado.", d.clinicId);
}

export async function ajustarVencimiento(form: FormData): Promise<ActionResult> {
  const p = ajusteSchema.safeParse({ clinicId: campo(form, "clinicId"), vence: campo(form, "vence"), gracia: campo(form, "gracia"), motivo: campo(form, "motivo") });
  if (!p.success) return invalido(p.error);
  return rpc("set_subscription", { p_clinic: p.data.clinicId, p_vence: p.data.vence, p_gracia: p.data.gracia, p_motivo: p.data.motivo }, "Fecha guardada.", p.data.clinicId);
}

export async function anularPago(form: FormData): Promise<ActionResult> {
  const p = anularSchema.safeParse({ clinicId: campo(form, "clinicId"), pagoId: campo(form, "pagoId"), motivo: campo(form, "motivo") });
  if (!p.success) return invalido(p.error);
  return rpc("void_subscription_payment", { p_payment: p.data.pagoId, p_motivo: p.data.motivo }, "Pago anulado. La fecha de vencimiento volvió a la anterior.", p.data.clinicId);
}

export async function guardarInstrucciones(form: FormData): Promise<ActionResult> {
  const texto = campo(form, "texto").replace(/\r\n/g, "\n").trim();
  if (texto.length > 600) return { ok: false, error: "El texto es muy largo (máximo 600 caracteres)." };
  return rpc("set_payment_instructions", { p_texto: texto }, "Instrucciones guardadas.");
}
