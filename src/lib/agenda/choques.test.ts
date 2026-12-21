import { describe, expect, it } from "vitest";
import { decidirSobrecupo, detectarChoques, mensajeChoque, type Candidata } from "./choques";
import type { Bloqueo, Cita } from "./tipos";

const BOG = (h: number, m = 0) => Date.parse(`2026-12-22T${String(h + 5).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`);
const iso = (ms: number) => new Date(ms).toISOString();
const cita = (id: string, prof: string, ini: number, fin: number, extra: Partial<Cita> = {}): Cita => ({
  id, branch_id: "s", chair_id: null, professional_id: prof, patient_id: "pt", visit_reason_id: null, inicio: iso(ini), fin: iso(fin),
  estado: "agendada", notas: null, sobrecupo: false, motivo_cancelacion: null, paciente: { nombre: "Ana Pérez", telefono: null }, ...extra,
});
const cand = (prof: string, ini: number, fin: number, extra: Partial<Candidata> = {}): Candidata => ({ professionalId: prof, chairId: null, inicio: ini, fin, ...extra });
const citas = [cita("a", "p1", BOG(9), BOG(9, 30))];

describe("choques en el cliente (mismas reglas que la base)", () => {
  it("se cruzan parcialmente", () => expect(detectarChoques(cand("p1", BOG(9, 15), BOG(9, 45)), citas, [])).toHaveLength(1));
  it("contenida", () => expect(detectarChoques(cand("p1", BOG(9, 10), BOG(9, 20)), citas, [])).toHaveLength(1));
  it("envuelve", () => expect(detectarChoques(cand("p1", BOG(8, 30), BOG(10)), citas, [])).toHaveLength(1));
  it("contiguas no chocan", () => {
    expect(detectarChoques(cand("p1", BOG(9, 30), BOG(10)), citas, [])).toHaveLength(0);
    expect(detectarChoques(cand("p1", BOG(8, 30), BOG(9)), citas, [])).toHaveLength(0);
  });
  it("otro profesional no choca", () => expect(detectarChoques(cand("p2", BOG(9), BOG(9, 30)), citas, [])).toHaveLength(0));
  it("mismo sillón con otro profesional choca", () => {
    const c = [cita("a", "p1", BOG(9), BOG(9, 30), { chair_id: "s1" })];
    const r = detectarChoques(cand("p2", BOG(9), BOG(9, 30), { chairId: "s1" }), c, []);
    expect(r.map((x) => x.tipo)).toEqual(["cita_sillon"]);
  });
  it("canceladas, reprogramadas y no asistió liberan el horario", () => {
    for (const estado of ["cancelada", "reprogramada", "no_asistio"] as const) {
      expect(detectarChoques(cand("p1", BOG(9), BOG(9, 30)), [cita("a", "p1", BOG(9), BOG(9, 30), { estado })], [])).toHaveLength(0);
    }
  });
  it("al mover una cita no choca consigo misma", () => expect(detectarChoques(cand("p1", BOG(9, 15), BOG(9, 45), { excluirId: "a" }), citas, [])).toHaveLength(0));
  it("bloqueos: del profesional, generales e inactivos", () => {
    const b = (id: string, prof: string | null, activo = true): Bloqueo => ({ id, professional_id: prof, branch_id: null, inicio: iso(BOG(13)), fin: iso(BOG(14)), tipo: "almuerzo", motivo: "Almuerzo", activo });
    expect(detectarChoques(cand("p1", BOG(13, 15), BOG(13, 45)), [], [b("1", "p1")])).toHaveLength(1);
    expect(detectarChoques(cand("p1", BOG(13, 15), BOG(13, 45)), [], [b("1", null)])).toHaveLength(1);
    expect(detectarChoques(cand("p1", BOG(13, 15), BOG(13, 45)), [], [b("1", "p2")])).toHaveLength(0);
    expect(detectarChoques(cand("p1", BOG(13, 15), BOG(13, 45)), [], [b("1", "p1", false)])).toHaveLength(0);
  });
  it("ordena por hora", () => {
    const c = [cita("b", "p1", BOG(10), BOG(10, 30)), cita("a", "p1", BOG(9), BOG(9, 30))];
    expect(detectarChoques(cand("p1", BOG(9), BOG(11)), c, []).map((x) => x.id)).toEqual(["a", "b"]);
  });
});

describe("política de sobrecupo", () => {
  const uno = detectarChoques(cand("p1", BOG(9), BOG(9, 30)), citas, []);
  it("sin choque no se pregunta nada, sea cual sea la política", () => {
    for (const p of ["preguntar", "permitir", "bloquear"] as const) expect(decidirSobrecupo(p, [])).toBe("libre");
  });
  it("preguntar → diálogo", () => expect(decidirSobrecupo("preguntar", uno)).toBe("preguntar"));
  it("permitir → automático", () => expect(decidirSobrecupo("permitir", uno)).toBe("automatico"));
  it("bloquear → solo informa", () => expect(decidirSobrecupo("bloquear", uno)).toBe("bloqueado"));
});

describe("mensaje del diálogo", () => {
  const nombres = { profesional: (id: string) => (id === "p1" ? "Dra. Yolanda Ríos" : "?"), sillon: (id: string | null) => (id ? "Sillón 2" : "sin sillón") };
  it("cita del profesional", () => {
    const [c] = detectarChoques(cand("p1", BOG(9), BOG(9, 30)), citas, []);
    expect(mensajeChoque(c, nombres)).toBe("Ya hay una cita de Ana Pérez a esa hora con Dra. Yolanda Ríos.");
  });
  it("cita en el sillón", () => {
    const [c] = detectarChoques(cand("p2", BOG(9), BOG(9, 30), { chairId: "s2" }), [cita("a", "p1", BOG(9), BOG(9, 30), { chair_id: "s2" })], []);
    expect(mensajeChoque(c, nombres)).toBe("Ya hay una cita de Ana Pérez a esa hora en Sillón 2.");
  });
  it("bloqueo", () => {
    const [c] = detectarChoques(cand("p1", BOG(13), BOG(14)), [], [{ id: "b", professional_id: null, branch_id: null, inicio: iso(BOG(13)), fin: iso(BOG(14)), tipo: "almuerzo", motivo: "Almuerzo", activo: true }]);
    expect(mensajeChoque(c, nombres)).toBe("Ese horario está bloqueado (Almuerzo).");
  });
});
