// Dibuja los íconos de la aplicación desde public/brand/logo.svg: fondo amarillo, «Pascal» blanco y «Dent» azul.
// Uso: node scripts/marca/iconos.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const sharp = createRequire(import.meta.url)("sharp");
const trazos = readFileSync("public/brand/logo.svg", "utf8").replace(/^<svg[^>]*>|<\/svg>\s*$/g, "").replace("#ffc700", "#ffffff");

/** `ancho`: parte del ícono que ocupa el logotipo. `firma`: con «by PascalIA» (en la pestaña del navegador no se alcanza a leer). */
const icono = (lado, { ancho = 0.86, firma = true } = {}) => {
  const alto = firma ? 484 : 429, total = 1702 / ancho;
  const marca = firma ? trazos : trazos.replace(/<path id="by"[^>]*>/, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${lado}" height="${lado}" viewBox="0 0 ${total} ${total}"><path fill="#ffc700" d="M0 0h${total}v${total}H0z"/><g transform="translate(${(total - 1702) / 2} ${(total - alto) / 2})">${marca}</g></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
};

writeFileSync("public/icon-192.png", await icono(192));
writeFileSync("public/icon-512.png", await icono(512));
// Android recorta este en círculo: el logotipo queda dentro de la zona segura (80 % del centro).
writeFileSync("public/icon-maskable-512.png", await icono(512, { ancho: 0.74 }));
writeFileSync("src/app/apple-icon.png", await icono(180));

// favicon.ico: varios PNG dentro de un mismo archivo.
const lados = [16, 32, 48], pngs = await Promise.all(lados.map((l) => icono(l, { ancho: 0.96, firma: false })));
const cab = Buffer.alloc(6 + 16 * lados.length);
cab.writeUInt16LE(1, 2); cab.writeUInt16LE(lados.length, 4);
let desde = cab.length;
lados.forEach((l, i) => {
  const o = 6 + 16 * i;
  cab.writeUInt8(l, o); cab.writeUInt8(l, o + 1); cab.writeUInt16LE(1, o + 4); cab.writeUInt16LE(32, o + 6); cab.writeUInt32LE(pngs[i].length, o + 8); cab.writeUInt32LE(desde, o + 12);
  desde += pngs[i].length;
});
writeFileSync("src/app/favicon.ico", Buffer.concat([cab, ...pngs]));
