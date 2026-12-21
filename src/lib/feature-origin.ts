/**
 * Estado de una función para una clínica (consola del super administrador): si el plan la incluye,
 * su valor efectivo y de dónde viene (plan, modo o clínica). Usa resolveFeature, así que coincide con la
 * cascada SQL (_feature_enabled_core sin usuario): plan (techo) → clínica o modo → dependencias.
 */
import { resolveFeature, type FeatureContext } from "./features";

export type FeatureOrigin = "plan" | "modo" | "clinica";

export interface CatalogFeature {
  code: string;
  module: string;
  name: string;
  description?: string | null;
  dependsOn: readonly string[];
}

export interface ClinicFeatureInput {
  catalog: readonly CatalogFeature[];
  planFeatures: readonly string[];
  planName: string;
  modeFeatures: readonly string[];
  modeName: string;
  /** Filas de clinic_features: código → valor explícito. */
  clinicOverrides: Readonly<Record<string, boolean>>;
}

export interface FeatureStatus {
  code: string;
  inPlan: boolean;
  /** Valor que rige hoy (incluye dependencias). */
  effective: boolean;
  /** De dónde viene el valor: "plan" si el plan no la incluye, "clinica" si hay fila de clínica, si no "modo". */
  origin: FeatureOrigin;
  /** Valor antes de aplicar dependencias (lo que el modo o la clínica piden). */
  wanted: boolean;
  /** Valor que daría el modo de interfaz, sin la fila de clínica. */
  modeValue: boolean;
  hasOverride: boolean;
  /** Si no se puede cambiar, el motivo (p. ej. el plan no la incluye). */
  lockedReason: string | null;
  /** Dependencias que están apagadas y por eso esta función no rige. */
  blockedBy: string[];
}

function has(list: readonly string[], code: string) {
  return list.includes(code);
}

export function featureStatuses(input: ClinicFeatureInput): Record<string, FeatureStatus> {
  const ctx = toContext(input);
  const nameOf = (code: string) => input.catalog.find((f) => f.code === code)?.name ?? code;
  const out: Record<string, FeatureStatus> = {};
  for (const f of input.catalog) {
    const inPlan = has(input.planFeatures, f.code);
    const hasOverride = Object.hasOwn(input.clinicOverrides, f.code);
    const modeValue = has(input.modeFeatures, f.code);
    const wanted = inPlan && (hasOverride ? input.clinicOverrides[f.code] : modeValue);
    const effective = resolveFeature(ctx, f.code);
    out[f.code] = {
      code: f.code,
      inPlan,
      effective,
      origin: !inPlan ? "plan" : hasOverride ? "clinica" : "modo",
      wanted,
      modeValue,
      hasOverride,
      lockedReason: inPlan ? null : `El plan ${input.planName} no incluye «${f.name}». Cambia de plan para activarla.`,
      blockedBy: wanted && !effective ? f.dependsOn.filter((d) => !resolveFeature(ctx, d)).map(nameOf) : [],
    };
  }
  return out;
}

export function toContext(input: ClinicFeatureInput): FeatureContext {
  return {
    dependsOn: Object.fromEntries(input.catalog.map((f) => [f.code, f.dependsOn])),
    planFeatures: input.planFeatures,
    uiModeFeatures: input.modeFeatures,
    clinicOverrides: input.clinicOverrides,
  };
}

/** Funciones que hoy rigen y dejarían de regir si `code` se apaga (dependientes directos e indirectos). */
export function dependentsTurnedOff(input: ClinicFeatureInput, code: string): CatalogFeature[] {
  const before = toContext(input);
  const after = toContext({ ...input, clinicOverrides: { ...input.clinicOverrides, [code]: false } });
  return input.catalog.filter((f) => f.code !== code && resolveFeature(before, f.code) && !resolveFeature(after, f.code));
}

/** Dependencias de `code` (directas e indirectas) que están apagadas: si se enciende, no regirá hasta activarlas. */
export function missingDependencies(input: ClinicFeatureInput, code: string): CatalogFeature[] {
  const ctx = toContext(input);
  const seen = new Set<string>();
  const walk = (c: string) => {
    for (const d of ctx.dependsOn[c] ?? []) if (!seen.has(d)) { seen.add(d); walk(d); }
  };
  walk(code);
  return input.catalog.filter((f) => seen.has(f.code) && !resolveFeature(ctx, f.code));
}

export const ORIGIN_LABEL: Record<FeatureOrigin, string> = { plan: "Plan", modo: "Modo", clinica: "Clínica" };

export const MODULE_LABEL: Record<string, string> = {
  agenda: "Agenda",
  pacientes: "Pacientes",
  clinica: "Clínica",
  tratamientos: "Tratamientos",
  cobros: "Cobros",
  cumplimiento: "Cumplimiento",
  reportes: "Reportes",
  plataforma: "Plataforma",
};

export function moduleLabel(code: string): string {
  return MODULE_LABEL[code] ?? code.charAt(0).toUpperCase() + code.slice(1);
}

/** Agrupa el catálogo por módulo conservando el orden de aparición. */
export function groupByModule<T extends { module: string }>(items: readonly T[]): { module: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const it of items) groups.set(it.module, [...(groups.get(it.module) ?? []), it]);
  return [...groups].map(([module, list]) => ({ module, items: list }));
}
