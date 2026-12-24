import { expect, it } from "vitest";
import { quitarPapel } from "./fondo-firma";

const foto = (papel: number, tinta: number, cada: number) => {
  const px = new Uint8ClampedArray(100 * 4);
  for (let i = 0; i < 100; i++) px.set([i % cada ? papel : tinta, i % cada ? papel : tinta, i % cada ? papel : tinta, 255], i * 4);
  return px;
};

it("deja el trazo y quita el papel, aunque la foto sea oscura", () => {
  for (const papel of [255, 170]) {
    const px = foto(papel, 30, 10);
    expect(quitarPapel(px)).toBe(true);
    expect(px[3]).toBe(255);
    expect(px[7]).toBe(0);
  }
});
it("rechaza una hoja en blanco", () => expect(quitarPapel(foto(230, 230, 10))).toBe(false));
