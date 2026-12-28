// SOLO DESARROLLO LOCAL. Hace de Supabase para la demostración: reparte sesiones de prueba, pasa /rest a PostgREST
// y guarda archivos en memoria. No tiene ninguna seguridad real: nunca exponerlo a una red.
import { execFile } from "node:child_process";
import { createHmac, randomUUID, createHash } from "node:crypto";
import { createServer, request } from "node:http";

const PUERTO = 54321, REST = 54322, CLAVE = "clave-local-de-demostracion-sin-valor-real-000";
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
const firmar = (c) => { const t = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(c)}`; return `${t}.${createHmac("sha256", CLAVE).update(t).digest("base64url")}`; };
const ID = { duena: "de000000-0000-4000-8000-000000000001", doctor: "de000000-0000-4000-8000-000000000002", recepcion: "de000000-0000-4000-8000-000000000003", auxiliar: "de000000-0000-4000-8000-000000000004", administra: "de000000-0000-4000-8000-000000000005", plataforma: "de000000-0000-4000-8000-000000000009" };
const usuario = (id) => ({ id, aud: "authenticated", role: "authenticated", email: `${Object.keys(ID).find((k) => ID[k] === id)}@usuarios.pascaldent.pascalia.lat`, app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });
const archivos = new Map();
// Los archivos se registran en storage.objects con la sesión de quien sube: así se prueban las mismas reglas que en Supabase.
const registrar = (sub, bucket, nombre, bytes) => new Promise((si) => {
  const q = (t) => `'${String(t).replaceAll("'", "''")}'`;
  const p = execFile("su", ["postgres", "-c", "psql -v ON_ERROR_STOP=1 -q -d pascaldent_demo"], (e, _s, err) => si(e ? err : ""));
  p.stdin.end(`begin; set local role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub, role: "authenticated" }))}, true);
    insert into storage.objects (bucket_id, name, owner_id, metadata) values (${q(bucket)}, ${q(nombre)}, ${q(sub)}, ${q(JSON.stringify({ size: bytes }))}); commit;`);
});
const json = (res, s, o) => { res.writeHead(s, { "content-type": "application/json" }); res.end(o === undefined ? undefined : JSON.stringify(o)); };

createServer(async (req, res) => {
  res.setHeader("access-control-allow-origin", req.headers.origin ?? "*");
  res.setHeader("access-control-allow-headers", req.headers["access-control-request-headers"] ?? "*");
  res.setHeader("access-control-allow-methods", "*");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const u = new URL(req.url, "http://x");
  if (u.pathname.startsWith("/rest/v1/")) {
    const p = request({ port: REST, host: "127.0.0.1", method: req.method, path: req.url.slice(8), headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    p.on("error", () => json(res, 502, { message: "PostgREST no responde" }));
    return req.pipe(p);
  }
  const partes = []; for await (const c of req) partes.push(c);
  const cuerpo = Buffer.concat(partes);
  const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  let sub; try { sub = JSON.parse(Buffer.from(token.split(".")[1], "base64url")).sub; } catch { /* sin sesión */ }
  if (u.pathname === "/auth/v1/token") {
    const d = JSON.parse(cuerpo.toString() || "{}");
    const id = d.refresh_token ? d.refresh_token.slice(0, 36) : ID[(d.email ?? "").split("@")[0]];
    if (!id) return json(res, 400, { error_code: "invalid_credentials", msg: "Invalid login credentials" });
    const exp = Math.floor(Date.now() / 1000) + 86400;
    return json(res, 200, { access_token: firmar({ sub: id, role: "authenticated", aud: "authenticated", exp, session_id: randomUUID() }), token_type: "bearer", expires_in: 86400, expires_at: exp, refresh_token: `${id}-r`, user: usuario(id) });
  }
  if (u.pathname === "/auth/v1/user") return sub ? json(res, 200, usuario(sub)) : json(res, 401, { msg: "sin sesión" });
  if (u.pathname === "/auth/v1/logout") { res.writeHead(204); return res.end(); }
  const m = u.pathname.match(/^\/storage\/v1\/object\/(sign\/|authenticated\/)?(.+)$/);
  // El navegador envía los archivos dentro de un formulario: se guarda solo el archivo.
  let archivo = { cuerpo, tipo: req.headers["content-type"] };
  if (m && !m[1] && archivo.tipo?.startsWith("multipart/")) {
    const f = [...(await new Response(cuerpo, { headers: { "content-type": archivo.tipo } }).formData()).values()].find((x) => typeof x !== "string");
    if (f) archivo = { cuerpo: Buffer.from(await f.arrayBuffer()), tipo: f.type };
  }
  if (m && req.method === "POST" && !m[1] && m[2].startsWith("pascaldent-imagenes/")) {
    if (archivos.has(m[2])) return json(res, 400, { statusCode: "409", error: "Duplicate", message: "The resource already exists" });
    const [bucket, ...n] = m[2].split("/");
    const falla = await registrar(sub, bucket, n.join("/"), archivo.cuerpo.length);
    if (falla) return json(res, 400, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" });
  }
  if (m && req.method === "POST" && !m[1]) { archivos.set(m[2], archivo); return json(res, 200, { Key: m[2], Id: createHash("md5").update(m[2]).digest("hex") }); }
  if (m && req.method === "POST") return json(res, 200, (JSON.parse(cuerpo.toString()).paths ?? []).map((path) => ({ path, signedURL: `/object/${m[2]}/${path}?token=x`, error: null })));
  if (m) { const a = archivos.get(m[2]); if (!a) return json(res, 404, { message: "no existe" }); res.writeHead(200, { "content-type": a.tipo }); return res.end(a.cuerpo); }
  json(res, 404, { message: "no disponible en la demostración local" });
}).listen(PUERTO, "127.0.0.1", () => console.log(`Puerta de demostración en ${PUERTO}`));
