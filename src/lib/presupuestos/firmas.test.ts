import { describe, expect, it } from "vitest";
import { elegirFirma, type FirmaGuardada } from "./firmas";

const f = (id: string, professional_id: string | null, created_at = "2026-01-01T00:00:00Z", retirada_en: string | null = null): FirmaGuardada => ({ id, professional_id, nombre: id, cargo: null, path: id, sha256: "", created_at, retirada_en });

describe("firma de los presupuestos", () => {
  const todas = [f("clinica", null), f("ana", "p1")];
  it("usa la del profesional y, si no tiene, la de la clínica", () => {
    expect(elegirFirma("profesional", todas, "p1")?.id).toBe("ana");
    expect(elegirFirma("profesional", todas, "p2")?.id).toBe("clinica");
    expect(elegirFirma("profesional", todas, null)?.id).toBe("clinica");
  });
  it("respeta lo que eligió la clínica y nunca usa la de otro profesional", () => {
    expect(elegirFirma("clinica", todas, "p1")?.id).toBe("clinica");
    expect(elegirFirma("ninguna", todas, "p1")).toBeNull();
    expect(elegirFirma("profesional", [f("ana", "p1")], "p2")).toBeNull();
    expect(elegirFirma("clinica", [f("ana", "p1")], "p1")).toBeNull();
  });
  it("un presupuesto aceptado conserva la firma vigente ese día", () => {
    const h = [f("vieja", "p1", "2026-01-01T00:00:00Z", "2026-03-01T00:00:00Z"), f("nueva", "p1", "2026-03-01T00:00:00Z")];
    expect(elegirFirma("profesional", h, "p1", "2026-02-01T00:00:00Z")?.id).toBe("vieja");
    expect(elegirFirma("profesional", h, "p1", "2026-04-01T00:00:00Z")?.id).toBe("nueva");
    expect(elegirFirma("profesional", h, "p1", "2025-12-01T00:00:00Z")).toBeNull();
    expect(elegirFirma("profesional", h, "p1")?.id).toBe("nueva");
  });
});
