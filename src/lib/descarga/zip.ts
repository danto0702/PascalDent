import { strToU8, Zip, ZipDeflate, ZipPassThrough } from "fflate";

const TROZO = 8 * 1024 * 1024;

/** ZIP que se va guardando en trozos (Blob) mientras se arma: el navegador los puede pasar a disco y no se llena la memoria. */
export class ZipPorPartes {
  private partes: Blob[] = [];
  private pendiente: Uint8Array[] = [];
  private peso = 0;
  private usados = new Set<string>();
  private fallo: Error | null = null;
  bytes = 0;
  private zip = new Zip((e, d) => {
    if (e) { this.fallo = e; return; }
    this.pendiente.push(d);
    this.peso += d.length;
    this.bytes += d.length;
    if (this.peso >= TROZO) this.volcar();
  });

  private volcar() {
    this.partes.push(new Blob(this.pendiente as BlobPart[]));
    this.pendiente = [];
    this.peso = 0;
  }

  /** `yaComprimido`: PDF, imágenes y Excel entran tal cual. Si el nombre se repite, se numera. Devuelve el nombre que quedó. */
  agregar(ruta: string, contenido: Uint8Array | string, yaComprimido = false): string {
    let nombre = ruta;
    for (let i = 2; this.usados.has(nombre.toLowerCase()); i++) nombre = ruta.replace(/(\.[a-z0-9]+)$/i, ` (${i})$1`);
    this.usados.add(nombre.toLowerCase());
    const f = yaComprimido ? new ZipPassThrough(nombre) : new ZipDeflate(nombre, { level: 6 });
    this.zip.add(f);
    f.push(typeof contenido === "string" ? strToU8(contenido) : contenido, true);
    if (this.fallo) throw this.fallo;
    return nombre;
  }

  terminar(): Blob {
    this.zip.end();
    if (this.fallo) throw this.fallo;
    this.volcar();
    return new Blob(this.partes, { type: "application/zip" });
  }
}

/** Quita lo que Windows, Mac o el celular no aceptan en un nombre de archivo. */
export function nombreArchivo(t: string, max = 60): string {
  const limpio = t.normalize("NFC").replace(/[\u0000-\u001f\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, max).replace(/[. ]+$/, "");
  return !limpio || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(limpio) ? `_${limpio}` : limpio;
}
