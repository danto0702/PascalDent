"use server";

import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/auth.server";

export async function revisarDudas(f: FormData): Promise<void> {
  const { supabase } = await requirePlatformAdmin();
  const ids = f.getAll("id").map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x));
  if (ids.length) await supabase.rpc("review_help_questions", { p_ids: ids });
  revalidatePath("/admin/dudas");
}
