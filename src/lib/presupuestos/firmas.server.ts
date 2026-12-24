import "server-only";
import { createHash } from "node:crypto";
import type { ContextoPresupuestos } from "./data.server";
import { esModoFirma, type FirmaGuardada, type ModoFirma } from "./firmas";

const BUCKET = "pascaldent-presupuestos";

export async function cargarFirmas(ctx: ContextoPresupuestos): Promise<{ modo: ModoFirma; firmas: FirmaGuardada[] }> {
  const [f, m] = await Promise.all([
    ctx.supabase.from("budget_signatures").select("id, professional_id, nombre, cargo, path, sha256, created_at, retirada_en").order("created_at", { ascending: false }).limit(1000),
    ctx.supabase.from("budget_signature_settings").select("modo").maybeSingle(),
  ]);
  return { modo: esModoFirma(m.data?.modo) ? m.data.modo : "profesional", firmas: (f.data ?? []) as FirmaGuardada[] };
}

export interface FirmaCargada extends FirmaGuardada { png: Uint8Array; dataUrl: string }

/** Baja la imagen y comprueba que sea la misma que se guardó. */
export async function bajarFirma(ctx: ContextoPresupuestos, f: FirmaGuardada | null): Promise<FirmaCargada | null> {
  if (!f) return null;
  const { data } = await ctx.supabase.storage.from(BUCKET).download(f.path);
  if (!data) return null;
  const png = new Uint8Array(await data.arrayBuffer());
  if (createHash("sha256").update(png).digest("hex") !== f.sha256) return null;
  return { ...f, png, dataUrl: `data:image/png;base64,${Buffer.from(png).toString("base64")}` };
}

