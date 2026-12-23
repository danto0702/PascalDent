// Toma las imágenes de las guías y del recorrido con la clínica FICTICIA local (ver LEEME.md). Escribe public/ayuda/*.webp y
// src/lib/ayuda/capturas.json (tamaño y zona que se señala, en porcentaje). Uso: node scripts/demo/capturas.mjs [id…]
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT ?? "playwright");
const sharp = require("sharp");
const U = process.env.DEMO_URL ?? "http://localhost:3125", PAC = (n) => `de200000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const manana = () => new Date(Date.now() + 864e5).toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
const ficha = (n, t) => (p) => p.goto(`${U}/pacientes/${PAC(n)}?pestana=${t}`);
const firmar = async (p) => {
  const c = p.locator("canvas").first(); await c.scrollIntoViewIfNeeded(); const b = await c.boundingBox();
  const pt = Array.from({ length: 90 }, (_, i) => { const t = i / 89, a = t * Math.PI * 9; return [.24 + t * .5 + Math.sin(a) * .035, .52 - Math.cos(a) * .2 * (1 - t * .75)]; });
  await p.mouse.move(b.x + b.width * pt[0][0], b.y + b.height * pt[0][1]); await p.mouse.down();
  for (const [x, y] of pt) await p.mouse.move(b.x + b.width * x, b.y + b.height * y, { steps: 2 });
  await p.mouse.up();
};
const nuevaCita = async (p) => { await p.goto(`${U}/agenda`); await p.click("button:has-text('Nueva cita')"); await p.getByPlaceholder("Nombre, cédula o celular").fill("nubia"); };
const elegir = async (p) => { await nuevaCita(p); await p.locator("[role=dialog] button:has-text('Nubia')").first().click(); };
const abono = async (p) => { await ficha(1, "cuenta")(p); await p.click("button:has-text('Recibir abono')"); await p.fill("#ab-valor", "300000"); };

// id: [usuario, preparación, zona que se señala]
const T = {
  inicio: ["duena", (p) => p.goto(`${U}/inicio`), (p) => p.locator("section[aria-labelledby=at-t]")],
  agenda: ["recepcion", (p) => p.goto(`${U}/agenda`), (p) => p.locator("button:has-text('Nueva cita')")],
  "cita-paciente": ["recepcion", nuevaCita, (p) => p.locator("[role=dialog] button:has-text('Nubia')").first()],
  "cita-hora": ["recepcion", async (p) => { await elegir(p); await p.locator("[role=dialog] input[type=time]").fill("13:15"); }, (p) => p.locator("[role=dialog] button:has-text('Agendar cita')")],
  "cita-abrir": ["recepcion", (p) => p.goto(`${U}/agenda`), (p) => p.locator("main button:has-text('Hernando Suárez Vega'), main [role=button]:has-text('Hernando Suárez Vega')").first()],
  "cita-llego": ["recepcion", async (p) => { await p.goto(`${U}/agenda`); await p.click("text=Hernando Suárez Vega"); }, (p) => p.locator("[role=dialog] button:has-text('Llegó')")],
  "cita-whatsapp": ["recepcion", async (p) => { await p.goto(`${U}/agenda?fecha=${manana()}`); await p.click("text=Felipe Amaya Cruz"); }, (p) => p.locator("[role=dialog] a:has-text('WhatsApp')")],
  "paciente-nuevo": ["recepcion", (p) => p.goto(`${U}/pacientes`), (p) => p.locator("a:has-text('Nuevo paciente')")],
  "paciente-datos": ["recepcion", async (p) => { await p.goto(`${U}/pacientes/nuevo`); await p.getByLabel("Número de documento").fill("1000000050"); await p.getByLabel(/^Nombres/).fill("Andrea"); await p.getByLabel(/^Apellidos/).fill("Moreno Silva"); await p.getByLabel(/Teléfono móvil/).fill("3000000050"); }, (p) => p.getByLabel(/^Nombres/)],
  "paciente-ficha": ["recepcion", ficha(1, "resumen"), (p) => p.locator("[role=tablist]").first()],
  anamnesis: ["doctor", ficha(1, "historia"), (p) => p.locator("xpath=(//main//*[normalize-space(text())='Alertas médicas'])[1]/ancestor::*[contains(@class,'border')][1]")],
  odontograma: ["doctor", async (p) => { await ficha(1, "historia")(p); await p.click("button:text-is('Odontograma')"); }, (p) => p.locator("#panel-historia svg[class*=touch], #panel-historia svg:has([role=button])").first()],
  diente: ["doctor", async (p) => { await ficha(1, "historia")(p); await p.click("button:text-is('Odontograma')"); await p.locator("#panel-historia svg [role=button]").nth(18).click(); await p.click("button:text-is('Caries')"); }, (p) => p.locator("button:has-text('Guardar en la historia')")],
  evolucion: ["doctor", async (p) => { await ficha(1, "historia")(p); await p.click("button:text-is('Evoluciones')"); await p.click("button:has-text('Nueva evolución')"); const t = p.locator("#panel-historia textarea"); await t.nth(0).fill("Dolor leve al frío."); await t.nth(1).fill("Caries en 24, sin dolor a la percusión."); }, (p) => p.locator("#panel-historia textarea").first()],
  "presupuesto-servicio": ["doctor", async (p) => { await ficha(2, "presupuestos")(p); await p.click("button:has-text('Nuevo presupuesto')"); await p.fill("#sl-buscar", "resina"); }, (p) => p.locator("#sl-buscar")],
  "presupuesto-aceptar": ["doctor", async (p) => { await ficha(7, "presupuestos")(p); await p.click("text=Presupuesto N.º"); }, (p) => p.locator("button:has-text('Aceptar con el paciente')")],
  "presupuesto-firma": ["doctor", async (p) => { await ficha(7, "presupuestos")(p); await p.click("text=Presupuesto N.º"); await p.click("button:has-text('Aceptar con el paciente')"); await firmar(p); }, (p) => p.locator("canvas").first()],
  cuenta: ["recepcion", ficha(1, "cuenta"), (p) => p.locator("button:has-text('Recibir abono')")],
  "abono-medios": ["recepcion", abono, (p) => p.locator("#ab-valor")],
  "abono-guardar": ["recepcion", abono, (p) => p.locator("button:has-text('Guardar abono')")],
  recibo: ["recepcion", async (p) => { await ficha(1, "cuenta")(p); await p.locator("a:has-text('Ver e imprimir recibo')").first().evaluate((a) => a.removeAttribute("target")); await p.locator("a:has-text('Ver e imprimir recibo')").first().click(); await p.waitForURL(/recibos/); }, (p) => p.locator("main button:has-text('Imprimir')")],
  "consentimiento-boton": ["recepcion", ficha(1, "consentimientos"), (p) => p.locator("button:has-text('Firmar un consentimiento')")],
  "consentimiento-firma": ["recepcion", async (p) => { await ficha(1, "consentimientos")(p); await p.click("button:has-text('Firmar un consentimiento')"); await p.selectOption("#rec-plantilla", { index: 1 }); await p.selectOption("#rec-profesional", { index: 1 }); await p.locator("#panel-consentimientos input[type=checkbox]").first().check(); await firmar(p); }, (p) => p.locator("canvas").first()],
  "caja-cerrar": ["recepcion", (p) => p.goto(`${U}/caja`), (p) => p.locator("button:has-text('Cerrar caja')")],
  "caja-conteo": ["recepcion", async (p) => { await p.goto(`${U}/caja`); await p.click("button:has-text('Cerrar caja')"); await p.fill("#ci-v", "420000"); }, (p) => p.locator("#ci-v")],
  "caja-verificar": ["duena", (p) => p.goto(`${U}/caja?pestana=verificar`), (p) => p.locator("main button:has-text('llegó'), main button:has-text('Verificar'), main button:has-text('erific')").last()],
  reportes: ["duena", (p) => p.goto(`${U}/reportes`), (p) => p.locator("main dl").first()],
};
const DISP = { m: { width: 390, height: 780, dsf: 2 }, d: { width: 1200, height: 750, dsf: 1.5 } };
const SALIDA = "src/lib/ayuda/capturas.json";
const datos = existsSync(SALIDA) ? JSON.parse(readFileSync(SALIDA, "utf8")) : {};
mkdirSync("public/ayuda", { recursive: true }); mkdirSync("src/lib/ayuda", { recursive: true });
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(T);
const b = await chromium.launch({ env: { ...process.env, LANGUAGE: "es_CO", LANG: "es_CO.UTF-8" }, args: ["--lang=es-CO"] }); let fallas = 0;
await Promise.all(Object.entries(DISP).flatMap(([d, v]) => ["duena", "doctor", "recepcion"].map(async (quien) => {
  const mios = ids.filter((i) => T[i][0] === quien); if (!mios.length) return;
  const c = await b.newContext({ viewport: { width: v.width, height: v.height }, deviceScaleFactor: v.dsf, locale: "es-CO", timezoneId: "America/Bogota", reducedMotion: "reduce" });
  await c.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = "nextjs-portal{display:none!important}*{caret-color:transparent!important}"; document.head.append(s); }));
  const p = await c.newPage(); p.setDefaultTimeout(12000);
  await p.goto(`${U}/login`); await p.waitForTimeout(1500); await p.fill("input[autocomplete=username]", quien); await p.fill("input[type=password]", "demo-demo"); await p.click("button[type=submit]"); await p.waitForURL(/inicio/);
  const cookies = p.locator("button:has-text('Entendido')"); if (await cookies.count()) await cookies.first().click();
  for (const id of mios) try {
    await T[id][1](p); const z = T[id][2](p); await z.waitFor(); await p.waitForTimeout(500);
    await z.evaluate((e) => { const r = e.getBoundingClientRect(); if (r.top < 80 || r.bottom > innerHeight - 90) e.scrollIntoView({ block: "center" }); }); await p.waitForTimeout(250);
    const r = await z.boundingBox(), pct = (x, t) => Math.round((x / t) * 1000) / 10, m = 6;
    const x0 = Math.max(4, r.x - m), y0 = Math.max(4, r.y - m), x1 = Math.min(v.width - 4, r.x + r.width + m), y1 = Math.min(v.height - 4, r.y + r.height + m);
    await sharp(await p.screenshot()).webp({ quality: 80 }).toFile(`public/ayuda/${id}-${d}.webp`);
    (datos[id] ??= {})[d] = [pct(x0, v.width), pct(y0, v.height), pct(x1 - x0, v.width), pct(y1 - y0, v.height)];
  } catch (e) { fallas++; console.error(`${id} (${d}):`, e.message.split("\n")[0]); }
  await c.close();
})));
await b.close();
writeFileSync(SALIDA, JSON.stringify(Object.fromEntries(Object.keys(T).filter((k) => datos[k]).map((k) => [k, datos[k]])), null, 1) + "\n");
console.log(`${ids.length} capturas, ${fallas} fallas`); process.exit(fallas ? 1 : 0);
