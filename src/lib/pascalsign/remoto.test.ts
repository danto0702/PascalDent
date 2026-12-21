import { describe, expect, it } from "vitest";
import { abrir, cancelarEnvio, configPascalSign, cifrarDocumento, crearEnvio, descifrarDocumento, enlaceDeFirma, ErrorPascalSign, estadoEnvio, sellar, traerFirmado } from "./remoto";
import { sha256Bytes } from "./pdf";

const cfg = { apiUrl: "https://ejemplo.supabase.co/functions/v1/pascalpdf-firma", integracionKey: "i".repeat(48), claveLocal: "k".repeat(40), sitio: "https://pascalia.lat" };

function respuesta(cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });
}

describe("configuración de PascalSign", () => {
  it("sin variables o con valores flojos, la firma a distancia queda apagada", () => {
    expect(configPascalSign({})).toBeNull();
    expect(configPascalSign({ PASCALSIGN_API_URL: "http://inseguro", PASCALSIGN_INTEGRACION_KEY: "i".repeat(48), PASCALSIGN_CLAVE_LOCAL: "k".repeat(40) })).toBeNull();
    expect(configPascalSign({ PASCALSIGN_API_URL: cfg.apiUrl, PASCALSIGN_INTEGRACION_KEY: "corta", PASCALSIGN_CLAVE_LOCAL: "k".repeat(40) })).toBeNull();
    expect(configPascalSign({ PASCALSIGN_API_URL: cfg.apiUrl, PASCALSIGN_INTEGRACION_KEY: "i".repeat(48), PASCALSIGN_CLAVE_LOCAL: "corta" })).toBeNull();
  });
  it("con todo configurado se activa y el sitio por defecto es pascalia.lat", () => {
    const c = configPascalSign({ PASCALSIGN_API_URL: cfg.apiUrl, PASCALSIGN_INTEGRACION_KEY: cfg.integracionKey, PASCALSIGN_CLAVE_LOCAL: cfg.claveLocal });
    expect(c).toMatchObject({ apiUrl: cfg.apiUrl, sitio: "https://pascalia.lat" });
  });
});

describe("cifrado compatible con PascalSign", () => {
  it("cifra y descifra (iv 12 + cifrado + etiqueta 16) y detecta clave equivocada o archivo alterado", () => {
    const pdf = new TextEncoder().encode("%PDF-1.7 contenido de prueba");
    const { paquete, clave } = cifrarDocumento(pdf);
    expect(paquete.length).toBe(12 + pdf.length + 16);
    expect(Buffer.from(descifrarDocumento(paquete, clave)).toString()).toBe("%PDF-1.7 contenido de prueba");
    expect(() => descifrarDocumento(paquete, cifrarDocumento(pdf).clave)).toThrow(ErrorPascalSign);
    const roto = new Uint8Array(paquete); roto[20] ^= 1;
    expect(() => descifrarDocumento(roto, clave)).toThrow(ErrorPascalSign);
  });
  it("compatible con WebCrypto (lo que usa el navegador de PascalSign)", async () => {
    const pdf = new TextEncoder().encode("%PDF-1.7 hola");
    const { paquete, clave } = cifrarDocumento(pdf);
    const k = await crypto.subtle.importKey("raw", Buffer.from(clave, "base64url"), "AES-GCM", false, ["decrypt"]);
    const claro = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(paquete.subarray(0, 12)) }, k, new Uint8Array(paquete.subarray(12))));
    expect(Buffer.from(claro).toString()).toBe("%PDF-1.7 hola");
  });
  it("los secretos del envío se guardan sellados y solo se abren con la misma clave local", () => {
    const s = sellar("clave-secreta", cfg.claveLocal);
    expect(s).not.toContain("clave-secreta");
    expect(abrir(s, cfg.claveLocal)).toBe("clave-secreta");
    expect(() => abrir(s, "x".repeat(40))).toThrow(ErrorPascalSign);
    expect(sellar("clave-secreta", cfg.claveLocal)).not.toBe(s);
  });
});

describe("API pascalpdf-firma", () => {
  it("crea la solicitud, sube el PDF cifrado y devuelve el enlace con la clave después del #", async () => {
    const pdf = new TextEncoder().encode("%PDF-1.7 consentimiento");
    const llamadas: Array<{ url: string; metodo?: string; cuerpo?: unknown; cabeceras?: Record<string, string> }> = [];
    const f = (async (url: string, init?: RequestInit) => {
      llamadas.push({ url, metodo: init?.method, cabeceras: init?.headers as Record<string, string>, cuerpo: init?.method === "POST" ? JSON.parse(String(init.body)) : init?.body });
      if (init?.method === "PUT") return new Response("", { status: 200 });
      return respuesta({ ok: true, id: "11111111-1111-4111-8111-111111111111", token_remitente: "tok", vence_en: "2026-12-28T00:00:00Z", subida: "https://almacen.test/subida" });
    }) as unknown as typeof fetch;
    const e = await crearEnvio(cfg, { pdf, nombreDocumento: "x.pdf", remitenteNombre: "Clínica K", firmanteNombre: "Ana", firmanteCorreo: "ANA@Ejemplo.com", campos: [{ pagina: 0, x: 0.1, y: 0.8, w: 0.4, h: 0.1 }], clinicId: "clinica-123" }, f);
    expect(llamadas[0].cuerpo).toMatchObject({ accion: "crear", tenant_id: "clinica-123", firmante_correo: "ana@ejemplo.com", documento_hash: sha256Bytes(pdf), documento_tipo: "Autorización" });
    expect(llamadas[1].metodo).toBe("PUT");
    expect((llamadas[1].cuerpo as Buffer).length).toBe(12 + pdf.length + 16);
    expect(e.enlaceFirma).toBe(enlaceDeFirma(cfg, e.pascalsignId, e.clave));
    expect(e.enlaceFirma).toMatch(/^https:\/\/pascalia\.lat\/PascalPDF_Studio\/firmar\/#s=11111111-1111-4111-8111-111111111111\.[A-Za-z0-9_-]{43}$/);
    // La llave de integración va solo en el encabezado de «crear»: ni en el cuerpo, ni en el enlace, ni en la subida.
    expect(llamadas[0].cabeceras?.["x-pascalpdf-integracion"]).toBe(cfg.integracionKey);
    expect(JSON.stringify(llamadas[0].cuerpo)).not.toContain(cfg.integracionKey);
    expect(llamadas[1].cabeceras?.["x-pascalpdf-integracion"]).toBeUndefined();
    expect(e.enlaceFirma).not.toContain(cfg.integracionKey);
  });

  it("traduce los errores: credenciales, plan y fallas de red", async () => {
    const f = (status: number, error: string) => (async () => respuesta({ ok: false, error }, status)) as unknown as typeof fetch;
    const base = { pdf: new Uint8Array([1]), nombreDocumento: "x.pdf", remitenteNombre: "C", firmanteNombre: "A", firmanteCorreo: "a@b.co", campos: [], clinicId: "c1" };
    await expect(crearEnvio(cfg, base, f(401, "Sesión no válida"))).rejects.toThrow(/rechazó las credenciales/);
    await expect(crearEnvio(cfg, base, f(402, "Tu plan venció."))).rejects.toThrow(/Tu plan venció/);
    const conCodigo = (status: number, codigo: string) => (async () => respuesta({ ok: false, error: "x", codigo }, status)) as unknown as typeof fetch;
    await expect(crearEnvio(cfg, base, conCodigo(402, "cupo_agotado"))).rejects.toThrow(/cupo mensual de firmas a distancia de PascalDent/);
    await expect(crearEnvio(cfg, base, conCodigo(402, "cupo_clinica_agotado"))).rejects.toThrow(/Esta clínica alcanzó su cupo mensual/);
    await expect(crearEnvio(cfg, base, conCodigo(403, "integracion_inactiva"))).rejects.toThrow(/desactivada/);
    await expect(crearEnvio(cfg, base, (async () => { throw new Error("red"); }) as unknown as typeof fetch)).rejects.toThrow(/No pudimos comunicarnos/);
  });

  it("estado y traída del firmado: descifra y exige que el SHA-256 coincida con el registrado", async () => {
    const firmado = new TextEncoder().encode("%PDF-1.7 firmado");
    const { paquete, clave } = cifrarDocumento(firmado);
    const hash = sha256Bytes(firmado);
    const f = (async (url: string) => (url === "https://almacen.test/bajar" ? new Response(Buffer.from(paquete)) : respuesta({ ok: true, estado: "firmada", verificado_en: "2026-12-21T10:00:00Z", firmado_en: "2026-12-21T10:05:00Z", firmado_hash: hash, firmante_correo: "ana@ejemplo.com", descarga: "https://almacen.test/bajar" }))) as unknown as typeof fetch;
    const est = await estadoEnvio(cfg, "id", "tok", f);
    expect(est).toMatchObject({ estado: "firmada", firmadoHash: hash });
    const r = await traerFirmado(est, clave, f);
    expect(r.sha256).toBe(hash);
    await expect(traerFirmado({ ...est, firmadoHash: "0".repeat(64) }, clave, f)).rejects.toThrow(/no coincide/);
    await expect(traerFirmado({ ...est, descarga: null }, clave, f)).rejects.toThrow(/ya no está disponible/);
  });

  it("estado desconocido y cancelar", async () => {
    await expect(estadoEnvio(cfg, "id", "tok", (async () => respuesta({ ok: true, estado: "rara" })) as unknown as typeof fetch)).rejects.toThrow(/desconocido/);
    let visto: unknown;
    await cancelarEnvio(cfg, "id", "tok", (async (_u: string, init?: RequestInit) => { visto = JSON.parse(String(init?.body)); return respuesta({ ok: true }); }) as unknown as typeof fetch);
    expect(visto).toEqual({ accion: "cancelar", id: "id", token_remitente: "tok" });
  });
});
