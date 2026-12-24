import { afterEach, expect, it, vi } from "vitest";
import { faltaBienvenida, recordarBienvenida } from "./bienvenida";
import { guiaBasica, guiasPara } from "./guias";

afterEach(() => vi.unstubAllGlobals());

it("sale una vez por usuario en cada equipo", () => {
  const m = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  expect(faltaBienvenida("a")).toBe(true);
  recordarBienvenida("a");
  expect(faltaBienvenida("a")).toBe(false);
  expect(faltaBienvenida("b")).toBe(true);
});
it("sin dónde recordarla, no se muestra", () => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("lleno"); }, removeItem: () => {} });
  expect(faltaBienvenida("a")).toBe(false);
});
it("lo básico depende del trabajo y sigue con lo que falta", () => {
  const todas = new Proxy({}, { get: () => true }) as Record<string, boolean>;
  const de = (rol: string, hechas: string[] = []) => guiaBasica(guiasPara(rol, todas), hechas, rol)?.id;
  expect([de("owner"), de("profesional"), de("recepcion"), de("caja")]).toEqual(["agendar", "historia", "agendar", "abono"]);
  expect(de("recepcion", ["agendar"])).toBe("recibir");
  expect(de("caja", guiasPara("caja", todas).map((g) => g.id))).toBeUndefined();
});
