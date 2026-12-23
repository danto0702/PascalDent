// Cifrado de las copias (AES-256-GCM). Lo usan la Edge Function y scripts/recuperar-archivo.mjs (que repite el formato).
// Formato: "PDC1" (4 bytes) + iv (12 bytes) + texto cifrado con su sello. El nombre de la copia va autenticado:
// una copia cambiada de lugar o alterada no abre.
const MARCA = new TextEncoder().encode("PDC1");
type Bytes = Uint8Array<ArrayBuffer>;

export function hex(b: ArrayBuffer | Bytes): string {
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
}

export async function sha256(b: Bytes): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", b));
}

/** La huella permite notar que la clave cambió sin revelar nada de ella. */
export async function abrirClave(texto: string): Promise<{ clave: CryptoKey; huella: string }> {
  const limpio = texto.trim();
  if (limpio.length < 32) throw new Error("clave_corta");
  const cruda = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(limpio));
  const clave = await crypto.subtle.importKey("raw", cruda, "AES-GCM", false, ["encrypt", "decrypt"]);
  return { clave, huella: hex(await crypto.subtle.digest("SHA-256", cruda)).slice(0, 16) };
}

export async function cifrar(clave: CryptoKey, nombre: string, datos: Bytes): Promise<Bytes> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(nombre) }, clave, datos));
  const r = new Uint8Array(16 + c.length);
  r.set(MARCA, 0);
  r.set(iv, 4);
  r.set(c, 16);
  return r;
}

export async function descifrar(clave: CryptoKey, nombre: string, copia: Bytes): Promise<Bytes> {
  if (copia.length < 32 || MARCA.some((x, i) => copia[i] !== x)) throw new Error("copia_no_valida");
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: copia.slice(4, 16), additionalData: new TextEncoder().encode(nombre) }, clave, copia.slice(16)));
}

/** Dirección de la copia: lleva el id del original, así un archivo nuevo con el mismo nombre no pisa el anterior. */
export function nombreCopia(bucket: string, name: string, id: string): string {
  return `${bucket}/${name}/${id}.enc`;
}

export function direccionCopia(endpoint: string, bucket: string, nombre: string): string {
  const u = new URL(endpoint.includes("://") ? endpoint : `https://${endpoint}`);
  if (u.protocol !== "https:") throw new Error("endpoint_no_valido");
  return `https://${bucket}.${u.host}/${nombre.split("/").map(encodeURIComponent).join("/")}`;
}
