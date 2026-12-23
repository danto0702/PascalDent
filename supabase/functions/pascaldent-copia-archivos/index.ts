// Edge Function (Deno): copia cifrada de los archivos de PascalDent a un almacenamiento fuera de Supabase.
// La llama n8n cada noche. No pide sesión porque no recibe datos ni los devuelve: solo responde el estado, y la base
// (start_backup_run) impide que corra más de una vez cada 10 minutos. Nunca borra copias.
// Secretos (Edge Functions > Secrets): PD_COPIA_ENDPOINT, PD_COPIA_BUCKET, PD_COPIA_ACCESS_KEY, PD_COPIA_SECRET_KEY, PD_COPIA_CLAVE.
import { createClient } from "npm:@supabase/supabase-js@2";
import { AwsClient } from "npm:aws4fetch@1.0.20";
import { abrirClave, cifrar, descifrar, direccionCopia, nombreCopia, sha256 } from "../_shared/copia.ts";

const LOTE = 200;
const MS_MAX = 90_000;
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false }, db: { schema: "pascaldent" } });

const responder = (status: number, estado: string) => new Response(JSON.stringify({ ok: status === 200, estado }), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function copiar(limite: number): Promise<{ copiados: number; faltan: number }> {
  const s = (n: string) => Deno.env.get(n)?.trim() || (() => { throw new Error(`falta ${n}`); })();
  const endpoint = s("PD_COPIA_ENDPOINT"), bucket = s("PD_COPIA_BUCKET");
  const s3 = new AwsClient({ accessKeyId: s("PD_COPIA_ACCESS_KEY"), secretAccessKey: s("PD_COPIA_SECRET_KEY"), service: "s3", region: "auto", retries: 2 });
  const { clave, huella } = await abrirClave(s("PD_COPIA_CLAVE"));

  // Una clave distinta dejaría copias que se abren con claves diferentes: mejor parar y avisar.
  const previa = await admin.from("file_backups").select("clave_huella").neq("clave_huella", huella).limit(1);
  if (previa.error) throw new Error(`registro: ${previa.error.message}`);
  if (previa.data.length) throw new Error("la clave de cifrado cambió");

  const pend = await admin.rpc("pending_file_backups", { p_limit: LOTE });
  if (pend.error) throw new Error(`pendientes: ${pend.error.message}`);
  const lista = pend.data as Array<{ object_id: string; bucket_id: string; name: string; faltan: number }>;
  let copiados = 0;
  for (const o of lista) {
    if (Date.now() > limite) break;
    const orig = await admin.storage.from(o.bucket_id).download(o.name);
    if (orig.error) throw new Error(`leer ${o.object_id}: ${orig.error.message}`);
    const datos = new Uint8Array(await orig.data.arrayBuffer());
    const nombre = nombreCopia(o.bucket_id, o.name, o.object_id);
    const r = await s3.fetch(direccionCopia(endpoint, bucket, nombre), { method: "PUT", body: await cifrar(clave, nombre, datos), headers: { "Content-Type": "application/octet-stream" }, signal: AbortSignal.timeout(20_000) });
    await r.body?.cancel();
    if (!r.ok) throw new Error(`guardar ${o.object_id}: ${r.status}`);
    const reg = await admin.from("file_backups").insert({ object_id: o.object_id, bucket_id: o.bucket_id, name: o.name, copia_key: nombre, bytes: datos.length, sha256: await sha256(datos), clave_huella: huella });
    if (reg.error) throw new Error(`registrar ${o.object_id}: ${reg.error.message}`);
    copiados++;
  }

  // Comprobación real: vuelve a abrir las 5 copias que llevan más tiempo sin revisarse y las compara con su huella original.
  const rev = await admin.from("file_backups").select("object_id, copia_key, sha256").order("verificado_en", { ascending: true, nullsFirst: true }).limit(5);
  if (rev.error) throw new Error(`revisar: ${rev.error.message}`);
  for (const f of rev.data) {
    const r = await s3.fetch(direccionCopia(endpoint, bucket, f.copia_key), { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) { await r.body?.cancel(); throw new Error(`abrir copia ${f.object_id}: ${r.status}`); }
    if (await sha256(await descifrar(clave, f.copia_key, new Uint8Array(await r.arrayBuffer()))) !== f.sha256) throw new Error(`la copia ${f.object_id} no coincide`);
    const u = await admin.from("file_backups").update({ verificado_en: new Date().toISOString() }).eq("object_id", f.object_id);
    if (u.error) throw new Error(`marcar revisión: ${u.error.message}`);
  }
  return { copiados, faltan: (lista[0]?.faltan ?? 0) - copiados };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return responder(405, "metodo");
  const run = await admin.rpc("start_backup_run");
  if (run.error) { console.error("start_backup_run", run.error.message); return responder(500, "falla"); }
  if (!run.data) return responder(429, "reciente");
  let fin: { estado: string; copiados?: number; faltan?: number; detalle?: string };
  try {
    const r = await copiar(Date.now() + MS_MAX);
    fin = { estado: r.faltan > 0 ? "pendiente" : "completa", ...r };
  } catch (e) {
    const detalle = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    console.error("copia", detalle);
    fin = { estado: "falla", detalle };
  }
  const { error } = await admin.from("backup_runs").update({ ...fin, fin: new Date().toISOString() }).eq("id", run.data);
  if (error) console.error("backup_runs", error.message);
  return responder(fin.estado === "falla" ? 500 : 200, fin.estado);
});
