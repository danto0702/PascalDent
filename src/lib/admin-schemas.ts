import { z } from "zod";

export const UI_MODES = ["simple", "estandar", "completo"] as const;
export const CLINIC_STATUSES = ["activa", "suspendida", "cancelada"] as const;
export const MODE_LABEL: Record<(typeof UI_MODES)[number], string> = { simple: "Simple", estandar: "Estándar", completo: "Completo" };
export const STATUS_LABEL: Record<(typeof CLINIC_STATUSES)[number], string> = { activa: "Activa", suspendida: "Suspendida", cancelada: "Cancelada" };

/** «Clínica Sonrisa Ñandú» → «clinica-sonrisa-nandu». */
export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

const uuid = z.string().uuid("Identificador no válido.");
const featureCode = z.string().regex(/^[a-z][a-z0-9_]*$/, "Código de función no válido.");

/** Cómo es el consultorio (1 a 4). Vacío = sin definir; solo orienta. */
const nivel = z.union([z.literal("").transform(() => null), z.coerce.number().int().min(1).max(4)], { error: "Elige cómo es el consultorio." }).optional().transform((v) => v ?? null);

export const createClinicSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre de la clínica (mínimo 2 letras).").max(80, "El nombre es muy largo (máximo 80 caracteres)."),
  slug: z
    .string()
    .trim()
    .min(3, "El identificador necesita al menos 3 caracteres.")
    .max(40, "El identificador es muy largo (máximo 40 caracteres).")
    .regex(/^[a-z0-9][a-z0-9-]*$/, "Usa solo letras minúsculas sin tildes, números y guiones (por ejemplo: sonrisa-norte)."),
  planId: z.string().min(1, "Elige un plan.").pipe(uuid),
  mode: z.enum(UI_MODES, { error: "Elige un modo de interfaz." }),
  nivel,
});

export const updateClinicSchema = z.object({
  id: uuid,
  planId: z.string().min(1, "Elige un plan.").pipe(uuid),
  mode: z.enum(UI_MODES, { error: "Elige un modo de interfaz." }),
  nivel,
  status: z.enum(CLINIC_STATUSES, { error: "Elige un estado." }),
});

export const userProfileSchema = z.object({ userId: uuid, roleId: uuid, atiende: z.boolean() });

export const setFeatureSchema = z.object({ clinicId: uuid, code: featureCode, enabled: z.boolean() });
export const resetFeatureSchema = z.object({ clinicId: uuid, code: featureCode });

/** Precio en COP: entero, sin decimales. Vacío = pendiente (null). Acepta «1.500.000» o «$ 1500000». */
export function parseCop(raw: string): number | null | "invalid" {
  const t = raw.trim();
  if (t === "") return null;
  const digits = t.replace(/[\s$.]/g, "").replace(/,00$/, "");
  if (!/^\d+$/.test(digits)) return "invalid";
  const n = Number(digits);
  return Number.isSafeInteger(n) && n <= 99_999_999_999 ? n : "invalid";
}

const copField = (label: string) =>
  z
    .string()
    .transform((v, ctx) => {
      const n = parseCop(v);
      if (n === "invalid") {
        ctx.addIssue({ code: "custom", message: `${label}: escribe solo números, sin decimales (por ejemplo: 150000).` });
        return z.NEVER;
      }
      return n;
    });

export const updatePlanPricesSchema = z.object({
  planId: uuid,
  basePrice: copField("Precio base"),
  extraPrice: copField("Precio por profesional adicional"),
});

export type ActionResult<T = undefined> =
  | { ok: true; message: string; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Primer mensaje de cada campo de un error de zod. */
export function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "_");
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}

export function formatCop(value: number | null | undefined): string {
  if (value == null) return "Sin definir";
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 }).format(Number(value));
}
