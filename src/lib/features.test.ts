import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FEATURE_CODES, resolveAllFeatures, resolveFeature, type FeatureContext } from "./features";
import { checkFeature } from "./features.server";

// Catálogo y planes tal como los siembran supabase/migrations/20261220000003_seed_catalogo.sql y 20261224000011_imagenes_historia.sql.
const dependsOn: Record<string, string[]> = {
  agenda: [],
  pacientes: [],
  historia_clinica: ["pacientes"],
  odontograma: ["historia_clinica"],
  evoluciones: ["historia_clinica"],
  recetas: ["evoluciones"],
  consentimientos: ["pacientes"],
  imagenes: ["historia_clinica"],
  presupuestos: ["pacientes"],
  convenios: ["presupuestos"],
  caja: ["pacientes"],
  cobros_flexibles: ["caja", "presupuestos"],
  pago_wompi: ["caja"],
  pago_qr: ["caja"],
  rips: ["presupuestos", "historia_clinica"],
  reportes: [],
  sucursales: [],
  recordatorios: ["agenda"],
};
const basico = ["agenda", "pacientes", "historia_clinica", "odontograma", "evoluciones", "recetas", "consentimientos", "imagenes", "presupuestos", "caja", "recordatorios"];
const pro = FEATURE_CODES.filter((c) => c !== "rips" && c !== "sucursales");
const simple = basico;

const ctx = (over: Partial<FeatureContext> = {}): FeatureContext => ({
  dependsOn,
  planFeatures: pro,
  uiModeFeatures: FEATURE_CODES,
  ...over,
});

describe("catálogo", () => {
  it("coincide con el seed SQL", () => {
    const sql = ["20261220000003_seed_catalogo", "20261224000011_imagenes_historia"].map((f) => readFileSync(`supabase/migrations/${f}.sql`, "utf8")).join("\n");
    const rows = [...sql.matchAll(/^\s+\('([a-z_]+)',\s+'[a-z]+',.*'\{([a-z_,]*)\}'\),?;?\s*$/gm)];
    const seeded = Object.fromEntries(rows.map((m) => [m[1], m[2] ? m[2].split(",") : []]));
    expect(seeded).toEqual(dependsOn);
    expect([...FEATURE_CODES].sort()).toEqual(Object.keys(seeded).sort());
  });
});

describe("el plan limita", () => {
  it("no habilita lo que el plan no incluye, aunque clínica, rol y usuario lo pidan", () => {
    const c = ctx({
      planFeatures: pro,
      clinicOverrides: { rips: true },
      roleOverrides: { rips: true },
      userOverrides: { rips: true },
    });
    expect(resolveFeature(c, "rips")).toBe(false);
    expect(resolveFeature(c, "sucursales")).toBe(false);
    expect(resolveFeature(c, "agenda")).toBe(true);
  });

  it("el plan básico incluye presupuestos, pero no convenios ni cobros flexibles", () => {
    const c = ctx({ planFeatures: basico, clinicOverrides: { convenios: true, cobros_flexibles: true } });
    expect(resolveFeature(c, "presupuestos")).toBe(true);
    expect(resolveFeature(c, "convenios")).toBe(false);
    expect(resolveFeature(c, "cobros_flexibles")).toBe(false);
  });

  it("un código fuera del catálogo está apagado", () => {
    expect(resolveFeature(ctx(), "inexistente")).toBe(false);
  });
});

describe("cascada clínica → rol → usuario", () => {
  it("la clínica apaga un módulo", () => {
    expect(resolveFeature(ctx({ clinicOverrides: { reportes: false } }), "reportes")).toBe(false);
  });

  it("el rol sobrescribe a la clínica", () => {
    const c = ctx({ clinicOverrides: { reportes: false }, roleOverrides: { reportes: true } });
    expect(resolveFeature(c, "reportes")).toBe(true);
    expect(resolveFeature(ctx({ roleOverrides: { agenda: false } }), "agenda")).toBe(false);
  });

  it("el usuario sobrescribe al rol (en ambos sentidos)", () => {
    const base = { roleOverrides: { historia_clinica: false, agenda: true } };
    expect(resolveFeature(ctx({ ...base }), "historia_clinica")).toBe(false);
    expect(resolveFeature(ctx({ ...base, userOverrides: { historia_clinica: true } }), "historia_clinica")).toBe(true);
    expect(resolveFeature(ctx({ ...base, userOverrides: { agenda: false } }), "agenda")).toBe(false);
  });

  it("sin filas explícitas hereda del nivel superior", () => {
    const c = ctx({ clinicOverrides: { caja: true }, roleOverrides: {}, userOverrides: {} });
    expect(resolveFeature(c, "caja")).toBe(true);
  });
});

describe("dependencias (depends_on)", () => {
  it("si falta la dependencia, la función cae", () => {
    const c = ctx({ userOverrides: { agenda: false } });
    expect(resolveFeature(c, "recordatorios")).toBe(false);
  });

  it("es transitiva: recetas → evoluciones → historia_clinica → pacientes", () => {
    expect(resolveFeature(ctx(), "recetas")).toBe(true);
    expect(resolveFeature(ctx({ clinicOverrides: { pacientes: false } }), "recetas")).toBe(false);
    expect(resolveFeature(ctx({ roleOverrides: { historia_clinica: false } }), "recetas")).toBe(false);
  });

  it("las dependencias también deben estar dentro del plan", () => {
    // Plan sin 'caja': aunque pago_qr esté en el plan, no puede funcionar.
    const c = ctx({ planFeatures: ["pacientes", "pago_qr"] });
    expect(resolveFeature(c, "pago_qr")).toBe(false);
  });

  it("tolera ciclos sin colgarse", () => {
    const c: FeatureContext = { dependsOn: { a: ["b"], b: ["a"] }, planFeatures: ["a", "b"], uiModeFeatures: ["a", "b"] };
    expect(resolveFeature(c, "a")).toBe(false);
  });
});

describe("modos de interfaz", () => {
  it("el modo simple oculta lo que no incluye", () => {
    const c = ctx({ uiModeFeatures: simple });
    expect(resolveFeature(c, "agenda")).toBe(true);
    expect(resolveFeature(c, "convenios")).toBe(false);
    expect(resolveFeature(c, "cobros_flexibles")).toBe(false);
  });

  it("una fila explícita de clínica gana al modo", () => {
    const c = ctx({ uiModeFeatures: simple, clinicOverrides: { convenios: true } });
    expect(resolveFeature(c, "convenios")).toBe(true);
  });

  it("el modo nunca supera al plan", () => {
    const c = ctx({ planFeatures: basico, uiModeFeatures: FEATURE_CODES });
    expect(resolveFeature(c, "convenios")).toBe(false);
  });

  it("usuario y rol pueden sobrescribir el modo", () => {
    const c = ctx({ uiModeFeatures: simple, userOverrides: { reportes: true } });
    expect(resolveFeature(c, "reportes")).toBe(true);
  });

  it("resolveAllFeatures devuelve todo el catálogo", () => {
    const all = resolveAllFeatures(ctx({ planFeatures: basico, uiModeFeatures: simple }));
    expect(Object.keys(all).sort()).toEqual([...FEATURE_CODES].sort());
    expect(all.agenda).toBe(true);
    expect(all.rips).toBe(false);
  });
});

describe("checkFeature (bloqueo de rutas)", () => {
  const deps = (enabled: boolean, user: { id: string } | null = { id: "u1" }, clinic: string | null = "c1") => ({
    getUser: async () => user,
    getClinicId: async () => clinic,
    isEnabled: async () => enabled,
  });
  it("permite, niega y detecta sesión ausente", async () => {
    expect(await checkFeature("agenda", deps(true))).toBe("ok");
    expect(await checkFeature("agenda", deps(false))).toBe("denied");
    expect(await checkFeature("agenda", deps(true, null))).toBe("anonymous");
    expect(await checkFeature("agenda", deps(true, { id: "u1" }, null))).toBe("denied");
  });
});
