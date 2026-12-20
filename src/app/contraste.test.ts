import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");
const tok = (name: string): string => {
  const m = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`token ${name} no existe`);
  return m[1];
};

function lum(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// [texto, fondo, mínimo]: 4.5 para texto, 3 para componentes de interfaz.
const TEXT: Array<[string, string, string]> = [
  ["tinta", "hueso", "texto sobre fondo"],
  ["tinta", "superficie", "texto sobre superficie"],
  ["tinta-suave", "hueso", "texto suave sobre fondo"],
  ["tinta-suave", "superficie-2", "texto suave sobre superficie 2"],
  ["marino-900", "amarillo-400", "botón primario (marino sobre amarillo)"],
  ["marino-900", "amarillo-300", "botón primario hover"],
  ["marino-900", "amarillo-500", "botón primario activo"],
  ["marino-900", "hueso", "títulos"],
  ["marino-700", "hueso", "enlaces"],
  ["marino-800", "marino-50", "fantasma hover"],
  ["white", "marino-900", "barra superior"],
  ["marino-100", "marino-900", "texto secundario sobre marino"],
  ["marino-200", "marino-900", "texto terciario sobre marino"],
  ["amarillo-300", "marino-900", "acento amarillo sobre marino"],
  ["white", "peligro", "botón peligro"],
  ["exito", "exito-fondo", "alerta éxito"],
  ["aviso", "aviso-fondo", "alerta aviso"],
  ["peligro", "peligro-fondo", "alerta peligro"],
  ["info", "info-fondo", "alerta info"],
  ["peligro", "hueso", "error de campo"],
];

describe("contraste WCAG AA", () => {
  for (const [fg, bg, name] of TEXT) {
    it(`${name}: ${fg} / ${bg} >= 4.5`, () => {
      const f = fg === "white" ? "#ffffff" : tok(fg);
      expect(contrast(f, tok(bg))).toBeGreaterThanOrEqual(4.5);
    });
  }
  it("borde de campo sobre blanco >= 3 (1.4.11)", () => {
    expect(contrast(tok("linea-fuerte"), tok("superficie"))).toBeGreaterThanOrEqual(3);
  });
  it("anillo de foco marino sobre hueso >= 3", () => {
    expect(contrast(tok("marino-900"), tok("hueso"))).toBeGreaterThanOrEqual(3);
  });
  it("anillo de foco amarillo sobre marino >= 3", () => {
    expect(contrast(tok("amarillo-400"), tok("marino-900"))).toBeGreaterThanOrEqual(3);
  });
});
