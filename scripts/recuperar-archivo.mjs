#!/usr/bin/env node
// Abre una copia cifrada ya descargada de Railway (bucket copias-pascaldent). Funciona aunque Supabase no exista.
// Uso: PD_COPIA_CLAVE='…' node scripts/recuperar-archivo.mjs <copia.enc> <nombre completo en el bucket> <archivo de salida>
import { createDecipheriv, createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const [copia, nombre, salida] = process.argv.slice(2);
const clave = process.env.PD_COPIA_CLAVE?.trim();
if (!copia || !nombre || !salida || !clave) {
  console.error("Uso: PD_COPIA_CLAVE='…' node scripts/recuperar-archivo.mjs <copia.enc> <nombre completo en el bucket> <salida>");
  process.exit(2);
}
const b = readFileSync(copia);
if (b.subarray(0, 4).toString() !== "PDC1") { console.error("El archivo no es una copia de PascalDent."); process.exit(1); }
try {
  const d = createDecipheriv("aes-256-gcm", createHash("sha256").update(clave).digest(), b.subarray(4, 16));
  d.setAAD(Buffer.from(nombre));
  d.setAuthTag(b.subarray(-16));
  const datos = Buffer.concat([d.update(b.subarray(16, -16)), d.final()]);
  writeFileSync(salida, datos, { flag: "wx" });
  console.log(`Recuperado: ${salida} (${datos.length} bytes)`);
} catch (e) {
  console.error(e.code === "EEXIST" ? "El archivo de salida ya existe; usa otro nombre." : "No se pudo abrir: la clave o el nombre no corresponden, o la copia está dañada.");
  process.exit(1);
}
