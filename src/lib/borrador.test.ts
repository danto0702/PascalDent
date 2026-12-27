import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { borrar, borrarTodos, destino, guardar, hayBorradores, leer, pendientes } from "./borrador";

class Memoria {
  m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

describe("borradores", () => {
  beforeEach(() => vi.stubGlobal("window", { sessionStorage: new Memoria() }));
  afterEach(() => vi.unstubAllGlobals());

  it("guarda, recupera y borra", () => {
    guardar("u1", "evolucion:p1", { a: 1 }, "v2");
    expect(leer("u1", "evolucion:p1")).toMatchObject({ valor: { a: 1 }, base: "v2" });
    borrar("u1", "evolucion:p1");
    expect(leer("u1", "evolucion:p1")).toBeNull();
    expect(hayBorradores()).toBe(false);
  });
  it("no mezcla usuarios ni pacientes, y descarta los de otra persona", () => {
    guardar("u1", "evolucion:p1", { a: 1 });
    guardar("u2", "evolucion:p1", { a: 2 });
    expect(leer("u2", "evolucion:p2")).toBeNull();
    expect(leer("", "evolucion:p1")).toBeNull();
    borrarTodos("u2");
    expect(leer("u1", "evolucion:p1")).toBeNull();
    expect(leer("u2", "evolucion:p1")?.valor).toEqual({ a: 2 });
    borrarTodos();
    expect(hayBorradores()).toBe(false);
  });
  it("vence a las 12 horas", () => {
    guardar("u1", "receta:p1", { a: 1 }, "", Date.now() - 13 * 3600_000);
    expect(leer("u1", "receta:p1")).toBeNull();
    expect(pendientes("u1")).toBe("");
  });
  it("sigue funcionando si el navegador no deja guardar o el dato está dañado", () => {
    const s = new Memoria();
    vi.stubGlobal("window", { sessionStorage: s });
    s.setItem("pd-borrador:1:u1:receta:p1", "{roto");
    expect(leer("u1", "receta:p1")).toBeNull();
    s.setItem = () => { throw new Error("lleno"); };
    expect(guardar("u1", "receta:p1", {})).toBe(false);
  });
  it("sabe a dónde volver", () => {
    guardar("u1", "presupuesto:p1", { a: 1 });
    guardar("u1", "paciente-nuevo", { a: 1 });
    expect(pendientes("u1")).toBe("paciente-nuevo|presupuesto:p1");
    expect(destino("presupuesto:p1")?.href).toBe("/pacientes/p1?pestana=presupuestos");
    expect(destino("evolucion:p1")?.href).toBe("/pacientes/p1?pestana=historia");
    expect(destino("otra:x")).toBeNull();
  });
});
