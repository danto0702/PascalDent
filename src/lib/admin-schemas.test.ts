import { describe, expect, it } from "vitest";
import { createClinicSchema, fieldErrorsOf, formatCop, parseCop, setFeatureSchema, slugify, updateClinicSchema, updatePlanPricesSchema } from "./admin-schemas";

const id = "6f1c1b0e-8a53-4d6e-9b43-0a1f2c3d4e5f";

describe("slugify", () => {
  it("quita tildes, espacios y símbolos", () => {
    expect(slugify("Clínica Sonrisa Ñandú  #1")).toBe("clinica-sonrisa-nandu-1");
    expect(slugify("  --Hola--  ")).toBe("hola");
  });
  it("recorta a 40 sin dejar guion final", () => {
    const s = slugify("a".repeat(39) + " b");
    expect(s.length).toBeLessThanOrEqual(40);
    expect(s.endsWith("-")).toBe(false);
  });
});

describe("createClinicSchema", () => {
  it("acepta datos válidos", () => {
    const r = createClinicSchema.safeParse({ name: " Clínica Norte ", slug: "clinica-norte", planId: id, mode: "simple" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.name).toBe("Clínica Norte");
  });
  it("el nivel es opcional y va de 1 a 4", () => {
    const con = (nivel: unknown) => createClinicSchema.safeParse({ name: "Norte", slug: "norte", planId: id, mode: "simple", nivel });
    expect(con("").data?.nivel).toBeNull();
    expect(con("2").data?.nivel).toBe(2);
    for (const malo of ["0", "5", "1.5", "x"]) expect(con(malo).success, malo).toBe(false);
  });
  it("devuelve mensajes claros por campo", () => {
    const r = createClinicSchema.safeParse({ name: "", slug: "Mala Slug", planId: "", mode: "x" });
    expect(r.success).toBe(false);
    if (!r.success) {
      const e = fieldErrorsOf(r.error);
      expect(e.name).toMatch(/nombre/i);
      expect(e.slug).toMatch(/minúsculas/);
      expect(e.planId).toMatch(/plan/i);
      expect(e.mode).toMatch(/modo/i);
    }
  });
});

describe("updateClinicSchema / setFeatureSchema", () => {
  it("valida estado, modo y uuid", () => {
    expect(updateClinicSchema.safeParse({ id, planId: id, mode: "completo", status: "suspendida" }).success).toBe(true);
    expect(updateClinicSchema.safeParse({ id, planId: id, mode: "completo", status: "borrada" }).success).toBe(false);
    expect(updateClinicSchema.safeParse({ id: "x", planId: id, mode: "completo", status: "activa" }).success).toBe(false);
  });
  it("rechaza códigos de función inválidos", () => {
    expect(setFeatureSchema.safeParse({ clinicId: id, code: "agenda", enabled: true }).success).toBe(true);
    expect(setFeatureSchema.safeParse({ clinicId: id, code: "Agenda; drop", enabled: true }).success).toBe(false);
    expect(setFeatureSchema.safeParse({ clinicId: id, code: "agenda", enabled: "si" }).success).toBe(false);
  });
});

describe("precios en COP", () => {
  it("parseCop", () => {
    expect(parseCop("")).toBeNull();
    expect(parseCop("150000")).toBe(150000);
    expect(parseCop("$ 1.500.000")).toBe(1500000);
    expect(parseCop("12,5")).toBe("invalid");
    expect(parseCop("-5")).toBe("invalid");
    expect(parseCop("abc")).toBe("invalid");
    expect(parseCop("999999999999999")).toBe("invalid");
  });
  it("updatePlanPricesSchema transforma y valida", () => {
    const ok = updatePlanPricesSchema.safeParse({ planId: id, basePrice: "90.000", extraPrice: "" });
    expect(ok.success && ok.data).toMatchObject({ basePrice: 90000, extraPrice: null });
    const bad = updatePlanPricesSchema.safeParse({ planId: id, basePrice: "mucho", extraPrice: "1" });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(fieldErrorsOf(bad.error).basePrice).toMatch(/Precio base/);
  });
  it("formatCop", () => {
    expect(formatCop(null)).toBe("Sin definir");
    expect(formatCop(90000).replace(/\s/g, " ")).toMatch(/90\.000/);
  });
});
