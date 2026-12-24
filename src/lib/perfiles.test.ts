import { describe, expect, it } from "vitest";
import { UI_MODES } from "./admin-schemas";
import { calcularAcceso } from "./historia/acceso";
import { faltantes, NIVELES, nivelDe, ordenarRoles, perfilDe, puedeAtender } from "./perfiles";

const ROLES = ["owner", "admin", "profesional", "auxiliar", "recepcion", "asistente", "caja"];
const TODO = { historia_clinica: true, odontograma: true };

describe("perfiles", () => {
  it("cada rol del sistema dice qué puede y qué no", () => {
    for (const r of ROLES) {
      const p = perfilDe(r);
      expect(p?.resumen, r).toBeTruthy();
      expect(p?.puede.length, r).toBeGreaterThan(0);
      expect(p?.noPuede.length, r).toBeGreaterThan(0);
    }
    expect(perfilDe("inventado")).toBeNull();
  });
  it("lo que se lee sobre la historia coincide con el permiso real", () => {
    for (const r of ROLES) for (const atiende of puedeAtender(r) ? [false, true] : [false]) {
      const p = perfilDe(r, atiende)!;
      const a = calcularAcceso(r, TODO, atiende);
      const puede = p.puede.join(" | ");
      expect(/Historia clínica completa/.test(puede), `${r} escribe`).toBe(a.puedeEscribir);
      expect(/istoria clínica/.test(puede), `${r} lee`).toBe(a.puedeLeer);
      if (!a.puedeLeer) expect(p.noPuede.join(" "), r).toMatch(/historia clínica/);
    }
  });
  it("ordena los roles de mayor a menor alcance y deja los propios al final", () => {
    expect(ordenarRoles([{ code: "caja", name: "Caja" }, { code: "zeta", name: "Zeta" }, { code: "owner", name: "Dueño" }]).map((r) => r.code)).toEqual(["owner", "caja", "zeta"]);
  });
});

describe("niveles", () => {
  it("cada nivel propone un modo válido y siempre un dueño", () => {
    for (const n of NIVELES) {
      expect(UI_MODES).toContain(n.modo);
      expect(n.usuarios[0].rol).toBe("owner");
      for (const u of n.usuarios) expect(perfilDe(u.rol)).not.toBeNull();
    }
  });
  it("dice qué usuarios faltan", () => {
    expect(faltantes(nivelDe(2), ["owner"]).map((s) => s.rol)).toEqual(["auxiliar"]);
    expect(faltantes(nivelDe(1), ["owner"])).toEqual([]);
    expect(faltantes(nivelDe(null), [])).toEqual([]);
  });
});
