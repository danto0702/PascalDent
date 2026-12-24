import { describe, expect, it } from "vitest";
import { detectar } from "./instalar";

const d = (ua: string, o: Partial<{ toques: number; suelta: boolean; aviso: boolean }> = {}) => detectar({ ua, toques: 0, suelta: false, aviso: false, ...o });
const CHROME_ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

describe("detectar", () => {
  it("instalada y botón directo mandan sobre todo lo demás", () => {
    expect(d(CHROME_ANDROID, { suelta: true, aviso: true })).toBe("instalada");
    expect(d(CHROME_ANDROID, { aviso: true })).toBe("directo");
  });
  it("reconoce cada equipo", () => {
    expect(d(CHROME_ANDROID)).toBe("android");
    expect(d("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")).toBe("ios");
    expect(d(MAC, { toques: 5 })).toBe("ios");
    expect(d(MAC)).toBe("mac");
    expect(d("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36 Edg/130.0")).toBe("escritorio");
    expect(d("Mozilla/5.0 (Windows NT 10.0; rv:130.0) Gecko/20100101 Firefox/130.0")).toBe("otro");
  });
  it("avisa si el enlace se abrió dentro de otra aplicación", () => {
    expect(d("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Instagram 350.0")).toBe("integrado");
    expect(d("Mozilla/5.0 (Linux; Android 14; SM-A146M; wv) AppleWebKit/537.36 Version/4.0 Chrome/130.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480]")).toBe("integrado");
  });
});
