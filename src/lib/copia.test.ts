import { describe, expect, it } from "vitest";
import { abrirClave, cifrar, descifrar, direccionCopia, nombreCopia, sha256 } from "../../supabase/functions/_shared/copia";

const CLAVE = "clave-de-prueba-solo-para-tests-0123456789";
const datos = new Uint8Array([1, 2, 3, 250, 0, 9]);

describe("copia cifrada de archivos", () => {
  it("lo cifrado se recupera idéntico y no se parece al original", async () => {
    const { clave } = await abrirClave(CLAVE);
    const c = await cifrar(clave, "a", datos);
    expect(await sha256(await descifrar(clave, "a", c))).toBe(await sha256(datos));
    expect(c.length).toBe(datos.length + 32);
    expect(await cifrar(clave, "a", datos)).not.toEqual(c);
  });
  it("no abre con otra clave, con otro nombre ni alterado", async () => {
    const { clave, huella } = await abrirClave(CLAVE);
    const otra = await abrirClave(`${CLAVE}x`);
    const c = await cifrar(clave, "a", datos);
    expect(otra.huella).not.toBe(huella);
    await expect(descifrar(otra.clave, "a", c)).rejects.toThrow();
    await expect(descifrar(clave, "b", c)).rejects.toThrow();
    c[20] ^= 1;
    await expect(descifrar(clave, "a", c)).rejects.toThrow();
  });
  it("rechaza claves cortas", async () => { await expect(abrirClave("corta")).rejects.toThrow("clave_corta"); });
  it("arma la dirección y solo acepta https", () => {
    expect(direccionCopia("https://s3.ejemplo.dev", "b", nombreCopia("pascaldent-firmas", "c/p/x y.pdf", "1"))).toBe("https://b.s3.ejemplo.dev/pascaldent-firmas/c/p/x%20y.pdf/1.enc");
    expect(() => direccionCopia("http://s3.ejemplo.dev", "b", "x")).toThrow();
  });
});
