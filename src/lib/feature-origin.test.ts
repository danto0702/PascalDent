import { describe, expect, it } from "vitest";
import { resolveFeature } from "./features";
import { dependentsTurnedOff, featureStatuses, groupByModule, missingDependencies, toContext, type CatalogFeature, type ClinicFeatureInput } from "./feature-origin";

const catalog: CatalogFeature[] = [
  { code: "pacientes", module: "pacientes", name: "Pacientes", dependsOn: [] },
  { code: "caja", module: "cobros", name: "Caja", dependsOn: ["pacientes"] },
  { code: "presupuestos", module: "tratamientos", name: "Presupuestos", dependsOn: ["pacientes"] },
  { code: "cobros_flexibles", module: "cobros", name: "Cobros flexibles", dependsOn: ["caja", "presupuestos"] },
  { code: "rips", module: "cumplimiento", name: "RIPS", dependsOn: ["presupuestos"] },
  { code: "reportes", module: "reportes", name: "Reportes", dependsOn: [] },
];

function base(over: Partial<ClinicFeatureInput> = {}): ClinicFeatureInput {
  return {
    catalog,
    planName: "Pro",
    planFeatures: ["pacientes", "caja", "presupuestos", "cobros_flexibles", "reportes"],
    modeName: "Estándar",
    modeFeatures: ["pacientes", "caja", "presupuestos", "cobros_flexibles"],
    clinicOverrides: {},
    ...over,
  };
}

describe("featureStatuses: origen del valor efectivo", () => {
  it("origen plan cuando el plan no incluye la función (bloqueada con motivo)", () => {
    const s = featureStatuses(base()).rips;
    expect(s).toMatchObject({ inPlan: false, effective: false, origin: "plan", hasOverride: false });
    expect(s.lockedReason).toContain("Pro");
    expect(s.lockedReason).toContain("RIPS");
  });

  it("el plan manda aunque la clínica la active", () => {
    const s = featureStatuses(base({ clinicOverrides: { rips: true } })).rips;
    expect(s).toMatchObject({ effective: false, origin: "plan", wanted: false });
  });

  it("origen modo cuando no hay fila de clínica", () => {
    const st = featureStatuses(base());
    expect(st.caja).toMatchObject({ effective: true, origin: "modo", modeValue: true, hasOverride: false, lockedReason: null });
    // En el plan pero fuera del modo: apagada por el modo.
    expect(st.reportes).toMatchObject({ inPlan: true, effective: false, origin: "modo", modeValue: false });
  });

  it("origen clínica cuando hay fila explícita, sea para encender o apagar", () => {
    const st = featureStatuses(base({ clinicOverrides: { reportes: true, caja: false } }));
    expect(st.reportes).toMatchObject({ effective: true, origin: "clinica", hasOverride: true, modeValue: false });
    expect(st.caja).toMatchObject({ effective: false, origin: "clinica", hasOverride: true, modeValue: true });
  });

  it("dependencia apagada: no rige, conserva su origen y nombra qué la bloquea", () => {
    const st = featureStatuses(base({ clinicOverrides: { caja: false } }));
    expect(st.cobros_flexibles).toMatchObject({ effective: false, wanted: true, origin: "modo", blockedBy: ["Caja"] });
    expect(st.pacientes.blockedBy).toEqual([]);
  });

  it("dependencia que el plan no incluye bloquea transitivamente", () => {
    const st = featureStatuses(base({ planFeatures: ["caja", "presupuestos", "cobros_flexibles"] }));
    expect(st.pacientes.origin).toBe("plan");
    expect(st.caja).toMatchObject({ effective: false, blockedBy: ["Pacientes"] });
    expect(st.cobros_flexibles.effective).toBe(false);
  });

  it("coincide con resolveFeature (la cascada SQL) para todo el catálogo", () => {
    const input = base({ clinicOverrides: { presupuestos: false, reportes: true } });
    const st = featureStatuses(input);
    for (const f of catalog) expect(st[f.code].effective).toBe(resolveFeature(toContext(input), f.code));
  });
});

describe("dependencias", () => {
  it("lista lo que se apaga junto con una función (directo e indirecto)", () => {
    const off = dependentsTurnedOff(base(), "pacientes").map((f) => f.code);
    expect(off.sort()).toEqual(["caja", "cobros_flexibles", "presupuestos"]);
  });
  it("no lista lo que ya estaba apagado", () => {
    const off = dependentsTurnedOff(base({ clinicOverrides: { caja: false } }), "pacientes").map((f) => f.code);
    expect(off).toEqual(["presupuestos"]);
  });
  it("sin dependientes devuelve vacío", () => {
    expect(dependentsTurnedOff(base(), "reportes")).toEqual([]);
  });
  it("missingDependencies nombra las que hay que activar primero", () => {
    const input = base({ clinicOverrides: { pacientes: false } });
    expect(missingDependencies(input, "cobros_flexibles").map((f) => f.code).sort()).toEqual(["caja", "pacientes", "presupuestos"]);
    expect(missingDependencies(base(), "cobros_flexibles")).toEqual([]);
  });
});

describe("groupByModule", () => {
  it("agrupa conservando el orden", () => {
    const g = groupByModule(catalog);
    expect(g.map((x) => x.module)).toEqual(["pacientes", "cobros", "tratamientos", "cumplimiento", "reportes"]);
    expect(g[1].items.map((i) => i.code)).toEqual(["caja", "cobros_flexibles"]);
  });
});
