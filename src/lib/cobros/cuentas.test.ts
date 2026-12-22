import { describe, expect, it } from "vitest";
import {
  cuentasDelMedio, datoParaCopiar, detectarArchivo, esRutaComprobante, etiquetaDato, mediosVisibles, mensajeWhatsappPago, MAX_BYTES_ARCHIVO, numeroLegible,
  textoReferenciaRepetida, validarArchivo, validarCuenta, type CuentaCobro, type EntradaCuenta,
} from "./cuentas";

const base: EntradaCuenta = { nombre: "Bancolombia ahorros", tipo: "cuenta_bancaria", banco: "Bancolombia", tipo_cuenta: "ahorros", numero_cuenta: "123-456 7890", titular: "Clínica Demo SAS", documento_titular: "", llave: "", instrucciones: "", activa: true, orden: 100 };
const cuenta = (c: Partial<CuentaCobro>): CuentaCobro => ({ id: "x", nombre: "Cuenta", tipo: "cuenta_bancaria", medio: "transferencia", banco: "Bancolombia", tipo_cuenta: "ahorros", numero_cuenta: "1234567890", titular: "Clínica Demo SAS", documento_titular: null, llave: null, qr_path: null, instrucciones: null, activa: true, orden: 100, ...c });

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(40).fill(0)]);
const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(30).fill(1)]);
const webp = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50, ...new Array(30).fill(0)]);
const pdf = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, ...new Array(30).fill(0)]);
const texto = (s: string) => new TextEncoder().encode(s);

describe("validarCuenta", () => {
  it("cuenta bancaria: limpia el número y pide banco, tipo y titular", () => {
    const r = validarCuenta(base, false);
    expect(r.ok && r.datos).toMatchObject({ numero_cuenta: "1234567890", banco: "Bancolombia", tipo_cuenta: "ahorros", llave: null });
    expect(validarCuenta({ ...base, banco: "" }, false)).toMatchObject({ ok: false });
    expect(validarCuenta({ ...base, tipo_cuenta: "" }, false)).toMatchObject({ ok: false });
    expect(validarCuenta({ ...base, numero_cuenta: "12ab" }, false)).toMatchObject({ ok: false });
    expect(validarCuenta({ ...base, titular: " " }, false)).toMatchObject({ ok: false });
  });
  it("Nequi y Daviplata: celular de 10 dígitos que empieza por 3", () => {
    expect(validarCuenta({ ...base, tipo: "nequi", numero_cuenta: "300 123 4567" }, false)).toMatchObject({ ok: true, datos: { numero_cuenta: "3001234567", banco: null, tipo_cuenta: null } });
    expect(validarCuenta({ ...base, tipo: "daviplata", numero_cuenta: "2001234567" }, false)).toMatchObject({ ok: false });
    expect(validarCuenta({ ...base, tipo: "nequi", numero_cuenta: "" }, false)).toMatchObject({ ok: false });
  });
  it("llave Bre-B pide la llave; QR pide imagen", () => {
    expect(validarCuenta({ ...base, tipo: "llave_breb", llave: "@clinicademo" }, false)).toMatchObject({ ok: true, datos: { llave: "@clinicademo", numero_cuenta: null } });
    expect(validarCuenta({ ...base, tipo: "llave_breb", llave: "" }, false)).toMatchObject({ ok: false });
    expect(validarCuenta({ ...base, tipo: "qr" }, false)).toMatchObject({ ok: false });
    expect(validarCuenta({ ...base, tipo: "qr" }, true)).toMatchObject({ ok: true, datos: { numero_cuenta: null, llave: null } });
  });
  it("rechaza tipo desconocido, nombre corto, documento raro y orden fuera de rango", () => {
    expect(validarCuenta({ ...base, tipo: "cheque" }, false)).toMatchObject({ ok: false });
    expect(validarCuenta({ ...base, nombre: "A" }, false)).toMatchObject({ ok: false });
    expect(validarCuenta({ ...base, documento_titular: "1 2" }, false)).toMatchObject({ ok: false });
    expect(validarCuenta({ ...base, orden: 1000 }, false)).toMatchObject({ ok: false });
    expect(validarCuenta({ ...base, instrucciones: "x".repeat(301) }, false)).toMatchObject({ ok: false });
  });
});

describe("archivos: se valida el contenido, no la extensión", () => {
  it("reconoce PNG, JPEG, WebP y PDF por sus bytes", () => {
    expect(detectarArchivo(png)?.ext).toBe("png");
    expect(detectarArchivo(jpg)?.ext).toBe("jpg");
    expect(detectarArchivo(webp)?.ext).toBe("webp");
    expect(detectarArchivo(pdf)?.ext).toBe("pdf");
  });
  it("rechaza SVG, HTML, texto, ejecutables y archivos truncados aunque se llamen .png", () => {
    expect(detectarArchivo(texto('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).toBeNull();
    expect(detectarArchivo(texto("<!doctype html><html></html>"))).toBeNull();
    expect(detectarArchivo(Uint8Array.from([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0, ...new Array(40).fill(0)]))).toBeNull();
    expect(detectarArchivo(png.slice(0, 8))).toBeNull();
    expect(detectarArchivo(new Uint8Array(0))).toBeNull();
    // RIFF que no es WebP (por ejemplo WAV).
    expect(detectarArchivo(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45, ...new Array(30).fill(0)]))).toBeNull();
  });
  it("el QR no admite PDF; el comprobante sí; el tope es de 3 MB", () => {
    expect(validarArchivo(pdf, false)).toMatchObject({ ok: false });
    expect(validarArchivo(pdf, true)).toMatchObject({ ok: true });
    expect(validarArchivo(png, false)).toMatchObject({ ok: true });
    expect(validarArchivo(new Uint8Array(0), true)).toMatchObject({ ok: false });
    const grande = new Uint8Array(MAX_BYTES_ARCHIVO + 1); grande.set(png);
    expect(validarArchivo(grande, true)).toMatchObject({ ok: false });
  });
});

describe("rutas de comprobantes", () => {
  const clinica = "11111111-1111-1111-1111-111111111111";
  const id = "22222222-2222-2222-2222-222222222222";
  it("solo acepta rutas de la propia clínica con la forma exacta", () => {
    expect(esRutaComprobante(`${clinica}/comprobantes/${id}.jpg`, clinica)).toBe(true);
    expect(esRutaComprobante(`${clinica}/comprobantes/${id}.pdf`, clinica)).toBe(true);
    expect(esRutaComprobante(`33333333-3333-3333-3333-333333333333/comprobantes/${id}.jpg`, clinica)).toBe(false);
    expect(esRutaComprobante(`${clinica}/qr/${id}.png`, clinica)).toBe(false);
    expect(esRutaComprobante(`${clinica}/comprobantes/../${id}.jpg`, clinica)).toBe(false);
    expect(esRutaComprobante(`${clinica}/comprobantes/${id}.svg`, clinica)).toBe(false);
  });
});

describe("qué se muestra y se copia", () => {
  it("copia la llave, el celular o el número; el QR no tiene dato", () => {
    expect(datoParaCopiar(cuenta({}))).toBe("1234567890");
    expect(datoParaCopiar(cuenta({ tipo: "llave_breb", llave: "@demo", numero_cuenta: null }))).toBe("@demo");
    expect(datoParaCopiar(cuenta({ tipo: "qr", numero_cuenta: null }))).toBeNull();
  });
  it("etiquetas y número legible", () => {
    expect(etiquetaDato(cuenta({}))).toBe("Cuenta de ahorros · Bancolombia");
    expect(etiquetaDato(cuenta({ tipo: "nequi", banco: null }))).toBe("Celular Nequi");
    expect(numeroLegible("1234567890")).toBe("1234 5678 90");
    expect(numeroLegible("@demo")).toBe("@demo");
  });
  it("las cuentas de un medio son las activas de ese medio, en orden", () => {
    const cs = [cuenta({ id: "a", nombre: "B", orden: 2 }), cuenta({ id: "b", nombre: "A", orden: 1 }), cuenta({ id: "c", activa: false }), cuenta({ id: "d", medio: "nequi", tipo: "nequi" })];
    expect(cuentasDelMedio(cs, "transferencia").map((c) => c.id)).toEqual(["b", "a"]);
  });
  it("QR y Bre-B solo se ofrecen si hay cuenta activa; el resto de medios no cambia", () => {
    const medios = [{ code: "efectivo" }, { code: "transferencia" }, { code: "qr" }, { code: "breb" }, { code: "nequi" }];
    expect(mediosVisibles(medios, []).map((m) => m.code)).toEqual(["efectivo", "transferencia", "nequi"]);
    expect(mediosVisibles(medios, [cuenta({ tipo: "qr", medio: "qr" })]).map((m) => m.code)).toEqual(["efectivo", "transferencia", "qr", "nequi"]);
    expect(mediosVisibles(medios, [cuenta({ tipo: "qr", medio: "qr", activa: false })]).map((m) => m.code)).toEqual(["efectivo", "transferencia", "nequi"]);
  });
});

describe("mensaje de WhatsApp con los datos de pago", () => {
  it("lleva valor, dato y titular; ningún enlace, ruta ni dato clínico", () => {
    const m = mensajeWhatsappPago({ clinica: "Clínica Demo", paciente: "Ana María Pérez", valor: 150000, cuenta: cuenta({ instrucciones: "Envía el comprobante por este chat" }) }) as string;
    expect(m).toContain("Hola, Ana.");
    expect(m).toContain("Valor: $ 150.000");
    expect(m).toContain("Cuenta de ahorros · Bancolombia: 1234567890");
    expect(m).toContain("A nombre de: Clínica Demo SAS");
    expect(m).toContain("Envía el comprobante por este chat");
    expect(m).not.toMatch(/https?:|supabase|storage|\/qr\//i);
    expect(m).not.toMatch(/Pérez/);
  });
  it("un QR no tiene dato que enviar: devuelve null (la imagen se muestra en pantalla)", () => {
    expect(mensajeWhatsappPago({ clinica: "C", paciente: "Ana", valor: 1000, cuenta: cuenta({ tipo: "qr", numero_cuenta: null }) })).toBeNull();
  });
});

describe("aviso de referencia repetida", () => {
  it("nombra el recibo y no bloquea", () => {
    expect(textoReferenciaRepetida({ recibo: 12 })).toContain("recibo N.º 12");
    expect(textoReferenciaRepetida({ recibo: 12, veces: 3 })).toContain("2 más");
    expect(textoReferenciaRepetida({ recibo: null })).toContain("otro pago");
  });
});
