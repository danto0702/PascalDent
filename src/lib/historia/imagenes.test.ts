import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ladoMaximo, medida, reconocer, rutaMini, TIPOS_IMAGEN, tituloImagen, traeExif, validarArchivos, validarDatosImagen } from "./imagenes";

const b = (...x: number[]) => new Uint8Array(x);
const datos = { tipo: "periapical", fecha: "2026-12-20", diente: 36, descripcion: "" };
const id = "32c00000-0000-4000-8000-000000000001";

describe("imágenes de la historia", () => {
  it("los tipos son los mismos que acepta la base", () => {
    const sql = readFileSync("supabase/migrations/20261224000011_imagenes_historia.sql", "utf8");
    const lista = /check \(tipo in \(([^)]+)\)\)/.exec(sql)![1].match(/[a-z_]+/g);
    expect(lista).toEqual(Object.keys(TIPOS_IMAGEN));
  });
  it("pide qué es y una fecha real que no sea futura", () => {
    const v = (x: Partial<typeof datos>) => validarDatosImagen({ ...datos, ...x }, "2026-12-28");
    expect(v({})).toBeNull();
    expect(v({ fecha: "2026-12-28" })).toBeNull();
    expect(v({ tipo: "" })).toMatch(/qué es/);
    expect(v({ tipo: "toString" })).toMatch(/qué es/);
    for (const fecha of ["", "2026-13-40", "0202-01-01"]) expect(v({ fecha })).toMatch(/fecha/);
    expect(v({ fecha: "2026-12-29" })).toMatch(/futura/);
    expect(v({ diente: 59 })).toMatch(/FDI/);
    expect(v({ descripcion: "x".repeat(501) })).toMatch(/500/);
  });
  it("revisa la lista de archivos que llega", () => {
    expect(validarArchivos([{ id, extension: "jpg" }])).toBeNull();
    expect(validarArchivos([])).toBeTruthy();
    expect(validarArchivos([{ id: "../x", extension: "jpg" }])).toBeTruthy();
    expect(validarArchivos([{ id, extension: "constructor" }])).toBeTruthy();
    expect(validarArchivos(Array.from({ length: 11 }, () => ({ id, extension: "jpg" })))).toMatch(/10/);
  });
  it("reconoce por contenido, no por nombre", () => {
    expect(reconocer(b(0xff, 0xd8, 0xff, 0xe0))).toBe("jpg");
    expect(reconocer(b(0x89, 0x50, 0x4e, 0x47))).toBe("png");
    expect(reconocer(new TextEncoder().encode("%PDF-1.7"))).toBe("pdf");
    expect(reconocer(new TextEncoder().encode("<html>"))).toBeNull();
    expect(reconocer(b())).toBeNull();
  });
  it("detecta los datos EXIF aunque no vayan de primeros", () => {
    const jfif = [0xff, 0xe0, 0, 4, 1, 2];
    expect(traeExif(b(0xff, 0xd8, ...jfif, 0xff, 0xe1, 0, 8, 0x45, 0x78, 0x69, 0x66, 0, 0))).toBe(true);
    expect(traeExif(b(0xff, 0xd8, ...jfif, 0xff, 0xda, 0, 8, 0xff, 0xe1, 0, 0, 0, 0, 0, 0))).toBe(false);
  });
  it("reduce sin agrandar ni pasar de 16 millones de puntos", () => {
    expect(medida(800, 600, 2560)).toEqual({ w: 800, h: 600 });
    expect(medida(5120, 2560, 2560)).toEqual({ w: 2560, h: 1280 });
    const g = medida(9000, 9000, ladoMaximo("tomografia"));
    expect(g.w * g.h).toBeLessThanOrEqual(16_010_000);
  });
  it("nombres", () => {
    expect(rutaMini("c/p/i.png")).toBe("c/p/i-mini.jpg");
    expect(tituloImagen({ tipo: "aleta", diente: 36 })).toBe("Aleta de mordida · diente 36");
    expect(tituloImagen({ tipo: "otra", diente: null })).toBe("Otra imagen");
  });
});
