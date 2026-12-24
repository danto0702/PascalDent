// Edge Function (Deno): crea usuarios, restablece contraseñas y desactiva cuentas de PascalDent.
// Solo la puede usar un super administrador (pascaldent.profiles.is_platform_admin = true).
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los inyecta la plataforma; no se escriben en el código.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsOrigin, parseUserRequest, usernameToEmail, type UserRequest } from "../_shared/usuarios.ts";

const CLAVE_DEBIL = "Esa contraseña es muy común y fácil de adivinar. Escribe otra o toca «Generar».";

const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false }, db: { schema: "pascaldent" } });

function respond(status: number, body: unknown, origin: string | null): Response {
  const headers: Record<string, string> = { "Content-Type": "application/json", Vary: "Origin" };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] = "authorization, x-client-info, apikey, content-type";
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers });
}

async function audit(row: { clinic_id: string | null; user_id: string; action: string; record_id: string; old_data?: unknown; new_data?: unknown }): Promise<void> {
  const { error } = await admin.from("audit_log").insert({ table_name: "profiles", old_data: null, new_data: null, ...row });
  if (error) console.error("audit_log", error.message);
}

async function handle(req: Request, origin: string | null): Promise<Response> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return respond(401, { error: "Falta la sesión. Vuelve a ingresar." }, origin);
  const { data: auth, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !auth.user) return respond(401, { error: "Tu sesión terminó. Vuelve a ingresar." }, origin);
  const callerId = auth.user.id;

  const { data: caller } = await admin.from("profiles").select("is_platform_admin").eq("user_id", callerId).maybeSingle();
  if (caller?.is_platform_admin !== true) return respond(403, { error: "No tienes permiso para administrar usuarios." }, origin);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return respond(400, { error: "La solicitud no es válida." }, origin);
  }
  const parsed = parseUserRequest(body);
  if (!parsed.ok) return respond(400, { error: parsed.error, field: parsed.field }, origin);
  const r: UserRequest = parsed.value;

  if (r.action === "crear") {
    let clinicId: string | null = null;
    if (!r.isPlatformAdmin) {
      const { data: clinic } = await admin.from("clinics").select("id").eq("id", r.clinicId).maybeSingle();
      if (!clinic) return respond(400, { error: "La clínica elegida no existe.", field: "clinicId" }, origin);
      const { data: role } = await admin.from("roles").select("id, clinic_id").eq("id", r.roleId).maybeSingle();
      if (!role || (role.clinic_id !== null && role.clinic_id !== r.clinicId)) return respond(400, { error: "El rol elegido no es válido para esa clínica.", field: "roleId" }, origin);
      clinicId = r.clinicId;
    }
    const { data: taken } = await admin.from("profiles").select("user_id").eq("username", r.username).maybeSingle();
    if (taken) return respond(409, { error: "Ese usuario ya existe. Prueba con otro.", field: "username" }, origin);

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: usernameToEmail(r.username),
      password: r.password,
      email_confirm: true,
      user_metadata: { full_name: r.fullName },
    });
    if (createErr || !created.user) {
      if (createErr?.code === "weak_password") return respond(400, { error: CLAVE_DEBIL, field: "password" }, origin);
      const dup = createErr?.code === "email_exists" || /already|registered/i.test(createErr?.message ?? "");
      return respond(dup ? 409 : 400, { error: dup ? "Ese usuario ya existe. Prueba con otro." : "No pudimos crear la cuenta. Revisa los datos e inténtalo de nuevo.", field: dup ? "username" : undefined }, origin);
    }
    const userId = created.user.id;
    const { error: insErr } = await admin.from("profiles").insert({
      user_id: userId,
      clinic_id: clinicId,
      role_id: r.isPlatformAdmin ? null : r.roleId,
      is_platform_admin: r.isPlatformAdmin,
      full_name: r.fullName,
      username: r.username,
    });
    if (insErr) {
      await admin.auth.admin.deleteUser(userId); // sin perfil no queda cuenta huérfana
      return respond(500, { error: "No pudimos guardar el perfil, así que no se creó la cuenta. Inténtalo de nuevo." }, origin);
    }
    await audit({ clinic_id: clinicId, user_id: callerId, action: "usuario.crear", record_id: userId, new_data: { username: r.username, full_name: r.fullName, is_platform_admin: r.isPlatformAdmin, role_id: r.isPlatformAdmin ? null : r.roleId } });
    return respond(200, { ok: true, userId, username: r.username }, origin);
  }

  const { data: target } = await admin.from("profiles").select("user_id, clinic_id, username").eq("user_id", r.userId).maybeSingle();
  if (!target) return respond(404, { error: "No encontramos ese usuario." }, origin);

  if (r.action === "restablecer") {
    const { error } = await admin.auth.admin.updateUserById(r.userId, { password: r.password });
    if (error?.code === "weak_password") return respond(400, { error: CLAVE_DEBIL, field: "password" }, origin);
    if (error) return respond(400, { error: "No pudimos cambiar la contraseña. Revisa que sea distinta y válida." }, origin);
    await audit({ clinic_id: target.clinic_id, user_id: callerId, action: "usuario.restablecer_contrasena", record_id: r.userId, new_data: { username: target.username } });
    return respond(200, { ok: true }, origin);
  }

  // desactivar
  if (r.userId === callerId) return respond(400, { error: "No puedes desactivar tu propia cuenta." }, origin);
  const { error } = await admin.auth.admin.updateUserById(r.userId, { ban_duration: "876000h" });
  if (error) return respond(400, { error: "No pudimos desactivar la cuenta. Inténtalo de nuevo." }, origin);
  await audit({ clinic_id: target.clinic_id, user_id: callerId, action: "usuario.desactivar", record_id: r.userId, new_data: { username: target.username } });
  return respond(200, { ok: true }, origin);
}

Deno.serve(async (req: Request) => {
  const requestOrigin = req.headers.get("Origin");
  const origin = corsOrigin(requestOrigin);
  if (requestOrigin && !origin) return respond(403, { error: "Origen no permitido." }, null);
  if (req.method === "OPTIONS") return respond(204, null, origin);
  if (req.method !== "POST") return respond(405, { error: "Método no permitido." }, origin);
  try {
    return await handle(req, origin);
  } catch (e) {
    console.error("pascaldent-usuarios", e instanceof Error ? e.message : e);
    return respond(500, { error: "Ocurrió un error inesperado. Inténtalo de nuevo." }, origin);
  }
});
