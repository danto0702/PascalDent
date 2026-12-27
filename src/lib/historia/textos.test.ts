import { describe, expect, it } from "vitest";
import { validarEvolucion } from "./evolucion";
import { aplicarTexto, espaciosPorLlenar, primerEspacio, TEXTOS_GENERALES, validarTexto, type NotaEvolucion } from "./textos";

const vacia: NotaEvolucion = { formato: "soap", subjetivo: "", objetivo: "", analisis: "", plan_manejo: "", nota_libre: "" };
const resina = TEXTOS_GENERALES.find((t) => t.id === "g-resina")!;

describe("textos listos", () => {
  it("agrega sin borrar lo escrito", () => {
    const n = aplicarTexto({ ...vacia, subjetivo: "Dolor leve." }, resina);
    expect(n.subjetivo).toBe(`Dolor leve.\n${resina.subjetivo}`);
    expect(n.plan_manejo).toBe(resina.plan_manejo);
  });
  it("respeta el formato en uso", () => {
    const n = aplicarTexto({ ...vacia, formato: "libre", nota_libre: "Hola" }, resina);
    expect(n.formato).toBe("libre");
    expect(n.nota_libre).toContain(`Hola\nSubjetivo: ${resina.subjetivo}`);
    const libre = { ...vacia, formato: "libre" as const, nota_libre: "Mi texto" };
    expect(aplicarTexto(vacia, libre)).toMatchObject({ formato: "libre", nota_libre: "Mi texto" });
    expect(aplicarTexto({ ...vacia, objetivo: "x" }, libre)).toMatchObject({ formato: "soap", subjetivo: "Mi texto", objetivo: "x" });
  });
  it("todos los generales dejan espacios y no se pueden guardar así", () => {
    for (const t of TEXTOS_GENERALES) {
      expect(espaciosPorLlenar(t), t.titulo).toBeGreaterThan(0);
      const r = validarEvolucion({ ...t, diagnosticos: [{ tipo: "principal", cie10_codigo: "K021" }], procedimientos: [] }, { cie10ConDatos: true, cupsConDatos: true });
      expect(r.ok, t.titulo).toBe(false);
    }
  });
  it("encuentra el primer espacio", () => {
    expect(primerEspacio(["listo", "diente ___ y ___"])).toEqual({ campo: 1, ini: 7, fin: 10 });
    expect(primerEspacio(["", "x"])).toBeNull();
  });
  it("pide nombre y contenido", () => {
    expect(validarTexto("a", resina)).toMatch(/nombre/);
    expect(validarTexto("Mi resina", vacia)).toMatch(/Escribe primero/);
    expect(validarTexto("Mi resina", resina)).toBeNull();
  });
});
