import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ESCENAS, GUIAS, guiasPara, separarPorPantalla, zonaDe } from "./guias";

const todo = Object.fromEntries(GUIAS.flatMap((g) => (g.feature ? [[g.feature, true]] : [])));

describe("guías", () => {
  it("cada paso y escena tiene sus dos imágenes y una zona dentro de ellas", () => {
    for (const c of [...GUIAS.flatMap((g) => g.pasos.map((p) => p.captura)), ...ESCENAS.map((e) => e.captura)]) for (const d of ["m", "d"] as const) {
      expect(existsSync(`public/ayuda/${c}-${d}.webp`), `${c}-${d}`).toBe(true);
      const [x, y, w, h] = zonaDe(c, d);
      expect(Math.min(x, y) >= 0 && w > 1 && h > 1 && x + w <= 100.1 && y + h <= 100.1, `${c}-${d}`).toBe(true);
    }
  });
  it("cada quien ve lo suyo y nada que esté apagado", () => {
    expect(guiasPara("caja", todo).map((g) => g.id)).toEqual(["abono", "cerrar-caja", "cuotas"]);
    expect(guiasPara("recepcion", todo).map((g) => g.id)).not.toContain("historia");
    expect(guiasPara("auxiliar", todo).map((g) => g.id)).toEqual(guiasPara("recepcion", todo).map((g) => g.id));
    for (const id of ["historia", "formula"]) expect(guiasPara("admin", todo).map((g) => g.id)).not.toContain(id);
    expect(guiasPara("recepcion", todo).map((g) => g.id)).not.toContain("logotipo");
    expect(guiasPara("admin", todo, true)).toHaveLength(GUIAS.length);
    expect(guiasPara("owner", todo)).toHaveLength(GUIAS.length);
    expect(guiasPara("owner", { ...todo, caja: false }).map((g) => g.id)).not.toContain("abono");
    expect(guiasPara(null, todo)).toEqual([]);
  });
  it("pone primero las de la pantalla de origen", () => {
    expect(separarPorPantalla(GUIAS, "/caja/recibos/1").deAqui.map((g) => g.id)).toEqual(["abono", "cerrar-caja", "cuotas"]);
    expect(separarPorPantalla(GUIAS, "/pacientes/de200000-0000-4000-8000-000000000001").deAqui.map((g) => g.id)).toContain("historia");
    expect(separarPorPantalla(GUIAS, "/pacientes").deAqui.map((g) => g.id)).toEqual(["importar", "paciente"]);
    expect(separarPorPantalla(GUIAS, undefined).deAqui).toEqual([]);
  });
});
