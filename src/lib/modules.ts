import type { FeatureCode } from "./features";

export type ModuleIcon = "inicio" | "agenda" | "pacientes" | "caja" | "presupuestos" | "reportes" | "configuracion" | "clinicas" | "usuarios" | "planes" | "suscripciones" | "cups" | "rips";

export interface AppModule {
  href: string;
  label: string;
  icon: ModuleIcon;
  /** Feature que habilita el módulo; sin valor, el módulo siempre se muestra. */
  feature?: FeatureCode;
}

export const APP_MODULES: readonly AppModule[] = [
  { href: "/inicio", label: "Inicio", icon: "inicio" },
  { href: "/agenda", label: "Agenda", icon: "agenda", feature: "agenda" },
  { href: "/pacientes", label: "Pacientes", icon: "pacientes", feature: "pacientes" },
  { href: "/caja", label: "Caja", icon: "caja", feature: "caja" },
  { href: "/presupuestos", label: "Presupuestos", icon: "presupuestos", feature: "presupuestos" },
  { href: "/reportes", label: "Reportes", icon: "reportes", feature: "reportes" },
  // Solo dueño o administrador (el armazón lo comprueba además de la feature).
  { href: "/rips", label: "RIPS", icon: "rips", feature: "rips" },
  { href: "/configuracion", label: "Configuración", icon: "configuracion" },
];

/** Consola del super administrador (menú superior e inferior). */
export const ADMIN_MODULES: readonly AppModule[] = [
  { href: "/admin/clinicas", label: "Clínicas", icon: "clinicas" },
  { href: "/admin/suscripciones", label: "Cobros", icon: "suscripciones" },
  { href: "/admin/usuarios", label: "Usuarios", icon: "usuarios" },
  { href: "/admin/planes", label: "Planes", icon: "planes" },
  { href: "/admin/cups", label: "Catálogo CUPS", icon: "cups" },
];

/** Dónde empieza cada persona: el super administrador sin clínica en la consola, el resto en su inicio. */
export function homePathFor(profile: { clinic_id: string | null; is_platform_admin: boolean } | null): string {
  return profile?.is_platform_admin && !profile.clinic_id ? "/admin" : "/inicio";
}

/** Deja solo los módulos cuya feature está habilitada para el usuario (la UI nunca es la única barrera). */
export function visibleModules(enabled: Readonly<Record<string, boolean>>, modules: readonly AppModule[] = APP_MODULES): AppModule[] {
  return modules.filter((m) => !m.feature || enabled[m.feature] === true);
}
