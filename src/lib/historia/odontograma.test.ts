import { describe, expect, it } from "vitest";
import {
  ariaDiente, arcadas, calcularEstado, claveCelda, colorEntrada, disposicionOdontograma, esDienteValido, etiquetaSuperficie,
  filtrarCondiciones, ladosDeDiente, letraSuperficie, listaCronologica, poligonosDeDiente, TAM_DIENTE, type CondicionOdonto, type EntradaOdonto,
} from "./odontograma";

let n = 0;
function e(p: Partial<EntradaOdonto>): EntradaOdonto {
  n++;
  return { id: `e${n}`, seq: n, diente: 16, superficie: "O", condition_code: "caries", tipo: "hallazgo", estado: "activo", anula_a: null, motivo: null, cups_codigo: null, observacion: null, created_by: null, created_at: "2026-01-10T10:00:00Z", ...p };
}

describe("numeración FDI", () => {
  it("acepta permanentes 11–48 y temporales 51–85, y nada más", () => {
    for (const ok of [11, 18, 21, 28, 31, 38, 41, 48, 51, 55, 61, 65, 71, 75, 81, 85]) expect(esDienteValido(ok)).toBe(true);
    for (const mal of [0, 10, 19, 29, 49, 50, 56, 66, 76, 86, 90, 111, 1.5]) expect(esDienteValido(mal)).toBe(false);
  });
  it("las arcadas tienen 16 piezas permanentes o 10 temporales, todas válidas y sin repetir", () => {
    const p = arcadas("permanente");
    const t = arcadas("temporal");
    expect(p.sup).toHaveLength(16);
    expect(p.inf).toHaveLength(16);
    expect(t.sup).toHaveLength(10);
    expect(t.inf).toHaveLength(10);
    const todos = [...p.sup, ...p.inf, ...t.sup, ...t.inf];
    expect(new Set(todos).size).toBe(52);
    expect(todos.every(esDienteValido)).toBe(true);
  });
});

describe("geometría", () => {
  it("la mesial mira a la línea media y la vestibular está arriba solo en la arcada superior", () => {
    expect(ladosDeDiente(16)).toEqual({ arriba: "V", abajo: "L", izquierda: "D", derecha: "M" });
    expect(ladosDeDiente(26)).toEqual({ arriba: "V", abajo: "L", izquierda: "M", derecha: "D" });
    expect(ladosDeDiente(36)).toEqual({ arriba: "L", abajo: "V", izquierda: "M", derecha: "D" });
    expect(ladosDeDiente(46)).toEqual({ arriba: "L", abajo: "V", izquierda: "D", derecha: "M" });
    expect(ladosDeDiente(55).derecha).toBe("M");
    expect(ladosDeDiente(65).izquierda).toBe("M");
  });
  it("cada diente tiene las 5 superficies distintas", () => {
    for (const d of [11, 28, 36, 48, 54, 63, 74, 85]) {
      const s = poligonosDeDiente(d, TAM_DIENTE).map((p) => p.superficie).sort();
      expect(s).toEqual(["D", "L", "M", "O", "V"]);
    }
  });
  it("los polígonos caben en el recuadro del diente", () => {
    for (const p of poligonosDeDiente(16, 44)) {
      const pts = p.puntos.split(" ").map((q) => q.split(",").map(Number));
      for (const [x, y] of pts) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(44);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(44);
      }
      expect(p.cx).toBeGreaterThan(0);
    }
  });
  it("la disposición respeta el mínimo táctil de 44 px, sin solapes y con la línea media al centro", () => {
    for (const d of ["permanente", "temporal"] as const) {
      const g = disposicionOdontograma(d);
      expect(g.tam).toBeGreaterThanOrEqual(44);
      const sup = g.dientes.filter((x) => x.arcada === "sup");
      for (let i = 1; i < sup.length; i++) expect(sup[i].x - sup[i - 1].x).toBeGreaterThanOrEqual(g.tam);
      expect(sup[0].x).toBeGreaterThanOrEqual(0);
      expect(sup[sup.length - 1].x + g.tam).toBeLessThanOrEqual(g.ancho);
      expect(Math.abs(g.lineaMediaX - g.ancho / 2)).toBeLessThan(1);
      const inf = g.dientes.filter((x) => x.arcada === "inf");
      expect(inf[0].y).toBeGreaterThan(sup[0].y + g.tam);
      expect(inf[0].y + g.tam).toBeLessThan(g.alto);
      expect(g.planoOclusalY).toBeGreaterThan(sup[0].y + g.tam);
      expect(g.planoOclusalY).toBeLessThan(inf[0].y);
    }
    expect(disposicionOdontograma("permanente").dientes).toHaveLength(32);
    expect(disposicionOdontograma("temporal").dientes).toHaveLength(20);
  });
  it("el orden de dibujo coincide con la cuadrícula FDI (18 … 11 | 21 … 28)", () => {
    const sup = disposicionOdontograma("permanente").dientes.filter((x) => x.arcada === "sup").map((x) => x.diente);
    expect(sup[0]).toBe(18);
    expect(sup[7]).toBe(11);
    expect(sup[8]).toBe(21);
    expect(sup[15]).toBe(28);
  });
});

describe("estado por superficie", () => {
  it("la última entrada vigente de cada superficie gana", () => {
    const caries = e({ condition_code: "caries", tipo: "diagnostico_inicial", created_at: "2026-01-10T10:00:00Z" });
    const resina = e({ condition_code: "obt_resina", tipo: "tratamiento_realizado", created_at: "2026-02-10T10:00:00Z" });
    const otra = e({ diente: 16, superficie: "M", condition_code: "caries", tipo: "hallazgo" });
    const est = calcularEstado([caries, resina, otra]);
    expect(est.get(claveCelda(16, "O"))?.condition_code).toBe("obt_resina");
    expect(est.get(claveCelda(16, "M"))?.condition_code).toBe("caries");
    expect(est.size).toBe(2);
  });
  it("una anulación devuelve la superficie al estado anterior", () => {
    const caries = e({ tipo: "diagnostico_inicial", created_at: "2026-01-10T10:00:00Z" });
    const resina = e({ condition_code: "obt_resina", tipo: "tratamiento_realizado", created_at: "2026-02-10T10:00:00Z" });
    const anula = e({ condition_code: "obt_resina", tipo: "tratamiento_realizado", estado: "anulacion", anula_a: resina.id, motivo: "Error", created_at: "2026-03-10T10:00:00Z" });
    const todas = [caries, resina, anula];
    expect(calcularEstado(todas).get("16:O")?.condition_code).toBe("caries");
    expect(calcularEstado(todas, { hasta: "2026-02-15T00:00:00Z" }).get("16:O")?.condition_code).toBe("obt_resina");
    expect(calcularEstado(todas, { hasta: "2026-03-15T00:00:00Z" }).get("16:O")?.condition_code).toBe("caries");
    expect(calcularEstado(todas, { hasta: "2026-01-09T00:00:00Z" }).size).toBe(0);
  });
  it("el odontograma inicial solo cuenta el diagnóstico inicial", () => {
    const dx = e({ tipo: "diagnostico_inicial", created_at: "2026-01-10T10:00:00Z" });
    const plan = e({ condition_code: "obt_resina", tipo: "plan", created_at: "2026-01-11T10:00:00Z" });
    const dx2 = e({ diente: 17, superficie: null, condition_code: "ausente", tipo: "hallazgo" });
    expect(calcularEstado([dx, plan, dx2], { inicial: true }).get("16:O")?.condition_code).toBe("caries");
    expect(calcularEstado([dx, plan, dx2], { inicial: true }).size).toBe(1);
    expect(calcularEstado([dx, plan, dx2]).get("16:O")?.tipo).toBe("plan");
  });
  it("el diente completo y sus superficies conviven", () => {
    const corona = e({ superficie: null, condition_code: "corona" });
    const est = calcularEstado([corona, e({ superficie: "V" })]);
    expect(est.get("16:*")?.condition_code).toBe("corona");
    expect(est.get("16:V")).toBeDefined();
  });
  it("la lista cronológica marca las anuladas y pone lo más reciente primero", () => {
    const a = e({});
    const b = e({ estado: "anulacion", anula_a: a.id, motivo: "Equivocado" });
    const lista = listaCronologica([a, b]);
    expect(lista.map((x) => x.id)).toEqual([b.id, a.id]);
    expect(lista.find((x) => x.id === a.id)?.anulada).toBe(true);
    expect(lista.find((x) => x.id === b.id)?.anulada).toBe(false);
  });
});

describe("colores y textos", () => {
  it("rojo para lo pendiente, azul para lo realizado", () => {
    expect(colorEntrada("plan", "#1B5FA8")).toBe("#B3261E");
    expect(colorEntrada("tratamiento_realizado", "#B3261E")).toBe("#1B5FA8");
    expect(colorEntrada("hallazgo", "#B3261E")).toBe("#B3261E");
  });
  it("nombres de superficie: palatina arriba, lingual abajo, incisal en anteriores", () => {
    expect(etiquetaSuperficie(16, "L")).toBe("palatina");
    expect(etiquetaSuperficie(36, "L")).toBe("lingual");
    expect(etiquetaSuperficie(16, "O")).toBe("oclusal");
    expect(etiquetaSuperficie(11, "O")).toBe("incisal");
    expect(letraSuperficie(11, "O")).toBe("I");
    expect(letraSuperficie(16, "L")).toBe("P");
  });
  it("aria-label: «Diente 16, caries oclusal»", () => {
    const nombres = new Map([["caries", "Caries"], ["corona", "Corona"]]);
    expect(ariaDiente(16, calcularEstado([e({})]), nombres)).toBe("Diente 16, caries oclusal");
    expect(ariaDiente(17, calcularEstado([e({})]), nombres)).toBe("Diente 17, sin registros");
    expect(ariaDiente(16, calcularEstado([e({}), e({ superficie: null, condition_code: "corona" })]), nombres)).toBe("Diente 16, Corona, caries oclusal");
  });
  it("el catálogo se filtra por ámbito y por texto sin tildes", () => {
    const cat: CondicionOdonto[] = [
      { code: "caries", nombre: "Caries", color: "#B3261E", simbolo: "relleno", ambito: "superficie", orden: 1 },
      { code: "obt_ionomero", nombre: "Obturación en ionómero", color: "#1B5FA8", simbolo: "puntos", ambito: "superficie", orden: 2 },
      { code: "ausente", nombre: "Ausente", color: "#475A6E", simbolo: "barras", ambito: "diente", orden: 3 },
    ];
    expect(filtrarCondiciones(cat, "superficie", "").map((c) => c.code)).toEqual(["caries", "obt_ionomero"]);
    expect(filtrarCondiciones(cat, "superficie", "IONOMERO").map((c) => c.code)).toEqual(["obt_ionomero"]);
    expect(filtrarCondiciones(cat, "diente", "aus").map((c) => c.code)).toEqual(["ausente"]);
  });
});
