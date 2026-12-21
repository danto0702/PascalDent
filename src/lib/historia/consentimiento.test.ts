import { describe, expect, it } from "vitest";
import { hashDocumento, leerFirmaPng, rellenarPlantilla, sha256Hex, validarFirmante, validarPlantilla } from "./consentimiento";

// PNG mínimo válido de 1x1 más relleno para pasar el mínimo de bytes (la firma real pesa varios KB).
function png(extra = 300): string {
  const cabecera = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return `data:image/png;base64,${Buffer.concat([cabecera, Buffer.alloc(extra, 7)]).toString("base64")}`;
}

describe("hash del documento", () => {
  // Mismos vectores que supabase/tests/08_consentimientos.sql (pascaldent.consent_hash): la base y la app deben coincidir.
  const base = { texto: "Yo, Ana Pérez, autorizo.", firmaPacienteSha256: "a".repeat(64), firmanteNombre: "Ana Pérez", firmanteDocumento: "11111111", firmadoEn: "2026-03-05T15:04:05.123Z" };
  it("coincide con la función SQL (sin firma del profesional)", () => {
    expect(hashDocumento({ ...base })).toBe("4d69506766e50bf8afa6b7ec271ce8dc7167ee0052a6f21c899aa12c61952c5a");
  });
  it("coincide con la función SQL (con firma del profesional)", () => {
    expect(hashDocumento({ ...base, firmaProfesionalSha256: "b".repeat(64) })).toBe("c4b734c21cce07112d6030d2c5eedfbb3274457178409f8987d075b9d0790c5f");
  });
  it("cambia si cambia el texto, la firma, el firmante o la hora", () => {
    const h = hashDocumento(base);
    expect(hashDocumento({ ...base, texto: base.texto + " " })).not.toBe(h);
    expect(hashDocumento({ ...base, firmaPacienteSha256: "c".repeat(64) })).not.toBe(h);
    expect(hashDocumento({ ...base, firmanteDocumento: "22222222" })).not.toBe(h);
    expect(hashDocumento({ ...base, firmadoEn: "2026-03-05T15:04:05.124Z" })).not.toBe(h);
  });
  it("acepta una fecha con zona y la lleva a UTC", () => {
    expect(hashDocumento({ ...base, firmadoEn: "2026-03-05T10:04:05.123-05:00" })).toBe(hashDocumento(base));
  });
  it("sha256 de texto conocido", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("plantilla", () => {
  it("reemplaza los datos y deja lo desconocido", () => {
    const t = rellenarPlantilla("Yo, {{paciente}} ({{documento}}), en {{ clinica }} con {{profesional}} el {{fecha}}. {{otro}}", { paciente: "Ana", documento: "CC 1", clinica: "Clínica K", profesional: "Dra. K", fecha: "5 de marzo de 2026" });
    expect(t).toBe("Yo, Ana (CC 1), en Clínica K con Dra. K el 5 de marzo de 2026. {{otro}}");
  });
  it("valida título y texto", () => {
    expect(validarPlantilla({ titulo: "Ex", cuerpo: "x".repeat(30) })).toMatch(/título/);
    expect(validarPlantilla({ titulo: "Exodoncia", cuerpo: "corto" })).toMatch(/corto/);
    expect(validarPlantilla({ titulo: "Exodoncia", cuerpo: "x".repeat(20001) })).toMatch(/20000/);
    expect(validarPlantilla({ titulo: "Exodoncia", cuerpo: "x".repeat(40) })).toBeNull();
  });
});

describe("firma PNG", () => {
  it("acepta un PNG y calcula su sha256", () => {
    const r = leerFirmaPng(png());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
  it("rechaza lo que no es un PNG, es muy chico o muy grande", () => {
    expect(leerFirmaPng("hola").ok).toBe(false);
    expect(leerFirmaPng(undefined).ok).toBe(false);
    expect(leerFirmaPng("data:image/jpeg;base64,AAAA").ok).toBe(false);
    expect(leerFirmaPng(`data:image/png;base64,${Buffer.from("no es png".repeat(50)).toString("base64")}`).ok).toBe(false);
    expect(leerFirmaPng(png(10)).ok).toBe(false);
    expect(leerFirmaPng(png(500 * 1024)).ok).toBe(false);
  });
});

describe("firmante", () => {
  it("el paciente firma con nombre y documento", () => {
    expect(validarFirmante({ tipo: "paciente", nombre: "Ana Pérez", documento: "11111111", parentesco: "madre" })).toEqual({ ok: true, datos: { tipo: "paciente", nombre: "Ana Pérez", documento: "11111111", parentesco: null } });
    expect(validarFirmante({ tipo: "paciente", nombre: "An", documento: "1" }).ok).toBe(false);
  });
  it("el representante necesita el parentesco", () => {
    expect(validarFirmante({ tipo: "representante", nombre: "Luis Pérez", documento: "22222222" }).ok).toBe(false);
    expect(validarFirmante({ tipo: "representante", nombre: "Luis Pérez", documento: "22222222", parentesco: "Padre" }).ok).toBe(true);
  });
});
