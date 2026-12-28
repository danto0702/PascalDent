/**
 * Resolvedor puro de feature flags. Equivale a `_feature_enabled_core` de la base de datos
 * (supabase/migrations/20261220000002_rls_y_funciones.sql) y sirve para ocultar menús en la UI.
 * La UI nunca es la única barrera: las rutas usan requireFeature y la base valida con feature_enabled().
 *
 * Cascada: plan (techo) → clínica (o modo de interfaz) → rol → usuario.
 * Gana el nivel más específico que tenga valor explícito, pero nunca se habilita lo que el plan no
 * incluye, y todas las dependencias (depends_on) deben estar habilitadas para el mismo usuario.
 */

export const FEATURE_CODES = [
  "agenda",
  "pacientes",
  "historia_clinica",
  "odontograma",
  "evoluciones",
  "recetas",
  "consentimientos",
  "imagenes",
  "presupuestos",
  "convenios",
  "caja",
  "cobros_flexibles",
  "pago_wompi",
  "pago_qr",
  "rips",
  "reportes",
  "sucursales",
  "recordatorios",
] as const;

export type FeatureCode = (typeof FEATURE_CODES)[number];
export type UiModeCode = "simple" | "estandar" | "completo";
export type Overrides = Readonly<Record<string, boolean>>;

export interface FeatureContext {
  /** Catálogo: código → códigos de los que depende. */
  dependsOn: Readonly<Record<string, readonly string[]>>;
  /** Features incluidas en el plan de la clínica (techo). */
  planFeatures: ReadonlySet<string> | readonly string[];
  /** Features del modo de interfaz de la clínica; se usa solo cuando no hay fila explícita de clínica. */
  uiModeFeatures?: ReadonlySet<string> | readonly string[];
  clinicOverrides?: Overrides;
  roleOverrides?: Overrides;
  userOverrides?: Overrides;
}

const MAX_DEPTH = 8;

function has(set: ReadonlySet<string> | readonly string[] | undefined, code: string): boolean {
  if (!set) return false;
  return Array.isArray(set) ? set.includes(code) : (set as ReadonlySet<string>).has(code);
}

function explicit(map: Overrides | undefined, code: string): boolean | undefined {
  return map && Object.hasOwn(map, code) ? map[code] : undefined;
}

export function resolveFeature(ctx: FeatureContext, code: string, depth = 0): boolean {
  if (depth > MAX_DEPTH) return false;
  const deps = ctx.dependsOn[code];
  if (!deps) return false; // código fuera del catálogo

  // 1. Plan: techo.
  if (!has(ctx.planFeatures, code)) return false;

  // 2. Clínica: fila explícita; si no existe, el modo de interfaz.
  let value = explicit(ctx.clinicOverrides, code) ?? has(ctx.uiModeFeatures, code);

  // 3. Rol y 4. usuario: el más específico con valor explícito gana.
  value = explicit(ctx.roleOverrides, code) ?? value;
  value = explicit(ctx.userOverrides, code) ?? value;
  if (!value) return false;

  // Dependencias.
  return deps.every((d) => resolveFeature(ctx, d, depth + 1));
}

/** Resuelve todo el catálogo; útil para construir el menú. */
export function resolveAllFeatures(ctx: FeatureContext): Record<string, boolean> {
  return Object.fromEntries(Object.keys(ctx.dependsOn).map((c) => [c, resolveFeature(ctx, c)]));
}
