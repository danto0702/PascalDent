import { afterEach, describe, expect, it, vi } from "vitest";
import { conRespuesta, SIN_CARGA, SIN_RESPUESTA, SOLO_CONSULTA } from "./respuesta";

afterEach(() => vi.useRealTimers());

describe("conRespuesta", () => {
  it("devuelve lo que respondió el servidor, bien o mal", async () => {
    expect(await conRespuesta(Promise.resolve({ ok: true, n: 1 }))).toEqual({ ok: true, n: 1 });
    expect(await conRespuesta(Promise.resolve({ ok: false, error: "x" }))).toEqual({ ok: false, error: "x" });
  });
  it("si la red falla, avisa que hay que revisar antes de repetir", async () => {
    expect(await conRespuesta(Promise.reject(new TypeError("Failed to fetch")))).toEqual({ ok: false, error: SIN_RESPUESTA });
  });
  it("si el servidor nunca responde, deja de esperar al llegar al límite", async () => {
    vi.useFakeTimers();
    const r = conRespuesta(new Promise<{ ok: boolean }>(() => {}), 25_000);
    await vi.advanceTimersByTimeAsync(24_999);
    let listo = false;
    void r.then(() => { listo = true; });
    await Promise.resolve();
    expect(listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await r).toEqual({ ok: false, error: SIN_RESPUESTA });
  });
  it("en solo consulta explica por qué no guardó, sin tapar las lecturas", async () => {
    vi.stubGlobal("document", { querySelector: () => ({}) });
    const falla = { ok: false, error: "No tienes permiso" };
    expect(await conRespuesta(Promise.resolve(falla))).toEqual({ ok: false, error: SOLO_CONSULTA });
    expect(await conRespuesta(Promise.resolve(falla), 25_000, SIN_CARGA)).toEqual(falla);
    expect(await conRespuesta(Promise.resolve({ ok: true }))).toEqual({ ok: true });
    vi.unstubAllGlobals();
  });
  it("deja pasar las redirecciones de Next", async () => {
    const redireccion = Object.assign(new Error("redirect"), { digest: "NEXT_REDIRECT;replace;/admin;307;" });
    await expect(conRespuesta(Promise.reject(redireccion))).rejects.toBe(redireccion);
  });
});
